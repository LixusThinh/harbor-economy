import { describe, expect, it } from 'vitest';
import { newExtendedState, type ExtendedState } from '@/sim/state.js';
import { DEFAULT_STEPS, step } from '@/sim/step.js';

function stateWithGift(): ExtendedState {
  const state = newExtendedState(805);
  state.player.inventory.go = 3;
  return state;
}

function gift(state: ExtendedState): ExtendedState {
  return step(state, [
    { type: 'GIFT', npcId: 'oris', item: 'go', qty: 1 },
  ], [DEFAULT_STEPS[0]]).state;
}

describe('legacy state defaults', () => {
  it.each([
    ['giftedNpcDay', ['giftedNpcDay']],
    ['giftedNpcDay and trustDayChange', ['giftedNpcDay', 'trustDayChange']],
  ])('fills missing %s before processing GIFT', (_description, missingFields) => {
    const expected = gift(stateWithGift());
    const legacy = JSON.parse(JSON.stringify(stateWithGift())) as ExtendedState;
    for (const field of missingFields) {
      delete (legacy as unknown as Record<string, unknown>)[field];
    }

    let actual: ExtendedState | undefined;
    expect(() => {
      actual = gift(legacy);
    }).not.toThrow();
    expect(actual).toEqual(expected);
    for (const field of missingFields) {
      expect(legacy).not.toHaveProperty(field);
    }
  });
});
