// tests/production.test.ts
// Production law: workers assigned to buildings produce output per tick.
// progress += workers / (cycle_time × worker_slots) only if enough input and workers>0.
// Test uses pop=0 so consumption doesn't reduce inventory.
import { describe, it, expect } from 'vitest';
import { ExtendedState, newExtendedState, Action } from '@/sim/state.js';
import { step } from '@/sim/step.js';
import { getBuilding, getCityLevel } from '@/sim/balance.js';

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
  // Seed inputs so production can run (values <= cap_per_good = 5000, R11).
  state.player.inventory['lua_mi'] = 1000;
  state.player.inventory['bot_mi'] = 1000;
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

  it('production resumes when a missing input becomes available again', () => {
    const state = newExtendedState(10);
    state.player.buildings = [
      { id: 'lo_banh', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
    ];
    state.player.workerCount = 2;
    const blocked = step(state, []).state;
    expect(blocked.player.buildings[0].progress).toBe(0);
    blocked.player.inventory.bot_mi = 1;
    const resumed = step(blocked, []).state;
    expect(resumed.player.buildings[0].progress).toBeGreaterThan(0);
    expect(resumed.player.inventory.bot_mi).toBe(1);
  });

  it('competing mills share scarce wheat in deterministic building order', () => {
    const state = newExtendedState(11);
    state.city.population = 0;
    state.player.buildings = [
      { id: 'coi_xay', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
      { id: 'coi_xay', tileX: 1, tileY: 0, progress: 0, workerCount: 0 },
    ];
    state.player.workerCount = 4;
    state.player.inventory.lua_mi = 1;
    let result = state;
    for (let i = 0; i <= getBuilding('coi_xay').cycle_ticks; i++) {
      result = step(result, []).state;
    }
    expect(result.player.inventory.lua_mi).toBe(0);
    expect(result.player.inventory.bot_mi).toBe(1);
    expect(result.player.inventory.lua_mi).toBeGreaterThanOrEqual(0);
  });

  it('produces bread through the wheat, flour, and bread chain', () => {
    const state = newExtendedState(12);
    state.city.population = 0;
    state.player.buildings = [
      { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
      { id: 'coi_xay', tileX: 1, tileY: 0, progress: 0, workerCount: 0 },
      { id: 'lo_banh', tileX: 2, tileY: 0, progress: 0, workerCount: 0 },
    ];
    state.player.workerCount = 6;
    let current = state;
    const chainTicks = getBuilding('nong_tra_lua').cycle_ticks * 10;
    for (let i = 0; i < chainTicks; i++) current = step(current, []).state;
    expect(current.player.inventory.banh_mi).toBeGreaterThan(0);
  });

  it('production resumes after workers are rehired', () => {
    const state = newExtendedState(13);
    state.city.population = 0;
    state.player.buildings = [
      { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
    ];
    state.player.workerCount = 2;
    let current = step(state, [{ type: 'FIRE_WORKER' }, { type: 'FIRE_WORKER' }]).state;
    expect(current.player.workerCount).toBe(0);
    current = step(current, []).state;
    expect(current.player.inventory.lua_mi ?? 0).toBe(0);
    current = step(current, [{ type: 'HIRE_WORKER' }, { type: 'HIRE_WORKER' }]).state;
    for (let i = 0; i <= getBuilding('nong_tra_lua').cycle_ticks; i++) {
      current = step(current, []).state;
    }
    expect(current.player.inventory.lua_mi).toBe(1);
  });

  it('wheat farm produces wheat without input', () => {
    const state = makeState(1, 2, 0); // 2 workers on 2 farms
    const s = runTicks(state, 120);
    expect(s.player.inventory['lua_mi']).toBeGreaterThanOrEqual(2);
  });

  it('firing all workers resets building assignments and stops production', () => {
    // Produce some wheat first.
    let state = makeState(1, 2, 0);
    state = runTicks(state, 60);
    const wheatBefore = state.player.inventory['lua_mi'] ?? 0;
    expect(wheatBefore).toBeGreaterThan(1000);

    // Fire both workers.
    state = step(state, [{ type: 'FIRE_WORKER' }, { type: 'FIRE_WORKER' }]).state;
    expect(state.player.workerCount).toBe(0);

    // Run more ticks: no new production, all buildings unassigned, progress frozen.
    const progressBefore = state.player.buildings.map((b) => b.progress);
    state = runTicks(state, 60);
    expect(state.player.inventory['lua_mi'] ?? 0).toBe(wheatBefore);
    expect(state.player.buildings.every((b) => b.workerCount === 0)).toBe(true);
    expect(state.player.buildings.map((b) => b.progress)).toEqual(progressBefore);
  });

  it('production stops at cap_per_good: no output, no input consumed, no progress', () => {
    const cap = getCityLevel(1).cap_per_good;

    // Farm (no input): output already at cap.
    const farmState = newExtendedState(1);
    farmState.city.population = 0;
    farmState.player.buildings = [
      { id: 'nong_tra_lua' as any, tileX: 0, tileY: 0, progress: 0 },
    ];
    farmState.player.workerCount = 2;
    farmState.player.workerSlotsUsed = 2;
    farmState.player.inventory['lua_mi'] = cap;

    const farmResult = step(farmState, []);
    expect(farmResult.state.player.inventory['lua_mi']).toBe(cap);
    expect(farmResult.state.player.buildings[0].progress).toBe(0);
    expect(farmResult.ledger.getItems().filter((e) => e.item === 'lua_mi')).toEqual([]);

    // Mill (with input): output already at cap -> input must not be consumed.
    const millState = newExtendedState(1);
    millState.city.population = 0;
    millState.player.buildings = [
      { id: 'coi_xay' as any, tileX: 0, tileY: 0, progress: 0 },
    ];
    millState.player.workerCount = 2;
    millState.player.workerSlotsUsed = 2;
    millState.player.inventory['bot_mi'] = cap;
    millState.player.inventory['lua_mi'] = 100;

    const millResult = step(millState, []);
    expect(millResult.state.player.inventory['bot_mi']).toBe(cap);
    expect(millResult.state.player.inventory['lua_mi']).toBe(100); // not consumed
    expect(millResult.state.player.buildings[0].progress).toBe(0);
    expect(
      millResult.ledger.getItems().filter((e) => e.reason === 'transformation')
    ).toEqual([]);
  });
});
