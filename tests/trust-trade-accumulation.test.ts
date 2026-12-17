import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BALANCE, getTrustBand } from '@/sim/balance.js';
import { GOLD_SCALE } from '@/sim/money.js';
import { getDemand } from '@/sim/population.js';
import { newExtendedState, type ExtendedState, type ItemId } from '@/sim/state.js';
import { DEFAULT_STEPS, step } from '@/sim/step.js';
import { slippageSell } from '@/sim/market.js';

const TRADE_ITEMS: ItemId[] = ['banh_mi', 'go', 'ca'];

function tradeState(item: ItemId, trust: number, quantity: number): ExtendedState {
  const state = newExtendedState(805);
  state.player.ship.atHome = false;
  state.player.ship.atOris = true;
  state.player.ship.cargo = {};
  state.player.gold = 100_000_000;
  state.city.gold = 100_000_000;
  state.npcs.find((npc) => npc.id === 'oris')!.trust = trust;
  state.npcs.find((npc) => npc.id === 'oris')!.inventory[item] = Math.max(100, quantity);
  return state;
}

function runBuyOrders(
  item: ItemId,
  trust: number,
  quantities: number[]
): ExtendedState {
  const state = tradeState(item, trust, quantities.reduce((sum, qty) => sum + qty, 0));
  return step(state, quantities.map((qty, index) => ({
    id: index + 1,
    type: 'BUY_AT_ORIS' as const,
    item,
    qty,
  })), [DEFAULT_STEPS[0]]).state;
}

function totalPortBuyLedger(state: ExtendedState): number {
  return state.ledger.gold
    .filter((entry) => entry.reason === 'port_buy')
    .reduce((sum, entry) => sum + entry.amount, 0);
}

function partitions(quantity: number, flags: boolean[]): number[] {
  const cuts = flags.slice(0, quantity - 1)
    .flatMap((cut, index) => cut ? [index + 1] : []);
  const points = [0, ...cuts, quantity];
  return points.slice(1).map((end, index) => end - points[index]!);
}

describe('trade trust accumulates fractional gain exactly', () => {
  it.each(TRADE_ITEMS.flatMap((item) =>
    [10, 30, 59].map((trust) => [item, trust] as const)
  ))('matches whole and 50-way split purchases for %s at trust %s', (item, trust) => {
    const whole = runBuyOrders(item, trust, [50]);
    const split = runBuyOrders(item, trust, Array.from({ length: 50 }, () => 1));

    expect(split.npcs.find((npc) => npc.id === 'oris')!.trust)
      .toBe(whole.npcs.find((npc) => npc.id === 'oris')!.trust);
    expect(split.player.gold).toBe(whole.player.gold);
    expect(split.player.portBuySpend).toBe(whole.player.portBuySpend);
    expect(totalPortBuyLedger(split)).toBe(totalPortBuyLedger(whole));
    expect(split.ledger.gold.filter((entry) => entry.reason === 'port_buy'))
      .toHaveLength(50);
    expect(whole.ledger.gold.filter((entry) => entry.reason === 'port_buy'))
      .toHaveLength(1);
  });

  it('is invariant under generated partitions while below the event and daily caps', () => {
    // At most 40 bread (under 9 trust), so neither the 20/event nor 40/day cap applies.
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 40 }),
        fc.constantFrom(10, 30, 59),
        fc.constantFrom(...TRADE_ITEMS),
        fc.array(fc.boolean(), { minLength: 39, maxLength: 39 }),
        (quantity, trust, item, flags) => {
          const whole = runBuyOrders(item, trust, [quantity]);
          const split = runBuyOrders(item, trust, partitions(quantity, flags));
          expect(split.npcs.find((npc) => npc.id === 'oris')!.trust)
            .toBe(whole.npcs.find((npc) => npc.id === 'oris')!.trust);
          expect(split.player.portBuySpend).toBe(whole.player.portBuySpend);
          expect(totalPortBuyLedger(split)).toBe(totalPortBuyLedger(whole));
        }
      ),
      { seed: 20261217, numRuns: 100 }
    );
  });

  it('converts the GDD 526-gold example to 5.26 trust', () => {
    const quantity = 16;
    const state = tradeState('banh_mi', 0, quantity);
    state.player.ship.cargo.banh_mi = quantity;
    const sRef = getDemand('banh_mi', 200) * BALANCE.day_ticks;
    const slip = slippageSell(0, quantity, sRef);
    state.orisPrices.banh_mi = {
      item: 'banh_mi',
      stock: state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi,
      sRef,
      // The half-mg offset makes floor rounding produce exactly 526,000 mg.
      display: (526_000.5 / GOLD_SCALE) / ((1 - BALANCE.spread) * slip * quantity) * GOLD_SCALE,
    };

    const result = step(state, [
      { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: quantity },
    ], [DEFAULT_STEPS[0]]).state;

    expect(result.player.portSaleRevenue).toBe(526_000);
    expect(result.npcs.find((npc) => npc.id === 'oris')!.trust).toBe(5.26);
    expect(Math.round(result.npcs.find((npc) => npc.id === 'oris')!.trust * 10) / 10)
      .toBe(5.3);
  });

  it('crosses the 60 trust band on the same tick for a whole or split order', () => {
    const whole = runBuyOrders('banh_mi', 59, [6]);
    const split = runBuyOrders('banh_mi', 59, [1, 1, 1, 1, 1, 1]);
    const wholeTrust = whole.npcs.find((npc) => npc.id === 'oris')!.trust;
    const splitTrust = split.npcs.find((npc) => npc.id === 'oris')!.trust;

    expect(whole.tick).toBe(1);
    expect(split.tick).toBe(1);
    expect(wholeTrust).toBeGreaterThanOrEqual(60);
    expect(splitTrust).toBe(wholeTrust);
    expect(getTrustBand(splitTrust)?.label).toBe(getTrustBand(wholeTrust)?.label);
    expect(getTrustBand(wholeTrust)?.label).toBe(getTrustBand(60)?.label);
  });
});
