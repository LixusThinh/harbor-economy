import { describe, expect, it } from 'vitest';
import { BALANCE, getItem } from '@/sim/balance.js';
import { newExtendedState } from '@/sim/state.js';
import { step, DEFAULT_STEPS } from '@/sim/step.js';
import { getDemand } from '@/sim/population.js';

describe('Oris trade trust', () => {
  it('caps a high-value non-dumping sale at 20 trust and traces the command', () => {
    const state = newExtendedState(24);
    state.player.ship.atHome = false;
    state.player.ship.atOris = true;
    state.player.ship.ticksToArrival = 0;
    state.player.ship.cargo.rum = state.player.ship.capacity;
    state.orisPrices.rum = {
      item: 'rum',
      stock: state.npcs.find((npc) => npc.id === 'oris')!.inventory.rum,
      sRef: getDemand('rum', 200) * BALANCE.day_ticks,
      display: BALANCE.m_max * getItem('rum').p_base,
    };

    const result = step(state, [
      { id: 901, type: 'SELL_AT_ORIS', item: 'rum', qty: state.player.ship.capacity },
    ], [DEFAULT_STEPS[0]]);
    const oris = result.state.npcs.find((npc) => npc.id === 'oris')!;
    const trace = result.events.find((event) => event.startsWith('Trust oris:'));
    expect(oris.trust).toBe(20);
    expect(result.state.trustDayChange.oris).toBe(20);
    expect(trace).toContain('cmd=901');
    expect(trace).toContain('delta=20');
    expect(trace).toContain('(trade)');
  });
});
