import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GOLD_SCALE,
  formatGoldFromMg,
  formatPriceFromMg,
  mgToGold,
  NA_LABEL,
} from '../src/adapter';

describe('money formatting (integer mg -> display gold)', () => {
  it('converts integer mg using GOLD_SCALE=1000 matching src/sim/money.ts', () => {
    expect(DEFAULT_GOLD_SCALE).toBe(1000);
    expect(mgToGold(5_000_000)).toBe(5000);
    expect(mgToGold(15_181_880)).toBeCloseTo(15181.88, 6);
    expect(formatGoldFromMg(5_000_000)).toBe('5,000.000');
    expect(formatGoldFromMg(15_181_880)).toBe('15,181.880');
    expect(formatGoldFromMg(0)).toBe('0.000');
    expect(formatGoldFromMg(-45_500)).toBe('-45.500');
  });

  it('formats unit prices with 2 decimals', () => {
    expect(formatPriceFromMg(20_000)).toBe('20.00');
    expect(formatPriceFromMg(28_500)).toBe('28.50');
    expect(formatPriceFromMg(12_345, 1000)).toBe('12.35');
  });

  it('returns n/a for missing, NaN, Infinity, or invalid goldScale', () => {
    expect(formatGoldFromMg(null)).toBe(NA_LABEL);
    expect(formatGoldFromMg(undefined)).toBe(NA_LABEL);
    expect(formatGoldFromMg(Number.NaN)).toBe(NA_LABEL);
    expect(formatGoldFromMg(Number.POSITIVE_INFINITY)).toBe(NA_LABEL);
    expect(formatGoldFromMg(1000, 0)).toBe(NA_LABEL);
    expect(formatPriceFromMg(null)).toBe(NA_LABEL);
  });
});
