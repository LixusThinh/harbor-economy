import { describe, expect, it } from 'vitest';
import { nextFloat, nextInt } from '@/sim/rng.js';

describe('state-resident mulberry32 RNG', () => {
  it('distributes 10,000 inclusive integer draws across all six faces', () => {
    const state = { rngState: 42 };
    const counts = [0, 0, 0, 0, 0, 0];
    let sum = 0;

    for (let i = 0; i < 10_000; i++) {
      const value = nextInt(state, 1, 6);
      expect(Number.isInteger(value) && value >= 1 && value <= 6).toBe(true);
      counts[value - 1]++;
      sum += value;
    }

    expect(counts.every((count) => count >= 1400 && count <= 1950)).toBe(true);
    expect(counts.reduce((total, count) => total + count, 0)).toBe(10_000);
    expect(sum / 10_000).toBeGreaterThanOrEqual(3.4);
    expect(sum / 10_000).toBeLessThanOrEqual(3.6);
  });

  it('generates floats in [0, 1) with a balanced lower half', () => {
    const state = { rngState: 42 };
    let belowHalf = 0;
    for (let i = 0; i < 10_000; i++) {
      const value = nextFloat(state);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      if (value < 0.5) belowHalf++;
    }
    expect(belowHalf).toBeGreaterThanOrEqual(4500);
    expect(belowHalf).toBeLessThanOrEqual(5500);
  });

  it('keeps state-resident streams reproducible and serializable', () => {
    const first = { rngState: 123 };
    const second = { rngState: 123 };
    const firstSequence = Array.from({ length: 1000 }, () => nextUIntDraw(first));
    const secondSequence = Array.from({ length: 1000 }, () => nextUIntDraw(second));
    expect(firstSequence).toEqual(secondSequence);
    expect(first.rngState).not.toBe(123);

    const uninterrupted = { rngState: 789 };
    const uninterruptedValues = Array.from({ length: 200 }, () => nextFloat(uninterrupted));
    const split = { rngState: 789 };
    const firstHalf = Array.from({ length: 100 }, () => nextFloat(split));
    const restored = JSON.parse(JSON.stringify(split)) as { rngState: number };
    const secondHalf = Array.from({ length: 100 }, () => nextFloat(restored));
    expect([...firstHalf, ...secondHalf]).toEqual(uninterruptedValues);
    expect(restored.rngState).toBe(uninterrupted.rngState);
    expect(Number.isInteger(restored.rngState)).toBe(true);
  });

  it('validates inclusive integer bounds', () => {
    const state = { rngState: 1 };
    expect(nextInt(state, 5, 5)).toBe(5);
    expect(() => nextInt(state, 1.5, 6)).toThrow(RangeError);
    expect(() => nextInt(state, 1, 6.5)).toThrow(RangeError);
    expect(() => nextInt(state, 7, 6)).toThrow(RangeError);
  });
});

function nextUIntDraw(state: { rngState: number }): number {
  return nextFloat(state);
}
