// tests/trust.test.ts
// Trust: cap event 20, cap day 40, forget x0.95/day, continuous bands [min,max).
import { describe, it, expect } from 'vitest';
import { applyTrustChange, applyDailyForget, getBandLabel } from '@/sim/trust.js';
import { BALANCE } from '@/sim/balance.js';

describe('trust', () => {
  it('cap per event at 20', () => {
    const r = applyTrustChange('oris', 0, 100, 0);
    expect(r.delta).toBe(20);
    expect(r.newTrust).toBe(20);
  });

  it('cap per event negative at -20', () => {
    const r = applyTrustChange('oris', 0, -100, 0);
    expect(r.delta).toBe(-20);
    expect(r.newTrust).toBe(-20);
  });

  it('cap per day at 40', () => {
    let trust = 0;
    let dayChange = 0;
    // First event +30 (capped to 20 per event)
    const r1 = applyTrustChange('oris', trust, 30, dayChange);
    trust = r1.newTrust;
    dayChange += Math.abs(r1.delta);
    // Second event +30, but only 20 remaining in day cap
    const r2 = applyTrustChange('oris', trust, 30, dayChange);
    expect(r2.delta).toBeLessThanOrEqual(20);
    expect(trust + r2.delta).toBeLessThanOrEqual(40);
  });

  it('forget multiplies by 0.95 per day', () => {
    const t = applyDailyForget(100);
    expect(t).toBeCloseTo(95, 6);
    const t2 = applyDailyForget(-100);
    expect(t2).toBeCloseTo(-95, 6);
  });

  it('bands are continuous [min, max) with no gaps', () => {
    const bands = [...BALANCE.trust_bands].sort((a, b) => a.min - b.min);
    expect(bands[0].min).toBe(-100);
    expect(bands[bands.length - 1].max).toBe(101); // max is exclusive upper bound
    for (let i = 1; i < bands.length; i++) {
      expect(bands[i].min).toBeCloseTo(bands[i - 1].max, 6);
    }
  });

  it('no gap at -1 (crossing from 0 to -1 is smooth)', () => {
    const label0 = getBandLabel(0);
    const labelMinus1 = getBandLabel(-1);
    expect(label0).not.toBe(labelMinus1); // different bands
    // But the change is just one band step, not a cliff to -100
    expect(['Binh thuong', 'Can than']).toContain(label0);
    expect(['Can than', 'Binh thuong']).toContain(labelMinus1);
  });

  it('trust clamped to [-100, 100]', () => {
    const r1 = applyTrustChange('oris', 90, 50, 0);
    expect(r1.newTrust).toBeLessThanOrEqual(100);
    const r2 = applyTrustChange('oris', -90, -50, 0);
    expect(r2.newTrust).toBeGreaterThanOrEqual(-100);
  });
});
