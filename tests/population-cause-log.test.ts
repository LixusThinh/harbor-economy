import { describe, expect, it } from 'vitest';
import { checkInvariants, snapshotBalances } from '@/sim/invariants.js';
import { newExtendedState, type PopulationChangeRecord } from '@/sim/state.js';
import { step } from '@/sim/step.js';
import { BALANCE } from '@/sim/balance.js';

function inputFor(
  prevPop: number,
  newPop: number,
  records: PopulationChangeRecord[],
  prevLevel = 1,
  newLevel = 1
) {
  const state = newExtendedState(45);
  state.city.population = newPop;
  state.city.level = newLevel;
  const start = snapshotBalances(state);
  start.population = prevPop;
  start.level = prevLevel;
  start.populationChangesCount = 0;
  return {
    seed: 45,
    tick: 10,
    start,
    end: { ...snapshotBalances(state), population: newPop, level: newLevel },
    itemEntries: [],
    goldEntries: [],
    cityLevel: newLevel,
    populationChanges: records,
    shipCapacity: state.player.ship.capacity,
    buildings: [],
    playerWorkerCount: 0,
  };
}

function record(overrides: Partial<PopulationChangeRecord> = {}): PopulationChangeRecord {
  return {
    tick: 10,
    entity: 'city',
    prevPop: 200,
    newPop: 500,
    cause: 'growth',
    satisfiedStreak: BALANCE.population.consecutive_ticks_for_change,
    shortageStreak: 0,
    prevLevel: 1,
    newLevel: 2,
    ...overrides,
  };
}

function violationNames(input: ReturnType<typeof inputFor>): string[] {
  return checkInvariants(input).map((v) => v.invariant);
}

describe('population cause log invariant', () => {
  it('rejects a cause attributed to a different city entity', () => {
    const invalid = { ...record(), entity: 'other-city' } as unknown as PopulationChangeRecord;
    expect(violationNames(inputFor(200, 500, [invalid], 1, 2))).toContain('population_wrong_entity');
  });

  it('rejects a new record at the tick already covered by the checkpoint', () => {
    const input = inputFor(200, 500, [record({ tick: 9 })], 1, 2);
    input.start.tick = 9;
    expect(violationNames(input)).toContain('population_wrong_tick');
  });

  it.each([9, 8])('rejects repeated or out-of-order cause ticks (%i)', (tick) => {
    const chained = record({
      tick, prevPop: 500, newPop: 450, cause: 'decline', prevLevel: 2, newLevel: 1,
      satisfiedStreak: 0, shortageStreak: BALANCE.population.consecutive_ticks_for_change,
    });
    const input = inputFor(200, 450, [record({ tick: 9 }), chained]);
    expect(violationNames(input)).toContain('population_wrong_tick');
  });

  it('rejects truncation of previously checkpointed causes', () => {
    const input = inputFor(500, 500, [], 2, 2);
    input.start.populationChangesCount = 1;
    expect(violationNames(input)).toContain('population_log_truncated');
  });

  it('accepts a valid growth and decline chain returning to the checkpoint population', () => {
    const streak = BALANCE.population.consecutive_ticks_for_change;
    const growth = record({ tick: streak, prevPop: 1, newPop: 2, newLevel: 1 });
    const decline = record({
      tick: 2 * streak, prevPop: 2, newPop: 1, cause: 'decline', newLevel: 1,
      satisfiedStreak: 0, shortageStreak: streak,
    });
    const input = inputFor(1, 1, [growth, decline]);
    input.tick = 2 * streak;
    expect(checkInvariants(input)).toEqual([]);
  });

  it('retains legally stored goods on successive ticks after the city downgrades', () => {
    const state = newExtendedState(50);
    state.city.population = 500;
    state.city.level = 2;
    state.city.popShortageTicks = BALANCE.population.consecutive_ticks_for_change - 1;
    state.player.inventory.lua_mi = 6000;
    state.player.ship.cargo.lua_mi = 2;
    state.invariantCheckpoint = snapshotBalances(state);

    const downgraded = step(state, []).state;
    const following = step(downgraded, [{ type: 'UNLOAD_SHIP' }]).state;
    expect(downgraded.city.level).toBe(1);
    expect(following.player.inventory.lua_mi).toBe(6000);
    expect(following.player.ship.cargo.lua_mi).toBe(2);
    expect(following.invariantViolations).toEqual([]);
  });

  it('detects missing causes, wrong amounts, wrong cause/tick/streak, duplicates, and bad levels', () => {
    expect(violationNames(inputFor(200, 500, []))).toContain('population_missing_cause');
    expect(violationNames(inputFor(200, 501, [record({ newPop: 501 })]))).toContain('population_wrong_amount');
    expect(violationNames(inputFor(200, 500, [record({ cause: 'decline' })])).sort()).toContain('population_wrong_cause');
    expect(violationNames(inputFor(200, 500, [record({ satisfiedStreak: 0 })])).sort()).toContain('population_premature');
    expect(violationNames(inputFor(200, 500, [record({
      satisfiedStreak: BALANCE.population.consecutive_ticks_for_change + 1,
    })]))).toContain('population_wrong_streak');
    expect(violationNames(inputFor(200, 200, [record()]))).toContain('population_spurious_record');
    expect(violationNames(inputFor(200, 900, [record()]))).toContain('population_chain_break');
    expect(violationNames(inputFor(200, 500, [record({ tick: 0 })]))).toContain('population_wrong_tick');
    expect(violationNames(inputFor(200, 500, [record({ newLevel: 1 })]))).toContain('population_level_mismatch');
    expect(violationNames(inputFor(200, 500, [], 1, 99))).toContain('population_level_mismatch');
    expect(violationNames(inputFor(200, -1, []))).toContain('population_invalid');

    const first = record();
    const second = record({ tick: 10, prevPop: 500, newPop: 1250, prevLevel: 2, newLevel: 3 });
    expect(violationNames(inputFor(200, 1250, [first, second]))).toContain('population_level_mismatch');
    expect(violationNames(inputFor(200, 500, [record(), record()]))).toContain('population_chain_break');
  });

  it('records a real population transition from step with cause and threshold streak', () => {
    const state = newExtendedState(46);
    state.player.inventory.banh_mi = 20;
    state.city.popSatisfiedTicks = BALANCE.population.consecutive_ticks_for_change - 1;
    state.invariantCheckpoint = snapshotBalances(state);
    const result = step(state, []);
    expect(result.state.city.populationChanges).toEqual([
      {
        tick: 1,
        entity: 'city',
        prevPop: 200,
        newPop: Math.floor(200 * BALANCE.population.growth_factor_per_day),
        cause: 'growth',
        satisfiedStreak: BALANCE.population.consecutive_ticks_for_change,
        shortageStreak: 0,
        prevLevel: 1,
        newLevel: 2,
      },
    ]);
    expect(result.events).toContain('Thanh pho tang cap 2 o tick 1');
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('records a real shortage-driven decline from step', () => {
    const state = newExtendedState(49);
    state.city.popShortageTicks = BALANCE.population.consecutive_ticks_for_change - 1;
    state.invariantCheckpoint = snapshotBalances(state);
    const result = step(state, []);
    expect(result.state.city.populationChanges).toEqual([
      expect.objectContaining({
        tick: 1,
        entity: 'city',
        prevPop: 200,
        newPop: Math.floor(200 * (1 - BALANCE.population.decline_pct_per_day)),
        cause: 'decline',
        satisfiedStreak: 0,
        shortageStreak: BALANCE.population.consecutive_ticks_for_change,
      }),
    ]);
  });

  it('recomputes and reports a downward city-level transition on decline', () => {
    const state = newExtendedState(50);
    state.city.population = 500;
    state.city.level = 2;
    state.city.popShortageTicks = BALANCE.population.consecutive_ticks_for_change - 1;
    state.player.inventory.banh_mi = 100;
    state.invariantCheckpoint = snapshotBalances(state);
    const result = step(state, []);
    expect(result.state.city.population).toBe(450);
    expect(result.state.city.level).toBe(1);
    expect(result.events).toContain('Thanh pho giam cap 1 o tick 1');
    expect(result.state.city.populationChanges).toHaveLength(1);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('step catches a population mutation that has no cause record', () => {
    const state = newExtendedState(47);
    state.city.population = 500;
    state.city.level = 2;
    // Keep the checkpoint from before the test-side mutation as the transition baseline.
    const result = step(state, []);
    expect(result.state.invariantViolations.some((v) => v.invariant === 'population_missing_cause')).toBe(true);
  });
});
