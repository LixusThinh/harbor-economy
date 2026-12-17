import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BALANCE } from '@/sim/balance.js';
import { newExtendedState } from '@/sim/state.js';
import { step } from '@/sim/step.js';
import { resetOrisPolicy, setOrisPolicy } from '@/sim/npc/oris.js';

beforeEach(() => setOrisPolicy({ act: () => ({ type: 'wait' }) }));
afterEach(() => resetOrisPolicy());

function makeState(seed: number) {
  const state = newExtendedState(seed);
  // Keep the per-tick ledger entries available for assertions in this focused test.
  state.invariantPeriod = 0;
  return state;
}

function run(state: ReturnType<typeof newExtendedState>, ticks = 1) {
  let current = state;
  for (let i = 0; i < ticks; i++) current = step(current, []).state;
  return current;
}

describe('household consumption and faucet', () => {
  it('level 1 consumes and pays for bread only; locked cloth and rum are ignored', () => {
    const state = makeState(30);
    state.player.inventory.banh_mi = 100;
    state.player.inventory.vai = 10;
    state.player.inventory.rum = 10;
    const result = step(state, []);

    expect(result.state.city.popShortageTicks).toBe(0);
    expect(result.state.player.inventory.vai).toBe(10);
    expect(result.state.player.inventory.rum).toBe(10);
    expect(result.ledger.getGold().filter((e) =>
      e.reason === 'consumer_payment' && (e.item === 'vai' || e.item === 'rum')
    )).toEqual([]);
  });

  it('level 2 missing fish causes shortage without fish consumption or payment', () => {
    const state = makeState(31);
    state.city.level = 2;
    state.city.population = 500;
    state.player.inventory.banh_mi = 100;
    state.player.inventory.ca = 0;
    const result = step(state, []);
    expect(result.state.city.popShortageTicks).toBe(1);
    expect(result.ledger.getGold().some((e) => e.reason === 'consumer_payment' && e.item === 'ca')).toBe(false);
    expect(result.ledger.getItems().some((e) => e.item === 'ca' && e.reason === 'consumption')).toBe(false);
    expect(result.ledger.getGold().some((e) => e.reason === 'consumer_payment' && (e.item === 'vai' || e.item === 'rum'))).toBe(false);
  });

  it('uses the exact demand boundary and decides satisfaction before consuming', () => {
    const state = makeState(32);
    state.city.population = 1000;
    state.player.inventory.banh_mi = 1;
    const enough = step(state, []);
    expect(enough.state.city.popShortageTicks).toBe(0);
    expect(enough.state.player.inventory.banh_mi).toBe(0);

    const short = makeState(33);
    short.city.population = 1000;
    short.player.inventory.banh_mi = 0;
    expect(step(short, []).state.city.popShortageTicks).toBe(1);
  });

  it('preserves fractional consumption and pays exactly for the cumulative demand stream', () => {
    const state = makeState(34);
    state.player.inventory.banh_mi = 100;
    const ticks = 100;
    const final = run(state, ticks);
    const consumed = 100 - final.player.inventory.banh_mi;
    const faucet = final.player.faucetTotal - state.player.faucetTotal;
    const demandTenths = Math.round(
      BALANCE.items.find((i) => i.id === 'banh_mi')!.demand_baseline * 10
    );
    const accumulatedDemand = ticks * state.city.population * demandTenths;
    expect(consumed).toBe(Math.floor(accumulatedDemand / 10000));
    expect(final.itemDemandRemainder.banh_mi).toBe(accumulatedDemand % 10000);
    expect(faucet).toBe(consumed * BALANCE.items.find((i) => i.id === 'banh_mi')!.p_base);
  });
});
