// GDD §3.1-3.2: the display price stays within [m_min, m_max] × P_base.
import { describe, it, expect } from 'vitest';
import { newExtendedState } from '@/sim/state.js';
import { step, DEFAULT_STEPS, StepFn } from '@/sim/step.js';
import { BALANCE, getItem } from '@/sim/balance.js';

const run = (factor: number) => {
  const display = getItem('banh_mi').p_base * factor;
  const inject: StepFn = ({ state }) => { state.prices.banh_mi.display = display; };
  const first = step(newExtendedState(42), []).state;
  const steps = [...DEFAULT_STEPS.slice(0, -1), inject, DEFAULT_STEPS[DEFAULT_STEPS.length - 1]];
  return step(first, [], steps).state.invariantViolations.map((v) => v.invariant);
};

describe('price bounds invariant', () => {
  it('accepts both bounds', () => {
    expect(run(BALANCE.m_min)).toEqual([]);
    expect(run(BALANCE.m_max)).toEqual([]);
  });

  it('reports a price outside them', () => {
    expect(run(BALANCE.m_min - 0.01)).toContain('price_out_of_bounds');
    expect(run(BALANCE.m_max + 0.01)).toContain('price_out_of_bounds');
  });

  it('checks Oris display prices against the same strict bounds', () => {
    const first = step(newExtendedState(43), []).state;
    const inject: StepFn = ({ state }) => {
      state.orisPrices.banh_mi.display = getItem('banh_mi').p_base * (BALANCE.m_max + 0.01);
    };
    const steps = [...DEFAULT_STEPS.slice(0, -1), inject, DEFAULT_STEPS[DEFAULT_STEPS.length - 1]];
    const result = step(first, [], steps).state;
    expect(result.invariantViolations).toContainEqual(expect.objectContaining({
      entity: 'oris:banh_mi',
      invariant: 'price_out_of_bounds',
    }));
  });
});
