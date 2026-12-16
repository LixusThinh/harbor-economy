// tests/invariants.test.ts
// Pure invariant checker: each named invariant catches its intentional break,
// reporting seed/tick/entity. All comparisons are exact integer.
import { describe, it, expect } from 'vitest';
import { checkInvariants, snapshotBalances, type InvariantCheckInput } from '@/sim/invariants.js';
import { newExtendedState } from '@/sim/state.js';
import { step, DEFAULT_STEPS } from '@/sim/step.js';
import type { ItemId } from '@/sim/state.js';
import { BALANCE, getCityLevel } from '@/sim/balance.js';

function itemStock(...pairs: [ItemId, number][]): Record<ItemId, number> {
  const out = {} as Record<ItemId, number>;
  for (const [item, qty] of pairs) out[item] = qty;
  return out;
}

function baseInput(overrides: Partial<InvariantCheckInput> = {}): InvariantCheckInput {
  return {
    seed: 7,
    tick: 10,
    start: {
      gold: { player: 1000, oris_treasury: 5000 },
      items: { player: itemStock(['banh_mi', 10]), ship: itemStock(), oris: itemStock() },
      population: 200,
      level: 1,
      populationChangesCount: 0,
    },
    end: {
      gold: { player: 1000, oris_treasury: 5000 },
      items: { player: itemStock(['banh_mi', 10]), ship: itemStock(), oris: itemStock() },
      population: 200,
      level: 1,
      populationChangesCount: 0,
    },
    itemEntries: [],
    goldEntries: [],
    cityLevel: 1,
    populationChanges: [],
    shipCapacity: 50,
    buildings: [],
    playerWorkerCount: 0,
    ...overrides,
  };
}

function invariants(input: InvariantCheckInput): string[] {
  return checkInvariants(input).map((v) => v.invariant);
}

function populationInput(
  prevPop: number,
  endPop: number,
  populationChanges: InvariantCheckInput['populationChanges'] = [],
  prevLevel = 1,
  endLevel = 1
): InvariantCheckInput {
  const base = baseInput();
  return {
    ...base,
    start: { ...base.start, population: prevPop, level: prevLevel },
    end: { ...base.end, population: endPop, level: endLevel },
    populationChanges,
  };
}

function validGrowthRecord(overrides: Partial<InvariantCheckInput['populationChanges'][number]> = {}) {
  return {
    tick: 10,
    entity: 'city',
    prevPop: 200,
    newPop: 500,
    cause: 'growth' as const,
    satisfiedStreak: BALANCE.population.consecutive_ticks_for_change,
    shortageStreak: 0,
    prevLevel: 1,
    newLevel: 2,
    ...overrides,
  };
}

describe('invariant checker', () => {
  it('reports no violations for a clean, conserved state', () => {
    expect(checkInvariants(baseInput())).toEqual([]);
  });

  it('catches negative inventory with seed/tick/entity', () => {
    const input = baseInput({
      end: {
        gold: { player: 1000, oris_treasury: 5000 },
        items: { player: itemStock(['banh_mi', -1]), ship: itemStock(), oris: itemStock() },
      },
    });
    const violations = checkInvariants(input);
    expect(invariants(input)).toContain('negative_inventory');
    const v = violations.find((x) => x.invariant === 'negative_inventory')!;
    expect(v).toMatchObject({ seed: 7, tick: 10, entity: 'player:banh_mi' });
  });

  it('catches doubled transfer goods via item_conservation', () => {
    const input = baseInput({
      itemEntries: [
        { tick: 10, item: 'banh_mi', from: 'player', to: 'ship', qty: 5, reason: 'transfer' },
      ],
      end: {
        gold: { player: 1000, oris_treasury: 5000 },
        // player correctly lost 5, but ship gained 10 (doubled).
        items: { player: itemStock(['banh_mi', 5]), ship: itemStock(['banh_mi', 10]), oris: itemStock() },
      },
    });
    expect(invariants(input)).toContain('item_conservation');
    const v = checkInvariants(input).find((x) => x.invariant === 'item_conservation')!;
    expect(v).toMatchObject({ seed: 7, tick: 10, entity: 'banh_mi' });
  });

  it('catches double revenue sharing a txId', () => {
    const input = baseInput({
      goldEntries: [
        { tick: 10, from: 'world', to: 'player', amount: 100, reason: 'x', kind: 'faucet', txId: 5 },
        { tick: 10, from: 'world', to: 'player', amount: 100, reason: 'x', kind: 'faucet', txId: 5 },
      ],
      end: {
        gold: { player: 1200, oris_treasury: 5000 },
        items: { player: itemStock(['banh_mi', 10]), ship: itemStock(), oris: itemStock() },
      },
    });
    expect(invariants(input)).toContain('duplicate_transaction');
  });

  it('catches player stock exceeding cap_per_good', () => {
    const input = baseInput({
      end: {
        gold: { player: 1000, oris_treasury: 5000 },
        items: { player: itemStock(['banh_mi', 6000]), ship: itemStock(), oris: itemStock() },
      },
    });
    const violations = checkInvariants(input);
    expect(invariants(input)).toContain('capacity_exceeded');
    const v = violations.find((x) => x.invariant === 'capacity_exceeded')!;
    expect(v.entity).toBe('player:banh_mi');
  });

  it('checks Oris inventory for negative stock and the fixed level-1 cap', () => {
    const base = baseInput();
    const overCap = {
      ...base,
      end: {
        ...base.end,
        items: { ...base.end.items, oris: itemStock(['banh_mi', getCityLevel(1).cap_per_good + 1]) },
      },
    };
    expect(invariants(overCap)).toContain('capacity_exceeded');
    const negative = {
      ...base,
      end: {
        ...base.end,
        items: { ...base.end.items, oris: itemStock(['banh_mi', -1]) },
      },
    };
    expect(invariants(negative)).toContain('negative_inventory');
  });

  it('uses the checkpoint level cap when a population decline lowers the current cap', () => {
    const base = baseInput();
    const input = {
      ...base,
      start: { ...base.start, level: 2 },
      end: {
        ...base.end,
        level: 1,
        population: 200,
        items: { player: itemStock(['banh_mi', 6000]), ship: itemStock(), oris: itemStock() },
      },
    };
    expect(invariants(input)).not.toContain('capacity_exceeded');
  });

  it('checks population changes have correct amount, cause, streak, chain, level and validity', () => {
    expect(invariants(populationInput(200, 500))).toContain('population_missing_cause');
    expect(invariants(populationInput(200, 501, [validGrowthRecord({ newPop: 501 })])))
      .toContain('population_wrong_amount');
    expect(invariants(populationInput(200, 500, [validGrowthRecord({ satisfiedStreak: 1 })])))
      .toContain('population_premature');
    expect(invariants(populationInput(200, 200, [validGrowthRecord()])))
      .toContain('population_spurious_record');
    expect(invariants(populationInput(200, 600, [validGrowthRecord()])))
      .toContain('population_chain_break');
    expect(invariants(populationInput(200, 500, [], 1, 99)))
      .toContain('population_level_mismatch');
    expect(invariants(populationInput(200, 500, [validGrowthRecord({ newLevel: 1 })], 1, 2)))
      .toContain('population_level_mismatch');
    expect(invariants(populationInput(-1, -1))).toContain('population_invalid');
  });

  it('catches ship cargo exceeding ship capacity', () => {
    const input = baseInput({
      end: {
        gold: { player: 1000, oris_treasury: 5000 },
        items: { player: itemStock(), ship: itemStock(['ca', 60]), oris: itemStock() },
      },
    });
    const violations = checkInvariants(input);
    expect(invariants(input)).toContain('capacity_exceeded');
    const v = violations.find((x) => x.invariant === 'capacity_exceeded')!;
    expect(v.entity).toBe('ship');
  });

  it('catches gold added without a faucet entry', () => {
    const input = baseInput({
      end: {
        gold: { player: 1500, oris_treasury: 5000 },
        items: { player: itemStock(['banh_mi', 10]), ship: itemStock(), oris: itemStock() },
      },
    });
    expect(invariants(input)).toContain('gold_conservation');
    const v = checkInvariants(input).find((x) => x.invariant === 'gold_conservation')!;
    expect(v).toMatchObject({ seed: 7, tick: 10, entity: 'player' });
  });

  it('catches a transformation that violates the recipe (wrong output qty)', () => {
    const input = baseInput({
      start: {
        gold: { player: 1000, oris_treasury: 5000 },
        items: { player: itemStock(['bot_mi', 10], ['banh_mi', 10]), ship: itemStock(), oris: itemStock() },
        population: 200,
        level: 1,
        populationChangesCount: 0,
      },
      itemEntries: [
        { tick: 10, item: 'bot_mi', from: 'player', to: 'void', qty: 1, reason: 'transformation' },
        { tick: 10, item: 'banh_mi', from: 'world', to: 'player', qty: 3, reason: 'transformation' },
      ],
      end: {
        gold: { player: 1000, oris_treasury: 5000 },
        items: { player: itemStock(['bot_mi', 9], ['banh_mi', 13]), ship: itemStock(), oris: itemStock() },
      },
    });
    expect(invariants(input)).toContain('transform_balance');
    // The item counts themselves are conserved; only the recipe ratio is wrong.
    expect(invariants(input)).not.toContain('item_conservation');
  });

  it('catches double-booked consumer payment (distinct txIds, same flow)', () => {
    const input = baseInput({
      goldEntries: [
        { tick: 10, from: 'world', to: 'player', amount: 100, reason: 'consumer_payment', kind: 'faucet', txId: 1, item: 'banh_mi' },
        { tick: 10, from: 'world', to: 'player', amount: 100, reason: 'consumer_payment', kind: 'faucet', txId: 2, item: 'banh_mi' },
      ],
      end: {
        gold: { player: 1200, oris_treasury: 5000 },
        items: { player: itemStock(['banh_mi', 10]), ship: itemStock(), oris: itemStock() },
      },
    });
    const violations = checkInvariants(input);
    expect(invariants(input)).toContain('duplicate_transaction');
    const v = violations.find(
      (x) => x.invariant === 'duplicate_transaction' && x.entity.includes('consumer_payment')
    )!;
    expect(v.entity).toBe('consumer_payment:banh_mi');
  });

  it('catches worker assignment over building slots (entity = building id)', () => {
    const input = baseInput({
      buildings: [{ id: 'nong_tra_lua', workerCount: 5 }], // worker_slots = 2
      playerWorkerCount: 5,
    });
    expect(invariants(input)).toContain('worker_assignment');
    const v = checkInvariants(input).find(
      (x) => x.invariant === 'worker_assignment' && x.entity === 'nong_tra_lua'
    )!;
    expect(v).toBeDefined();
  });

  it('catches total building workers exceeding player workerCount', () => {
    const input = baseInput({
      buildings: [
        { id: 'nong_tra_lua', workerCount: 2 },
        { id: 'coi_xay', workerCount: 2 },
      ],
      playerWorkerCount: 3, // Σ = 4 > 3
    });
    expect(invariants(input)).toContain('worker_assignment');
    const v = checkInvariants(input).find(
      (x) => x.invariant === 'worker_assignment' && x.entity === 'player'
    )!;
    expect(v).toBeDefined();
  });

  it('runs through step() and catches negative inventory injected test-side', () => {
    const state = newExtendedState(7);
    state.player.inventory['banh_mi'] = -5;
    state.invariantCheckpoint = snapshotBalances(state);
    const result = step(state, []);
    expect(result.state.invariantViolations).not.toEqual([]);
    const v = result.state.invariantViolations.find(
      (x) => x.invariant === 'negative_inventory'
    )!;
    expect(v).toMatchObject({ seed: 7, tick: 1, entity: 'player:banh_mi' });
  });

  it('runs through step() and catches gold added without a faucet', () => {
    const state = newExtendedState(8);
    state.invariantCheckpoint = snapshotBalances(state);
    state.player.gold += 1; // no ledger entry
    const result = step(state, []);
    expect(
      result.state.invariantViolations.some((v) => v.invariant === 'gold_conservation')
    ).toBe(true);
  });

  it('catches a double-booked faucet when step 4 runs twice in one tick', () => {
    const state = newExtendedState(9);
    state.city.population = 200;
    state.player.inventory['banh_mi'] = 100;
    state.invariantCheckpoint = snapshotBalances(state);
    const result = step(state, [], [
      DEFAULT_STEPS[3], // runConsumptionAndFaucet
      DEFAULT_STEPS[3], // run again -> double book
      DEFAULT_STEPS[7], // runMetricsAndInvariants
    ]);
    expect(
      result.state.invariantViolations.some((v) => v.invariant === 'duplicate_transaction')
    ).toBe(true);
  });
});
