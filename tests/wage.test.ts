// tests/wage.test.ts
// Worker wage (owner ruling R9): no hire fee; affordability gate (n+1) x wage;
// one aggregated per-tick sink player->void reason 'wage'; last-hired-first
// layoffs when gold can't pay; gold never negative.
import { describe, it, expect } from 'vitest';
import { newExtendedState } from '@/sim/state.js';
import { step } from '@/sim/step.js';
import { BALANCE } from '@/sim/balance.js';
import { snapshotBalances } from '@/sim/invariants.js';

const WAGE = BALANCE.wage_per_worker_per_tick; // 40 mg

describe('worker wage', () => {
  it('rejects HIRE_WORKER when gold cannot cover (n+1) x wage', () => {
    const state = newExtendedState(1);
    state.player.gold = 0;
    const result = step(state, [{ type: 'HIRE_WORKER' }]);
    expect(result.state.player.workerCount).toBe(0);
    expect(result.events.some((e) => e.includes('Tu choi thue'))).toBe(true);
  });

  it('accepts HIRE_WORKER when gold covers (n+1) x wage (no fee charged)', () => {
    const state = newExtendedState(1);
    state.player.gold = WAGE; // exactly (0+1) x wage
    const result = step(state, [{ type: 'HIRE_WORKER' }]);
    expect(result.state.player.workerCount).toBe(1);
    // no hire fee: only the per-tick wage sink is recorded.
    expect(result.state.player.sinkTotal).toBe(WAGE);
  });

  it('records one aggregated wage sink per tick: 100 ticks x 5 workers = 20000 mg', () => {
    let state = newExtendedState(1);
    state.invariantPeriod = 0; // disable per-tick clearing to inspect the ledger
    state.player.workerCount = 5;
    state.city.population = 0;
    const startGold = state.player.gold;

    for (let i = 0; i < 100; i++) {
      state = step(state, []).state;
    }

    const wageEntries = state.ledger.gold.filter((e) => e.reason === 'wage');
    expect(wageEntries).toHaveLength(100);
    expect(
      wageEntries.every(
        (e) =>
          e.kind === 'sink' &&
          e.from === 'player' &&
          e.to === 'void' &&
          e.amount === WAGE * 5
      )
    ).toBe(true);
    expect(wageEntries.reduce((a, e) => a + e.amount, 0)).toBe(20000);
    expect(state.player.gold).toBe(startGold - 20000);
  });

  it('lays off workers when gold cannot pay, gold never negative, invariant holds', () => {
    const state = newExtendedState(1);
    state.player.workerCount = 5;
    state.player.gold = 100; // only enough for 2 workers (2 x 40 = 80)
    state.city.population = 0;
    state.invariantCheckpoint = snapshotBalances(state);

    const result = step(state, []);
    const s = result.state;

    expect(s.player.workerCount).toBe(2);
    expect(s.player.gold).toBe(20);
    expect(s.player.gold).toBeGreaterThanOrEqual(0);
    expect(result.events.filter((e) => e.includes('Sa thai'))).toHaveLength(3);
    expect(s.invariantViolations).toEqual([]);
  });

  it('persists the hire rejection reason into state.eventLog', () => {
    const state = newExtendedState(1);
    state.player.gold = 0;
    const result = step(state, [{ type: 'HIRE_WORKER' }]);
    expect(result.state.player.workerCount).toBe(0);
    expect(result.state.eventLog.some((e) => /tu choi|khong du vang/i.test(e))).toBe(true);
  });

  it('re-distributes buildings on layoff: no worker_assignment violation', () => {
    const state = newExtendedState(1);
    state.player.buildings = [
      { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
      { id: 'coi_xay', tileX: 1, tileY: 0, progress: 0, workerCount: 0 },
    ];
    state.player.workerCount = 3;
    state.player.gold = 80; // only enough for 2 workers
    state.city.population = 0;
    state.invariantCheckpoint = snapshotBalances(state);

    const result = step(state, []);
    const s = result.state;

    expect(s.player.workerCount).toBe(2);
    const total = s.player.buildings.reduce((a, b) => a + b.workerCount, 0);
    expect(total).toBe(s.player.workerCount);
    expect(s.invariantViolations).toEqual([]);
  });

  it('stops production after unpaid wages and resumes when the worker is funded again', () => {
    const state = newExtendedState(1);
    state.player.buildings = [
      { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
    ];
    state.player.workerCount = 1;
    state.player.gold = 0;
    state.city.population = 0;
    state.invariantCheckpoint = snapshotBalances(state);

    const unpaid = step(state, []).state;
    expect(unpaid.player.workerCount).toBe(0);
    expect(unpaid.player.gold).toBe(0);
    expect(unpaid.player.gold).toBeGreaterThanOrEqual(0);
    const progressAfterLayoff = unpaid.player.buildings[0].progress;
    expect(unpaid.invariantViolations).toEqual([]);

    const stopped = step(unpaid, []).state;
    expect(stopped.player.inventory['lua_mi'] || 0).toBe(0);
    expect(stopped.player.buildings[0].progress).toBe(progressAfterLayoff);
    expect(stopped.player.gold).toBe(0);
    expect(stopped.invariantViolations).toEqual([]);

    stopped.player.gold = WAGE;
    stopped.player.workerCount = 1;
    stopped.invariantCheckpoint = snapshotBalances(stopped);
    const resumed = step(stopped, []).state;

    expect(resumed.player.buildings[0].progress).toBeGreaterThan(progressAfterLayoff);
    expect(resumed.player.gold).toBe(0);
    expect(resumed.player.gold).toBeGreaterThanOrEqual(0);
    expect(resumed.invariantViolations).toEqual([]);
  });
});
