// tests/slippage.test.ts
// Slippage: selling Q in one chunk equals sum of split chunks (ordering invariance).
import { describe, it, expect } from 'vitest';
import { BALANCE, getItem } from '@/sim/balance.js';
import { priceTarget, slippageSell, slippageBuy } from '@/sim/market.js';
import { orderingInvariance } from '@/sim/trade.js';

describe('slippage', () => {
  const sRef = 2000;
  const display = 20;

  it('selling whole equals selling in chunks', () => {
    const ctx = {
      port: 'oris' as const,
      item: 'banh_mi' as const,
      stock: sRef,
      sRef,
      display,
    };
    const result = orderingInvariance(ctx, 100, [30, 30, 40]);
    expect(result.equal).toBe(true);
    expect(result.whole).toBeCloseTo(result.split, 0);
  });

  it('slippage decreases as Q increases', () => {
    const s1 = slippageSell(0, 100, sRef);
    const s2 = slippageSell(0, 500, sRef);
    const s3 = slippageSell(0, 1500, sRef);
    expect(s1).toBeGreaterThan(s2);
    expect(s2).toBeGreaterThan(s3);
  });

  it('slippage clamps at min 0.5', () => {
    const s = slippageSell(0, 10000, sRef);
    expect(s).toBeGreaterThanOrEqual(BALANCE.slippage_sell_min_factor);
    expect(s).toBeLessThanOrEqual(1.0);
  });

  it('buy slippage increases as Q increases', () => {
    const b1 = slippageBuy(0, 100, sRef);
    const b2 = slippageBuy(0, 500, sRef);
    expect(b2).toBeGreaterThan(b1);
    expect(b2).toBeLessThanOrEqual(BALANCE.slippage_buy_max_factor);
  });

  it('price target at sRef equals p_base', () => {
    const item = getItem('banh_mi');
    const p = priceTarget(item.p_base, sRef, sRef);
    expect(p).toBe(item.p_base);
  });

  it('price target clamps at m_max when very scarce', () => {
    const item = getItem('banh_mi');
    const p = priceTarget(item.p_base, 1, sRef * 10); // ratio = 0.1
    expect(p).toBeGreaterThan(item.p_base);
  });

  it('price target clamps at m_min when very abundant', () => {
    const item = getItem('banh_mi');
    const p = priceTarget(item.p_base, sRef * 10, sRef); // ratio = 10
    expect(p).toBeLessThan(item.p_base);
  });
});
