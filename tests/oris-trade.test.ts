import { describe, expect, it } from 'vitest';
import { BALANCE, getCityLevel, getTrustBand } from '@/sim/balance.js';
import { newExtendedState } from '@/sim/state.js';
import { DEFAULT_STEPS, step } from '@/sim/step.js';
import { cumulativeBuyMg } from '@/sim/trade.js';
import { getDemand } from '@/sim/population.js';

function atOris() {
  const state = newExtendedState(17);
  state.player.ship.atHome = false;
  state.player.ship.atOris = true;
  state.player.ship.ticksToArrival = 0;
  state.player.ship.cargo.banh_mi = 10;
  state.city.gold = 10_000_000;
  return state;
}

describe('Oris player trading', () => {
  it('does not count one unit as dumping, but penalizes a sell beyond S_ref', () => {
    const sRef = getDemand('banh_mi', 200) * BALANCE.day_ticks;
    const glutted = atOris();
    glutted.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi = 2 * sRef + 1;
    const ordinary = step(glutted, [
      { id: 1, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 1 },
    ], [DEFAULT_STEPS[0]]).state;
    expect(ordinary.city.dumpCount).toBe(0);
    expect(ordinary.npcs.find((npc) => npc.id === 'oris')?.trust).toBe(0.18);
    expect(ordinary.npcs.find((npc) => npc.id === 'oris')?.lastInteractionTick).toBe(1);

    const dumpingState = atOris();
    dumpingState.slippageWindow['oris:banh_mi'] = sRef;
    const dumping = step(dumpingState, [
      { id: 2, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 1 },
    ], [DEFAULT_STEPS[0]]).state;
    expect(dumping.city.dumpCount).toBe(1);
    expect(dumping.npcs.find((npc) => npc.id === 'oris')?.trust).toBe(-5);
  });

  it('books integer internal transfers with command identity and deduplicates replayed IDs', () => {
    const command = { id: 9, type: 'SELL_AT_ORIS' as const, item: 'banh_mi' as const, qty: 3 };
    const first = step(atOris(), [command], [DEFAULT_STEPS[0]]).state;
    const sale = first.ledger.gold.find((entry) => entry.reason === 'port_sale');
    expect(sale).toMatchObject({
      from: 'oris_treasury',
      to: 'player',
      kind: 'internal_transfer',
      item: 'banh_mi',
      commandId: 9,
    });
    const afterDuplicate = step(first, [command], [DEFAULT_STEPS[0]]).state;
    expect(afterDuplicate.ledger.gold.filter((entry) => entry.reason === 'port_sale')).toHaveLength(1);
    expect(afterDuplicate.player.portSaleRevenue).toBe(first.player.portSaleRevenue);
  });

  it('has exact cumulative-mg invariance for whole and split sells within one tick', () => {
    const wholeStart = atOris();
    const splitStart = atOris();
    const whole = step(wholeStart, [
      { id: 11, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 10 },
    ], [DEFAULT_STEPS[0]]).state;
    const split = step(splitStart, [
      { id: 12, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 3 },
      { id: 13, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 7 },
    ], [DEFAULT_STEPS[0]]).state;
    expect(whole.player.portSaleRevenue - wholeStart.player.portSaleRevenue)
      .toBe(split.player.portSaleRevenue - splitStart.player.portSaleRevenue);
    expect(whole.slippageWindow['oris:banh_mi']).toBe(10);
    expect(split.slippageWindow['oris:banh_mi']).toBe(10);
  });

  it('has exact cumulative-mg invariance for split buys and records a separate buy window', () => {
    const wholeStart = atOris();
    const splitStart = atOris();
    for (const state of [wholeStart, splitStart]) {
      state.player.ship.cargo.banh_mi = 0;
      state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi = 100;
      state.player.gold = 10_000_000;
    }
    const whole = step(wholeStart, [
      { id: 14, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 10 },
    ], [DEFAULT_STEPS[0]]).state;
    const split = step(splitStart, [
      { id: 15, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 3 },
      { id: 16, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 7 },
    ], [DEFAULT_STEPS[0]]).state;
    expect(whole.player.portBuySpend - wholeStart.player.portBuySpend)
      .toBe(split.player.portBuySpend - splitStart.player.portBuySpend);
    expect(whole.slippageWindow['oris:banh_mi:buy']).toBe(10);
    expect(split.slippageWindow['oris:banh_mi:buy']).toBe(10);
  });

  it('partially fills when treasury or Oris stock cap is insufficient', () => {
    const lowTreasury = atOris();
    lowTreasury.city.gold = 30_000;
    const paidPartial = step(lowTreasury, [
      { id: 20, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 2 },
    ], [DEFAULT_STEPS[0]]);
    expect(paidPartial.state.player.ship.cargo.banh_mi).toBe(9);
    expect(paidPartial.state.city.gold).toBeGreaterThanOrEqual(0);
    expect(paidPartial.state.npcs.find((npc) => npc.id === 'oris')?.lastInteractionTick).toBe(1);
    expect(paidPartial.events.some((event) => event.includes('Partial SELL_AT_ORIS'))).toBe(true);

    const capState = atOris();
    capState.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi = getCityLevel(1).cap_per_good - 1;
    const capPartial = step(capState, [
      { id: 21, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 2 },
    ], [DEFAULT_STEPS[0]]);
    expect(capPartial.state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi)
      .toBe(getCityLevel(1).cap_per_good);
    expect(capPartial.state.player.ship.cargo.banh_mi).toBe(9);
    expect(capPartial.events.some((event) => event.includes('Partial SELL_AT_ORIS'))).toBe(true);
  });

  it('applies the trust-band modifier only to Oris buy pricing', () => {
    const state = atOris();
    state.player.ship.cargo.banh_mi = 0;
    state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi = 20;
    const oris = state.npcs.find((npc) => npc.id === 'oris')!;
    oris.trust = 50;
    const buy = step(state, [
      { id: 30, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 1 },
    ], [DEFAULT_STEPS[0]]);
    const entry = buy.state.ledger.gold.find((gold) => gold.reason === 'port_buy');
    expect(entry?.from).toBe('player');
    expect(entry?.to).toBe('oris_treasury');
    expect(buy.state.player.ship.cargo.banh_mi).toBe(1);
    expect(buy.state.npcs.find((npc) => npc.id === 'oris')?.lastInteractionTick).toBe(1);
    const modifier = getTrustBand(oris.trust)?.price_modifier ?? 0;
    expect(entry?.amount).toBe(Math.ceil(cumulativeBuyMg(
      20_000,
      modifier,
      getDemand('banh_mi', 200) * BALANCE.day_ticks,
      1
    )));
  });

  it('enforces the Oris per-day trust cap and writes a trace event', () => {
    const state = atOris();
    state.player.ship.cargo.banh_mi = 50;
    state.city.gold = 10_000_000;
    state.trustDayChange.oris = 39;
    const result = step(state, [
      { id: 40, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 50 },
    ], [DEFAULT_STEPS[0]]);
    expect(result.state.npcs.find((npc) => npc.id === 'oris')?.trust).toBe(1);
    expect(result.state.trustDayChange.oris).toBe(40);
    expect(result.events.some((event) => event.includes('Trust oris: cmd=40') && event.includes('delta=1'))).toBe(true);
  });
});
