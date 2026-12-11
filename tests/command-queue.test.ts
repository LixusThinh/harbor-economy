import { describe, expect, it } from 'vitest';
import { getBuilding } from '@/sim/balance.js';
import { stateHash } from '@/sim/hash.js';
import { newExtendedState } from '@/sim/state.js';
import { step } from '@/sim/step.js';

describe('state command queue', () => {
  it('applies queued commands once, before the step arguments, then removes them', () => {
    const state = newExtendedState(1);
    const building = getBuilding('nong_tra_lua');
    state.player.gold = building.build_cost;
    state.commandQueue = [
      { tick: 0, actions: [{ type: 'BUILD', buildingId: 'nong_tra_lua' }] },
    ];

    const afterFirst = step(state, [{ type: 'BUILD', buildingId: 'nong_tra_lua' }]).state;
    expect(afterFirst.player.buildings).toHaveLength(1);
    expect(afterFirst.player.gold).toBe(0);
    expect(afterFirst.commandQueue).toEqual([]);

    const afterSecond = step(afterFirst, []).state;
    expect(afterSecond.player.buildings).toHaveLength(1);
  });

  it('hashes queued commands and preserves commands beyond the run in JSON', () => {
    const withoutQueue = newExtendedState(7);
    const withQueue = newExtendedState(7);
    withQueue.commandQueue = [
      { tick: 0, actions: [{ type: 'GIFT', npcId: 'missing_npc' as never }] },
      { tick: 50, actions: [{ type: 'HIRE_WORKER' }] },
    ];
    expect(stateHash(withQueue)).not.toBe(stateHash(withoutQueue));

    const afterStep = step(withQueue, []).state;
    expect(afterStep.commandQueue).toEqual([
      { tick: 50, actions: [{ type: 'HIRE_WORKER' }] },
    ]);
    const restored = JSON.parse(JSON.stringify(afterStep));
    expect(restored.commandQueue).toEqual(afterStep.commandQueue);
  });
});
