// tests/production.test.ts
// Production law: workers assigned to buildings produce output per tick.
// progress += workers / (cycle_time × worker_slots) only if enough input and workers>0.
// Test uses pop=0 so consumption doesn't reduce inventory.
import { describe, it, expect } from 'vitest';
import { ExtendedState, newExtendedState, Action } from '@/sim/state.js';
import { step } from '@/sim/step.js';

function makeState(seed: number, workerCount: number, pop: number = 0): ExtendedState {
  const state = newExtendedState(seed);
  state.city.population = pop;
  const initialBuildings = [
    { id: 'nong_tra_lua' as any, tileX: 0, tileY: 0, progress: 0 },
    { id: 'nong_tra_lua' as any, tileX: 1, tileY: 0, progress: 0 },
    { id: 'coi_xay' as any, tileX: 2, tileY: 0, progress: 0 },
    { id: 'lo_banh' as any, tileX: 3, tileY: 0, progress: 0 },
  ];
  state.player.buildings = initialBuildings;
  state.player.workerCount = workerCount;
  state.player.workerSlotsUsed = workerCount;
  // Seed inputs so production can run
  state.player.inventory['lua_mi'] = 10000;
  state.player.inventory['bot_mi'] = 10000;
  return state;
}

function runTicks(state: ExtendedState, tickCount: number): ExtendedState {
  for (let t = 0; t < tickCount; t++) {
    const result = step(state, []);
    state = result.state;
  }
  return state;
}

describe('production law', () => {
  it('4 worker produces bread at tick 300/480/900 (pop=0, gross production)', () => {
    const state = makeState(1, 4, 0);
    const s300 = runTicks(state, 300);
    expect(s300.player.inventory['banh_mi']).toBeGreaterThanOrEqual(5);

    const state2 = makeState(1, 4, 0);
    const s480 = runTicks(state2, 480);
    expect(s480.player.inventory['banh_mi']).toBeGreaterThanOrEqual(10);

    const state3 = makeState(1, 4, 0);
    const s900 = runTicks(state3, 900);
    expect(s900.player.inventory['banh_mi']).toBeGreaterThanOrEqual(20);
  });

  it('8 worker produces more bread than 4 worker', () => {
    const state4 = makeState(1, 4, 0);
    const s4_900 = runTicks(state4, 900);

    const state8 = makeState(1, 8, 0);
    const s8_900 = runTicks(state8, 900);

    expect(s8_900.player.inventory['banh_mi']).toBeGreaterThan(s4_900.player.inventory['banh_mi']);
  });

  it('no production without workers', () => {
    const state = makeState(1, 0, 0);
    const s = runTicks(state, 900);
    const bread = s.player.inventory['banh_mi'] ?? 0;
    expect(bread).toBe(0);
  });

  it('no production without input (bakery alone, no flour source)', () => {
    const state = newExtendedState(1);
    state.city.population = 0;
    // Only a bakery, no farm or mill to supply flour
    const initialBuildings = [
      { id: 'lo_banh' as any, tileX: 0, tileY: 0, progress: 0 },
    ];
    state.player.buildings = initialBuildings;
    state.player.workerCount = 2;
    state.player.workerSlotsUsed = 2;
    // No flour inventory
    const s = runTicks(state, 900);
    const bread = s.player.inventory['banh_mi'] ?? 0;
    expect(bread).toBe(0);
  });

  it('bakery with zero flour consumes zero flour and gains zero progress', () => {
    const state = newExtendedState(1);
    state.city.population = 0;
    state.player.buildings = [
      { id: 'lo_banh' as any, tileX: 0, tileY: 0, progress: 0 },
    ];
    state.player.workerCount = 2;
    state.player.workerSlotsUsed = 2;
    // No flour inventory seeded.

    const result = step(state, []);
    const s = result.state;

    expect(s.player.inventory['bot_mi'] ?? 0).toBe(0);
    expect(s.player.inventory['banh_mi'] ?? 0).toBe(0);
    expect(s.player.buildings[0].progress).toBe(0);

    // Zero flour consumed via the item ledger.
    const flourConsumed = result.ledger
      .getItems()
      .filter((e) => e.item === 'bot_mi' && e.to === 'void');
    expect(flourConsumed).toEqual([]);
  });

  it('wheat farm produces wheat without input', () => {
    const state = makeState(1, 2, 0); // 2 workers on 2 farms
    const s = runTicks(state, 120);
    expect(s.player.inventory['lua_mi']).toBeGreaterThanOrEqual(2);
  });
});
