// tests/ship.test.ts
// UNLOAD_SHIP must check cap_per_good before moving cargo: transfer only what
// fits, leave the excess in the ship, and never swallow ledger errors.
import { describe, it, expect } from 'vitest';
import { newExtendedState } from '@/sim/state.js';
import { step } from '@/sim/step.js';
import { snapshotBalances } from '@/sim/invariants.js';
import { getCityLevel } from '@/sim/balance.js';
import { getOrisPolicy, setOrisPolicy } from '@/sim/npc/oris.js';

describe('ship unload', () => {
  it('rejects loading and unloading away from home, including while in transit', () => {
    const state = newExtendedState(2);
    state.player.inventory['ca'] = 10;
    state.player.ship.cargo['ca'] = 5;
    state.player.ship.atHome = false;
    state.player.ship.atOris = true;
    state.player.ship.ticksToArrival = 0;

    const atOris = step(state, [
      { type: 'LOAD_SHIP', item: 'ca', qty: 2 },
      { type: 'UNLOAD_SHIP' },
    ]).state;
    expect(atOris.player.inventory['ca']).toBe(10);
    expect(atOris.player.ship.cargo['ca']).toBe(5);

    state.player.ship.atOris = false;
    state.player.ship.ticksToArrival = 10;
    const inTransit = step(state, [
      { type: 'LOAD_SHIP', item: 'ca', qty: 2 },
      { type: 'UNLOAD_SHIP' },
    ]).state;
    expect(inTransit.player.inventory['ca']).toBe(10);
    expect(inTransit.player.ship.cargo['ca']).toBe(5);
  });

  it('unloads only what fits within cap_per_good, leaving excess in the ship', () => {
    const cap = getCityLevel(1).cap_per_good; // 5000
    const state = newExtendedState(1);
    state.city.population = 0;
    state.player.ship.cargo['ca'] = 40; // within ship capacity 50
    state.player.inventory['ca'] = cap - 5; // only 5 free below cap
    state.invariantCheckpoint = snapshotBalances(state);

    const previousPolicy = getOrisPolicy();
    setOrisPolicy({ act: () => ({ type: 'wait' }) });
    const result = step(state, [{ type: 'UNLOAD_SHIP' }]);
    setOrisPolicy(previousPolicy);
    const s = result.state;

    expect(s.player.inventory['ca']).toBe(cap); // moved exactly 5
    expect(s.player.ship.cargo['ca']).toBe(35); // remainder stays in ship
    expect(s.player.inventory['ca']).toBeLessThanOrEqual(cap);
    expect(s.invariantViolations).toEqual([]);
  });
});
