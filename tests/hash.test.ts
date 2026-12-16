// tests/hash.test.ts
// T1: full-state hash must be key-order independent, sensitive to the whole
// state, and stable across calls.
import { describe, it, expect } from 'vitest';
import { ExtendedState, newExtendedState } from '@/sim/state.js';
import { stateHash } from '@/sim/hash.js';
import { BALANCE } from '@/sim/balance.js';

describe('state hash', () => {
  it('hashes equal states identically regardless of key insertion order', () => {
    const a = newExtendedState(3);
    a.player.inventory['banh_mi'] = 5;
    a.player.inventory['ca'] = 2;
    a.prices['banh_mi'] = { item: 'banh_mi', stock: 10, sRef: 20, display: 21 };
    a.prices['ca'] = { item: 'ca', stock: 1, sRef: 2, display: 3 };
    a.slippageWindow['home:banh_mi'] = 4;
    a.slippageWindow['home:ca'] = 6;

    const b = newExtendedState(3);
    b.player.inventory['ca'] = 2;
    b.player.inventory['banh_mi'] = 5;
    b.prices['ca'] = { item: 'ca', stock: 1, sRef: 2, display: 3 };
    b.prices['banh_mi'] = { item: 'banh_mi', stock: 10, sRef: 20, display: 21 };
    b.slippageWindow['home:ca'] = 6;
    b.slippageWindow['home:banh_mi'] = 4;

    // Same values, different top-level insertion order too.
    const c = Object.fromEntries(Object.entries(a).reverse()) as unknown as ExtendedState;

    expect(stateHash(b)).toBe(stateHash(a));
    expect(stateHash(c)).toBe(stateHash(a));
  });

  it('returns different hashes for different states', () => {
    const a = newExtendedState(5);
    const b = newExtendedState(5);
    b.player.gold += 1;

    expect(stateHash(a)).not.toBe(stateHash(b));
  });

  it('is sensitive to every part of the state, not just the old CLI fields', () => {
    const base = newExtendedState(9);
    const baseHash = stateHash(base);

    const mutations: Array<(s: ExtendedState) => void> = [
      (s) => {
        s.player.ship.cargo['ca'] = 1;
      },
      (s) => {
        s.rngState = 123456;
      },
      (s) => {
        s.loan.principal = 10;
      },
      (s) => {
        s.slippageWindow['home:ca'] = 1;
      },
      (s) => {
        s.npcs.push({
          id: 'oris',
          gold: 1,
          inventory: {} as ExtendedState['player']['inventory'],
          ships: 1,
          trust: 0,
          lastInteractionTick: 0,
        });
      },
      (s) => {
        s.contracts.push({
          id: 'c1',
          npcId: 'oris',
          item: 'banh_mi',
          quantity: 5,
          pricePerUnit: 20,
          deadlineTick: 100,
          advancePct: 0,
          rewardTrust: 1,
          penaltyTrust: -1,
          status: 'active',
          advancePaid: false,
        });
      },
      (s) => {
        s.eventLog.push('something');
      },
    ];

    for (const mutate of mutations) {
      const variant = newExtendedState(9);
      mutate(variant);
      expect(stateHash(variant)).not.toBe(baseHash);
    }
  });

  it('is stable across repeated calls and fixed-width', () => {
    const state = newExtendedState(11);
    const first = stateHash(state);
    expect(stateHash(state)).toBe(first);
    expect(first).toMatch(/^[0-9a-f]{8}$/);
  });

  it('is sensitive to deeply nested fields', () => {
    const base = newExtendedState(13);
    base.player.buildings = [
      { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
    ];
    const baseHash = stateHash(base);

    const withProgress = newExtendedState(13);
    withProgress.player.buildings = [
      { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0.5, workerCount: 0 },
    ];
    expect(stateHash(withProgress)).not.toBe(baseHash);

    const withPop = newExtendedState(13);
    withPop.city.popSatisfiedTicks = 42;
    expect(stateHash(withPop)).not.toBe(stateHash(newExtendedState(13)));

    const withCargo = newExtendedState(13);
    withCargo.player.ship.cargo['ca'] = 7;
    expect(stateHash(withCargo)).not.toBe(stateHash(newExtendedState(13)));
  });

  it('serializes population cause history and includes it in the full-state hash', () => {
    const state = newExtendedState(21);
    state.city.populationChanges.push({
      tick: 9,
      entity: 'city',
      prevPop: 200,
      newPop: 500,
      cause: 'growth',
      satisfiedStreak: BALANCE.population.consecutive_ticks_for_change,
      shortageStreak: 0,
      prevLevel: 1,
      newLevel: 2,
    });
    const restored = JSON.parse(JSON.stringify(state)) as ExtendedState;
    expect(restored.city.populationChanges).toEqual(state.city.populationChanges);
    expect(stateHash(restored)).toBe(stateHash(state));

    restored.city.populationChanges[0].cause = 'decline';
    expect(stateHash(restored)).not.toBe(stateHash(state));
  });
});
