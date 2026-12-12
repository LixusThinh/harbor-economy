// tests/replay.test.ts
// T1: deterministic runs, tick chunking equivalence, and command-log replay at
// every 1000-tick milestone.
import { describe, it, expect } from 'vitest';
import { ExtendedState, newExtendedState, Action } from '@/sim/state.js';
import { stateHash } from '@/sim/hash.js';
import { runSimulation, replay } from '@/sim/replay.js';
import { runReplay } from '../src/cli/run.js';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

function makeInitial(seed: number): ExtendedState {
  const state = newExtendedState(seed);
  state.player.buildings = [
    { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'nong_tra_lua', tileX: 1, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'coi_xay', tileX: 2, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'lo_banh', tileX: 3, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'ben_ca', tileX: 4, tileY: 0, progress: 0, workerCount: 0 },
  ];
  state.player.workerCount = 4;
  state.player.workerSlotsUsed = 4;
  return state;
}

function schedule(state: ExtendedState): Action[] {
  const actions: Action[] = [];
  if (state.tick % 300 === 0 && state.player.ship.atHome) {
    actions.push({ type: 'SEND_SHIP_TO_ORIS' });
  }
  if (state.tick % 600 === 0 && state.player.ship.atOris) {
    actions.push({ type: 'UNLOAD_SHIP' });
  }
  return actions;
}

describe('command log replay', () => {
  it('same seed + same command log produces the same final hash on every run', () => {
    const initial = makeInitial(42);
    const original = runSimulation(initial, 1500, schedule);
    const expected = stateHash(original.finalState);

    // Replay the captured log three times.
    for (let run = 0; run < 3; run++) {
      expect(stateHash(replay(initial, original.log))).toBe(expected);
    }

    // Re-running the action provider is deterministic too.
    const again = runSimulation(initial, 1500, schedule);
    expect(again.log).toEqual(original.log);
    expect(stateHash(again.finalState)).toBe(expected);

    // The initial state was never mutated.
    expect(stateHash(initial)).toBe(stateHash(makeInitial(42)));
  });

  it('1000 ticks run in chunks of 1/7/60/1000 produce the same final hash', () => {
    const total = 1000;
    const expected = stateHash(runSimulation(makeInitial(42), total, schedule).finalState);

    for (const chunk of [1, 7, 60, 1000]) {
      let state = makeInitial(42);
      let done = 0;
      while (done < total) {
        const n = Math.min(chunk, total - done);
        state = runSimulation(state, n, schedule).finalState;
        done += n;
      }
      expect(stateHash(state)).toBe(expected);
    }
  });

  it('replay matches the original run hash at every 1000-tick milestone', () => {
    const initial = makeInitial(7);
    const run = runSimulation(initial, 3000, schedule, { hashEvery: 1000 });

    expect(run.log).toHaveLength(3000);
    expect(run.log[0].tick).toBe(0);
    expect(run.log[2999].tick).toBe(2999);
    expect(run.hashes.map((h) => h.tick)).toEqual([1000, 2000, 3000]);

    for (const milestone of run.hashes) {
      const prefix = run.log.slice(0, milestone.tick - initial.tick);
      expect(stateHash(replay(initial, prefix))).toBe(milestone.hash);
    }

    // A full replay equals the final milestone.
    const last = run.hashes[run.hashes.length - 1];
    expect(stateHash(replay(initial, run.log))).toBe(last.hash);
  });

  it('replay rejects a log whose tick does not match the state', () => {
    const initial = makeInitial(1);
    expect(() => replay(initial, [{ tick: 5, actions: [] }])).toThrow(/does not match/);
  });

  it('runReplay throws a clear error when the command log has no hash milestones', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harbor-replay-'));
    const file = path.join(dir, 'log.json');
    const cliLog = {
      meta: { seed: 1, ticks: 10, bot: 'builder', startTick: 0 },
      hashes: [],
      commands: Array.from({ length: 10 }, (_, i) => ({ tick: i, actions: [] })),
    };
    fs.writeFileSync(file, JSON.stringify(cliLog), 'utf8');
    try {
      expect(() => runReplay(file)).toThrow(/no hash milestones/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
