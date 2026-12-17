import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '@/sim/balance.js';
import { GOLD_SCALE } from '@/sim/money.js';
import { getDemand } from '@/sim/population.js';
import { newExtendedState, type ExtendedState, type ItemId } from '@/sim/state.js';
import { DEFAULT_STEPS, step } from '@/sim/step.js';
import { getNetTradeValueMg, getTradeTrustTarget } from '@/sim/trust.js';
import { slippageSell } from '@/sim/market.js';
import { snapshotBalances } from '@/sim/invariants.js';

const TRUST_GAIN_SCALE = 1_000_000;
const TRUST_DENOM = GOLD_SCALE * TRUST_GAIN_SCALE;
const ITEMS: ItemId[] = ['banh_mi', 'go'];

function tradeState(trust = 0): ExtendedState {
  const state = newExtendedState(805);
  state.player.ship.atHome = false;
  state.player.ship.atOris = true;
  state.player.ship.cargo = {} as Record<ItemId, number>;
  state.player.gold = 100_000_000_000;
  state.city.gold = 100_000_000_000;
  state.npcs.find((npc) => npc.id === 'oris')!.trust = trust;
  state.invariantCheckpoint = snapshotBalances(state);
  return state;
}

function oris(state: ExtendedState) {
  return state.npcs.find((npc) => npc.id === 'oris')!;
}

describe('Oris trade trust wash resistance', () => {
  it.each([60, 80])('does not award net-zero bread trading at initial trust %s', (initialTrust) => {
    const state = tradeState(initialTrust);
    oris(state).inventory.banh_mi = 200;
    const actions = Array.from({ length: 6 }, (_, index) => [
      { id: index * 2 + 1, type: 'BUY_AT_ORIS' as const, item: 'banh_mi' as const, qty: 40 },
      { id: index * 2 + 2, type: 'SELL_AT_ORIS' as const, item: 'banh_mi' as const, qty: 40 },
    ]).flat();

    const result = step(state, actions, [DEFAULT_STEPS[0]]).state;

    expect(oris(result).trust).toBe(initialTrust);
  });

  it('reverses net-zero trades across ticks and when the player sells first', () => {
    const boughtFirst = tradeState(31);
    oris(boughtFirst).inventory.banh_mi = 200;
    let result = step(boughtFirst, [
      { type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 40 },
    ]).state;
    for (let tick = 0; tick < 7; tick++) result = step(result, []).state;
    result = step(result, [
      { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 40 },
    ]).state;
    expect(oris(result).trust).toBe(31);

    const soldFirst = tradeState(31);
    soldFirst.player.ship.cargo.banh_mi = 40;
    soldFirst.invariantCheckpoint = snapshotBalances(soldFirst);
    oris(soldFirst).inventory.banh_mi = 200;
    let reverseResult = step(soldFirst, [
      { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 40 },
    ]).state;
    for (let tick = 0; tick < 7; tick++) reverseResult = step(reverseResult, []).state;
    reverseResult = step(reverseResult, [
      { type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 40 },
    ]).state;
    expect(oris(reverseResult).trust).toBe(31);
  });

  it('awards only integer centi-trust for the net quantity of a partial resale', () => {
    const state = tradeState(10);
    oris(state).inventory.banh_mi = 200;
    const result = step(state, [
      { type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 40 },
      { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 10 },
    ], [DEFAULT_STEPS[0]]).state;
    const boughtMg = result.ledger.gold.find((entry) => entry.reason === 'port_buy')!.amount;
    const soldMg = result.ledger.gold.find((entry) => entry.reason === 'port_sale')!.amount;
    const netValueMg = Number(BigInt(boughtMg) * 30n / 40n);
    const expected = getTradeTrustTarget(
      netValueMg,
      0,
      Math.round(BALANCE.trust.trade_gain_per_100_gold * TRUST_GAIN_SCALE),
      TRUST_DENOM
    ).desiredCenti;

    expect(oris(result).trust * 100).toBe(1_000 + expected);
    expect(oris(result).trust * 100).toBe(Math.round(oris(result).trust * 100));
    expect(soldMg).toBeGreaterThan(0);
    expect(result.trustTradeDesired.oris).toBe(expected);
  });

  it('is order-invariant for generated balanced sequences and preserves invariants each tick', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({
          item: fc.constantFrom(...ITEMS),
          qty: fc.integer({ min: 1, max: 5 }),
          sellFirst: fc.boolean(),
        }), { minLength: 1, maxLength: 10 }),
        (transactions) => {
          const run = (ordered: typeof transactions): ExtendedState => {
            const state = tradeState(25);
            for (const transaction of ordered) {
              if (transaction.sellFirst) {
                state.player.ship.cargo[transaction.item] =
                  (state.player.ship.cargo[transaction.item] || 0) + transaction.qty;
              }
            }
            state.invariantCheckpoint = snapshotBalances(state);
            let finalState = state;
            ordered.forEach((transaction, index) => {
              const first = transaction.sellFirst ? 'SELL_AT_ORIS' : 'BUY_AT_ORIS';
              const second = transaction.sellFirst ? 'BUY_AT_ORIS' : 'SELL_AT_ORIS';
              finalState = step(finalState, [
                { id: index * 2 + 1, type: first as 'BUY_AT_ORIS' | 'SELL_AT_ORIS', item: transaction.item, qty: transaction.qty },
                { id: index * 2 + 2, type: second as 'BUY_AT_ORIS' | 'SELL_AT_ORIS', item: transaction.item, qty: transaction.qty },
              ]).state;
              expect(finalState.invariantViolations).toEqual([]);
            });
            for (const item of ITEMS) {
              const volume = finalState.trustTradeVolume.oris?.[item];
              expect((volume?.boughtQty || 0)).toBe(volume?.soldQty || 0);
            }
            return finalState;
          };

          const forward = run(transactions);
          const reverse = run([...transactions].reverse());
          expect(oris(forward).trust).toBe(25);
          expect(oris(reverse).trust).toBe(25);
          expect(getNetTradeValueMg(Object.values(forward.trustTradeVolume.oris || {}))).toBe(0);
        }
      ),
      { seed: 20261217, numRuns: 100 }
    );
  });

  it.each([0, 99])('reverses only actual trust after event/day/max caps at trust %s', (initialTrust) => {
    const state = tradeState(initialTrust);
    oris(state).inventory.banh_mi = 200;
    state.orisPrices.banh_mi = {
      item: 'banh_mi',
      stock: 200,
      sRef: 720,
      display: 1_000_000,
    };

    const result = step(state, [
      { type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 50 },
      { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 50 },
    ], [DEFAULT_STEPS[0]]).state;

    expect(oris(result).trust).toBe(initialTrust);
    expect(result.trustDayChange.oris || 0).toBe(0);
    expect(result.trustTradeGranted.oris).toBe(0);
    expect(result.eventLog.some((entry) => entry.includes('(trade_reversal)'))).toBe(true);
  });

  it('keeps the dumping penalty after reversing same-item buy/sell trust', () => {
    const state = tradeState();
    oris(state).inventory.banh_mi = 200;
    state.slippageWindow['oris:banh_mi'] = 700;
    state.orisPrices.banh_mi = { item: 'banh_mi', stock: 200, sRef: 720, display: 20_000 };

    const result = step(state, [
      { type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 40 },
      { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 40 },
    ], [DEFAULT_STEPS[0]]).state;

    const dumpingMg = result.ledger.gold.find((entry) => entry.reason === 'port_sale')!.amount;
    const expectedPenalty = BALANCE.trust.sell_dump_penalty_per_event
      + Math.floor(dumpingMg / (500 * GOLD_SCALE))
        * BALANCE.trust.sell_dump_penalty_per_500_gold;
    expect(oris(result).trust).toBe(-expectedPenalty);
    expect(result.eventLog.some((entry) => entry.includes('(trade_reversal)'))).toBe(true);
    expect(result.eventLog.some((entry) => entry.includes('(dumping)'))).toBe(true);
  });

  it('counts genuine buys and sales of different goods independently', () => {
    const state = tradeState();
    oris(state).inventory.banh_mi = 200;
    state.player.ship.cargo.go = 16;
    const go = BALANCE.items.find((item) => item.id === 'go')!;
    const sRef = go.demand_baseline > 0
      ? getDemand('go', 200) * BALANCE.day_ticks
      : go.default_sref;
    const slippage = slippageSell(0, 16, sRef);
    state.orisPrices.go = {
      item: 'go',
      stock: oris(state).inventory.go || 0,
      sRef,
      display: (526_000.5 / GOLD_SCALE)
        / ((1 - BALANCE.spread) * slippage * 16) * GOLD_SCALE,
    };
    state.invariantCheckpoint = snapshotBalances(state);

    const result = step(state, [
      { type: 'SELL_AT_ORIS', item: 'go', qty: 16 },
      { type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 40 },
    ], [DEFAULT_STEPS[0]]).state;
    const volumes = Object.values(result.trustTradeVolume.oris || {});
    const target = getTradeTrustTarget(
      getNetTradeValueMg(volumes),
      0,
      Math.round(BALANCE.trust.trade_gain_per_100_gold * TRUST_GAIN_SCALE),
      TRUST_DENOM
    );

    expect(result.player.portSaleRevenue).toBe(526_000);
    expect(result.trustTradeVolume.oris?.go?.soldQty).toBe(16);
    expect(result.trustTradeVolume.oris?.banh_mi?.boughtQty).toBe(40);
    expect(oris(result).trust * 100).toBe(target.desiredCenti);
  });

  it('carries daily fractional value, clears the ledger, and defaults legacy saves', () => {
    const state = tradeState();
    state.player.ship.cargo.banh_mi = 1;
    const sRef = getDemand('banh_mi', 200) * BALANCE.day_ticks;
    const slippage = slippageSell(0, 1, sRef);
    state.orisPrices.banh_mi = {
      item: 'banh_mi',
      stock: 200,
      sRef,
      display: (18_993.5 / GOLD_SCALE) / ((1 - BALANCE.spread) * slippage) * GOLD_SCALE,
    };
    const firstDay = step(state, [
      { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 1 },
    ], [DEFAULT_STEPS[0]]).state;
    const soldMg = firstDay.ledger.gold.find((entry) => entry.reason === 'port_sale')!.amount;
    const expectedCarry = getTradeTrustTarget(
      soldMg,
      0,
      Math.round(BALANCE.trust.trade_gain_per_100_gold * TRUST_GAIN_SCALE),
      TRUST_DENOM
    ).carry;
    firstDay.tick = BALANCE.day_ticks - 1;
    const nextDay = step(firstDay, [], [DEFAULT_STEPS[0]]).state;

    expect(nextDay.trustTradeCarry.oris).toBe(expectedCarry);
    expect(nextDay.trustTradeCarry.oris).toBeGreaterThan(0);
    expect(nextDay.trustTradeVolume.oris).toEqual({});
    expect(nextDay.trustTradeDesired.oris).toBe(0);
    expect(nextDay.trustTradeGranted.oris).toBe(0);

    const legacy = JSON.parse(JSON.stringify(newExtendedState(806))) as ExtendedState;
    delete (legacy as unknown as Record<string, unknown>).trustTradeVolume;
    delete (legacy as unknown as Record<string, unknown>).trustTradeDesired;
    delete (legacy as unknown as Record<string, unknown>).trustTradeGranted;
    expect(() => step(legacy, [], [DEFAULT_STEPS[0]])).not.toThrow();
    const defaulted = step(legacy, [], [DEFAULT_STEPS[0]]).state;
    expect(defaulted.trustTradeVolume.oris).toEqual({});
    expect(defaulted.trustTradeDesired.oris).toBe(0);
    expect(defaulted.trustTradeGranted.oris).toBe(0);
  });
});
