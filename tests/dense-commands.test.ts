import { describe, expect, it } from 'vitest';
import { stateHash } from '@/sim/hash.js';
import { newExtendedState } from '@/sim/state.js';
import { replayWithHashes, runSimulation } from '@/sim/replay.js';

const denseActions = [
  { type: 'BUILD', buildingId: 'nong_tra_lua' },
  { type: 'HIRE_WORKER' },
  { type: 'FIRE_WORKER' },
  { type: 'LOAD_SHIP', item: 'banh_mi', qty: 1 },
  { type: 'UNLOAD_SHIP' },
  { type: 'SEND_SHIP_TO_ORIS' },
  { type: 'SEND_SHIP_HOME' },
  { type: 'GIFT', npcId: 'missing_npc' },
  { type: 'TAKE_LOAN', amount: 1 },
  { type: 'REPAY_LOAN', amount: 1 },
] as const;

function denseRun(seed: number, mutateTick?: number) {
  return runSimulation(
    newExtendedState(seed),
    2000,
    (_state, tick) => {
      const action = denseActions[tick % denseActions.length];
      if (tick === mutateTick) {
        return [{ type: 'HIRE_WORKER' }];
      }
      return [action as (typeof action & { type: 'BUILD' })];
    },
    { hashEvery: 250 }
  );
}

describe('dense command determinism', () => {
  it('replays dense all-action logs with identical milestones and final state', () => {
    for (const seed of [1, 7, 42, 101, 4242]) {
      const first = denseRun(seed);
      const second = denseRun(seed);
      const issuedTicks = first.log.filter((entry) => entry.actions.length > 0).length;
      const presentTypes = new Set(first.log.flatMap((entry) => entry.actions.map((a) => a.type)));
      expect(issuedTicks).toBeGreaterThanOrEqual(1800);
      expect(presentTypes.size).toBeGreaterThanOrEqual(6);
      expect(first.hashes).toEqual(second.hashes);
      expect(stateHash(first.finalState)).toBe(stateHash(second.finalState));
    }
  });

  it('detects a changed command at a later milestone', () => {
    const baseline = denseRun(42);
    const changed = denseRun(42, 1000);
    expect(changed.hashes.find((milestone) => milestone.tick === 1250)?.hash)
      .not.toBe(baseline.hashes.find((milestone) => milestone.tick === 1250)?.hash);
  });

  it('replays hash milestones and detects a tampered command', () => {
    const initial = newExtendedState(7);
    const run = runSimulation(
      initial,
      2000,
      (_state, tick) => [denseActions[tick % denseActions.length] as never],
      { hashEvery: 1000 }
    );
    const replayed = replayWithHashes(initial, run.log, 1000);
    expect(replayed.hashes).toEqual(run.hashes);
    expect(stateHash(replayed.finalState)).toBe(stateHash(run.finalState));

    const tampered = run.log.map((entry) => ({
      ...entry,
      actions: entry.tick === 1000 ? [{ type: 'HIRE_WORKER' }] : entry.actions,
    }));
    const changedReplay = replayWithHashes(initial, tampered, 1000);
    expect(changedReplay.hashes.find((milestone) => milestone.tick === 2000)?.hash)
      .not.toBe(run.hashes.find((milestone) => milestone.tick === 2000)?.hash);
  });
});
