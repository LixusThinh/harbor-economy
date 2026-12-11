// tests/price-table.test.ts
// Price table: m(ratio_max) = m_min, monotonic decreasing.
import { describe, it, expect } from 'vitest';
import { mFromRatio } from '@/sim/market.js';
import { BALANCE } from '@/sim/balance.js';

describe('price table', () => {
  it('m(ratio_max) == m_min', () => {
    const m = mFromRatio(BALANCE.ratio_max);
    expect(m).toBeCloseTo(BALANCE.m_min, 6);
  });

  it('m(1.0) == 1.0', () => {
    expect(mFromRatio(1.0)).toBeCloseTo(1.0, 6);
  });

  it('m is monotonically decreasing', () => {
    const ratios = [0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0];
    const ms = ratios.map((r) => mFromRatio(r));
    for (let i = 1; i < ms.length; i++) {
      expect(ms[i]).toBeLessThanOrEqual(ms[i - 1]);
    }
  });

  it('m is clamped within [m_min, m_max]', () => {
    expect(mFromRatio(0)).toBeLessThanOrEqual(BALANCE.m_max);
    expect(mFromRatio(100)).toBeGreaterThanOrEqual(BALANCE.m_min);
  });
});
