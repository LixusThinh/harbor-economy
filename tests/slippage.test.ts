// tests/slippage.test.ts
// Slippage: selling Q in one chunk equals sum of split chunks (ordering invariance).
import { describe, it, expect } from 'vitest';
import { BALANCE, getItem } from '@/sim/balance.js';
import { priceTarget, slippageSell, slippageBuy } from '@/sim/market.js';
import { buyPrice, orderingInvariance, sellPrice } from '@/sim/trade.js';
import { newExtendedState } from '@/sim/state.js';
import { DEFAULT_STEPS, step, type StepFn } from '@/sim/step.js';

describe('slippage', () => {
  const sRef = 2000;
  const display = 20;

  it('uses the one-unit reference floor for both quotes when stock reference is zero', () => {
    const context = { port: 'oris' as const, item: 'banh_mi' as const, stock: 10, sRef: 0, display };
    const sell = sellPrice(context, 1, 0);
    const buy = buyPrice(context, 1, 0);
    expect(sell.newStock).toBe(11);
    expect(buy.newStock).toBe(9);
    expect(sell.unitPrice).toBeCloseTo(display * (1 - BALANCE.spread) * 0.75);
    expect(buy.unitPrice).toBeCloseTo(display * (1 + BALANCE.spread) * 1.25);
    expect(orderingInvariance(context, 3, [1, 2]).equal).toBe(true);
  });

  it('resets all port and item counters before actions at each slippage boundary', () => {
    const initial = newExtendedState(42);
    initial.tick = BALANCE.slippage_window_ticks - 2;
    initial.slippageWindow = {
      'home:ca': 3,
      'oris:banh_mi': 5,
      'oris:banh_mi:buy': 7,
    };
    const before = step(initial, []).state;
    expect(before.slippageWindow).toEqual(initial.slippageWindow);

    const trade: StepFn = ({ state }) => {
      expect(state.slippageWindow).toEqual({
        'home:ca': 0,
        'oris:banh_mi': 0,
        'oris:banh_mi:buy': 0,
      });
      state.slippageWindow['oris:banh_mi'] += 1;
    };
    const boundary = step(before, [], [DEFAULT_STEPS[0], trade, ...DEFAULT_STEPS.slice(1)]).state;
    expect(boundary.slippageWindow).toEqual({
      'home:ca': 0,
      'oris:banh_mi': 1,
      'oris:banh_mi:buy': 0,
    });
    expect(step(boundary, []).state.slippageWindow).toEqual(boundary.slippageWindow);
  });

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
    expect(result.whole).toBe(result.split);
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
