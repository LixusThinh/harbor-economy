// tests/determinism.test.ts
// Determinism: same seed + same action -> same hash after 20,000 ticks.
import { describe, it, expect } from 'vitest';
import { ExtendedState, newExtendedState, Action } from '@/sim/state.js';
import { step } from '@/sim/step.js';
import { runSimulation, replayWithHashes } from '@/sim/replay.js';
import { snapshotBalances } from '@/sim/invariants.js';
import { BALANCE } from '@/sim/balance.js';
import { stateHash } from '@/sim/hash.js';

function runInChunks(seed: number, ticks: number, chunkSize: number): string {
  let state = newExtendedState(seed);
  for (let elapsed = 0; elapsed < ticks;) {
    const chunk = Math.min(chunkSize, ticks - elapsed);
    for (let i = 0; i < chunk; i++) state = step(state, []).state;
    elapsed += chunk;
  }
  return stateHash(state);
}

function runWithActions(seed: number, tickCount: number): string {
  let state = newExtendedState(seed);
  // Give initial slice buildings + 4 workers
  const initialBuildings = [
    { id: 'nong_tra_lua' as any, tileX: 0, tileY: 0, progress: 0 },
    { id: 'nong_tra_lua' as any, tileX: 1, tileY: 0, progress: 0 },
    { id: 'coi_xay' as any, tileX: 2, tileY: 0, progress: 0 },
    { id: 'lo_banh' as any, tileX: 3, tileY: 0, progress: 0 },
    { id: 'ben_ca' as any, tileX: 4, tileY: 0, progress: 0 },
  ];
  state.player.buildings = initialBuildings;
  state.player.workerCount = 4;
  state.player.workerSlotsUsed = 4;

  let h = '';
  for (let t = 0; t < tickCount; t++) {
    const actions: Action[] = [];
    if (t % 300 === 0 && state.player.ship.atHome) {
      actions.push({ type: 'SEND_SHIP_TO_ORIS' });
    }
    if (t % 600 === 0 && state.player.ship.atOris) {
      actions.push({ type: 'UNLOAD_SHIP' });
    }
    const result = step(state, actions);
    state = result.state;
    if (t === tickCount - 1) {
      const s = JSON.stringify({
        tick: state.tick,
        gold: state.player.gold,
        pop: state.city.population,
        level: state.city.level,
        inv: state.player.inventory,
        buildings: state.player.buildings.length,
      });
      let hash = 2166136261;
      for (let i = 0; i < s.length; i++) {
        hash ^= s.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      h = (hash >>> 0).toString(16);
    }
  }
  return h;
}

describe('determinism', () => {
  it('same seed + same action produces same hash after 20,000 ticks', () => {
    const h1 = runWithActions(42, 20000);
    const h2 = runWithActions(42, 20000);
    expect(h1).toBe(h2);
  });

  it('same seed produces identical state snapshot', () => {
    const h1 = runWithActions(7, 5000);
    const h2 = runWithActions(7, 5000);
    expect(h1).toBe(h2);
  });

  it('produces the same full-state hash for outer tick chunks 1, 7, 60 and 1000', () => {
    const hashes = [1, 7, 60, 1000].map((chunkSize) =>
      runInChunks(42, 1200, chunkSize)
    );
    expect(new Set(hashes).size).toBe(1);
  });

  it('replays identical full-state hashes through population and city-level transitions', () => {
    const initial = newExtendedState(48);
    initial.player.inventory.banh_mi = 100;
    initial.city.popSatisfiedTicks = BALANCE.population.consecutive_ticks_for_change - 1;
    initial.invariantCheckpoint = snapshotBalances(initial);
    const first = runSimulation(initial, 4, () => [], { hashEvery: 1 });
    expect(first.finalState.city.populationChanges).toHaveLength(1);
    expect(first.finalState.city.level).toBe(2);

    const replayed = replayWithHashes(initial, first.log, 1);
    expect(replayed.hashes).toEqual(first.hashes);
    expect(replayed.finalState.city.populationChanges).toEqual(first.finalState.city.populationChanges);
  });
});
