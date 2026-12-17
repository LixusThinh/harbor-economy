import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getBuilding } from '@/sim/balance.js';
import { stateHash } from '@/sim/hash.js';
import { replay, runSimulation } from '@/sim/replay.js';
import { newExtendedState } from '@/sim/state.js';
import { step } from '@/sim/step.js';
import { snapshotBalances } from '@/sim/invariants.js';
import { resetOrisPolicy, setOrisPolicy } from '@/sim/npc/oris.js';

beforeEach(() => setOrisPolicy({ act: () => ({ type: 'wait' }) }));
afterEach(() => resetOrisPolicy());

const BUILDING_ID = 'nong_tra_lua';
const BUILD_COST = getBuilding(BUILDING_ID).build_cost;

function stateWithGold(gold: number) {
  const state = newExtendedState(17);
  state.player.gold = gold;
  state.invariantCheckpoint = snapshotBalances(state);
  return state;
}

function buildAction(id?: number) {
  return { type: 'BUILD' as const, buildingId: BUILDING_ID, id };
}

describe('command deduplication', () => {
  it('applies two same-type builds in one tick without treating their costs as duplicates', () => {
    const state = stateWithGold(BUILD_COST * 2);
    const result = step(state, [buildAction(), buildAction()]);

    expect(result.state.player.buildings).toHaveLength(2);
    expect(result.state.player.gold).toBe(0);
    expect(result.state.player.sinkTotal).toBe(BUILD_COST * 2);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('processes same-tick builds in order and rejects the second for insufficient funds', () => {
    const state = stateWithGold(BUILD_COST);
    const result = step(state, [buildAction(), buildAction()]);

    expect(result.state.player.buildings).toHaveLength(1);
    expect(result.state.player.gold).toBe(0);
    expect(result.state.player.gold).toBeGreaterThanOrEqual(0);
    expect(result.state.player.sinkTotal).toBe(BUILD_COST);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('applies a resent explicit command id exactly once', () => {
    const state = stateWithGold(BUILD_COST * 2);
    state.invariantPeriod = 0;
    const result = step(state, [buildAction(23), buildAction(23)]);

    expect(result.state.player.buildings).toHaveLength(1);
    expect(result.state.player.gold).toBe(BUILD_COST);
    expect(result.state.ledger.gold.filter((entry) => entry.reason === 'build_cost')).toHaveLength(1);
    expect(result.events).toContain('Bo qua lenh trung id 23 o tick 1');
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('replays two same-tick builds with identical hashes', () => {
    const initial = stateWithGold(BUILD_COST * 2);
    const actions = [buildAction(), buildAction()];
    const first = runSimulation(initial, 1, () => actions, { hashEvery: 1 });
    const second = runSimulation(initial, 1, () => actions, { hashEvery: 1 });

    expect(second.hashes).toEqual(first.hashes);
    expect(stateHash(second.finalState)).toBe(stateHash(first.finalState));
    expect(stateHash(replay(initial, first.log))).toBe(stateHash(first.finalState));
  });
});
