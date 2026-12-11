// tests/update-order.test.ts
// T1: the tick must run exactly the eight documented steps, in order 1..8.
import { describe, it, expect } from 'vitest';
import { newExtendedState } from '@/sim/state.js';
import { step, DEFAULT_STEPS, StepFn } from '@/sim/step.js';

describe('tick update order', () => {
  it('runs the eight steps in the documented order 1..8', () => {
    const calls: number[] = [];
    const fakeSteps: StepFn[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => () => {
      calls.push(n);
    });

    step(newExtendedState(1), [], fakeSteps);

    expect(calls).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('runs each step exactly once per tick', () => {
    const calls: string[] = [];
    const fakeSteps: StepFn[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => () => {
      calls.push(`step-${n}`);
    });

    step(newExtendedState(1), [], fakeSteps);
    step(newExtendedState(2), [], fakeSteps);

    expect(calls).toHaveLength(16);
    expect(calls.slice(0, 8)).toEqual([
      'step-1',
      'step-2',
      'step-3',
      'step-4',
      'step-5',
      'step-6',
      'step-7',
      'step-8',
    ]);
  });

  it('DEFAULT_STEPS is the eight real steps in the documented order', () => {
    expect(DEFAULT_STEPS).toHaveLength(8);
    expect(DEFAULT_STEPS.map((fn) => fn.name)).toEqual([
      'applyCommands',
      'runProduction',
      'runShipping',
      'runConsumptionAndFaucet',
      'runMarketMakerAndPrices',
      'runPopulationCounters',
      'runTrustDailyForget',
      'runMetricsAndInvariants',
    ]);
    expect(new Set(DEFAULT_STEPS).size).toBe(8);
  });

  it('increments the tick before step 1 and shares one ledger/events per tick', () => {
    const seenTicks: number[] = [];
    const probe: StepFn = (ctx) => {
      seenTicks.push(ctx.state.tick);
      ctx.events.push('probe-event');
      ctx.ledger.record(ctx.state.tick, 'probe', 1, 'player');
    };

    const result = step(newExtendedState(1), [], [probe]);

    expect(seenTicks).toEqual([1]);
    expect(result.state.tick).toBe(1);
    expect(result.events).toEqual(['probe-event']);
    expect(result.ledger.getEntries()).toHaveLength(1);
  });
});
