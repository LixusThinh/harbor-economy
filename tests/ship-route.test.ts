// A ship sent to Oris must arrive at Oris, then be able to sail home.
import { describe, it, expect } from 'vitest';
import { newExtendedState } from '@/sim/state.js';
import { step } from '@/sim/step.js';
import { BALANCE } from '@/sim/balance.js';

describe('ship route', () => {
  it('arrives at Oris after port_distance_ticks and returns home on command', () => {
    const trip = BALANCE.ship.port_distance_ticks;
    let s = step(newExtendedState(1), [{ type: 'SEND_SHIP_TO_ORIS' }]).state;
    for (let i = 1; i < trip; i++) s = step(s, []).state;
    expect(s.player.ship.atOris).toBe(true);
    expect(s.player.ship.atHome).toBe(false);

    s = step(s, [{ type: 'SEND_SHIP_HOME' }]).state;
    for (let i = 1; i < trip; i++) s = step(s, []).state;
    expect(s.player.ship.atHome).toBe(true);
    expect(s.player.ship.atOris).toBe(false);
  });
});
