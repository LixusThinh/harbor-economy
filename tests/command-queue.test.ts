import { describe, expect, it } from 'vitest';
import { getBuilding } from '@/sim/balance.js';
import { stateHash } from '@/sim/hash.js';
import { enqueue, newExtendedState } from '@/sim/state.js';
import { step } from '@/sim/step.js';

describe('state command queue', () => {
  it('applies queued commands once, before the step arguments, then removes them', () => {
    const state = newExtendedState(1);
    const building = getBuilding('nong_tra_lua');
    state.player.gold = building.build_cost;
    enqueue(state, 0, { type: 'BUILD', buildingId: 'nong_tra_lua' });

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
    enqueue(withQueue, 0, { type: 'GIFT', npcId: 'missing_npc' as never });
    enqueue(withQueue, 50, { type: 'HIRE_WORKER' });
    expect(stateHash(withQueue)).not.toBe(stateHash(withoutQueue));

    const afterStep = step(withQueue, []).state;
    expect(afterStep.commandQueue).toEqual([
      { tick: 50, actions: [{ type: 'HIRE_WORKER' }] },
    ]);
    const restored = JSON.parse(JSON.stringify(afterStep));
    expect(restored.commandQueue).toEqual(afterStep.commandQueue);
  });

  it('enqueue groups commands that share a tick and appends new tick entries', () => {
    const state = newExtendedState(1);
    enqueue(state, 5, { type: 'HIRE_WORKER' });
    enqueue(state, 5, { type: 'FIRE_WORKER' });
    enqueue(state, 3, { type: 'GIFT', npcId: 'oris' });
    expect(state.commandQueue).toEqual([
      { tick: 5, actions: [{ type: 'HIRE_WORKER' }, { type: 'FIRE_WORKER' }] },
      { tick: 3, actions: [{ type: 'GIFT', npcId: 'oris' }] },
    ]);
  });
});
