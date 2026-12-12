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
});
