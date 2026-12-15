// src/sim/market.ts
// Price model: linear interpolation on price_table anchor points.
// Slippage: integral over Q_cum within window, no ordering advantage.

import type { ItemId } from './balance';
import { BALANCE, getItem } from './balance';

export function mFromRatio(ratio: number): number {
  const pts = BALANCE.price_table.slice().sort((a, b) => a.ratio - b.ratio);
  if (ratio <= pts[0].ratio) return pts[0].m;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (ratio >= a.ratio && ratio <= b.ratio) {
      const t = (ratio - a.ratio) / (b.ratio - a.ratio);
      return a.m + t * (b.m - a.m);
    }
  }
  return pts[pts.length - 1].m;
}

export function priceTarget(pBase: number, stock: number, sRef: number): number {
  const ratio = stock / Math.max(sRef, 1);
  const m = mFromRatio(ratio);
  return pBase * m;
}

export function smoothPrice(
  prevDisplay: number,
  target: number,
  alpha: number = BALANCE.price_smooth_alpha
): number {
  return prevDisplay + alpha * (target - prevDisplay);
}

export function isValidPrice(price: number): boolean {
  return Number.isFinite(price) && price >= 0;
}

// ---------- Slippage (integral form) ----------

// f_sell(r) = 1 - 0.5*r clamped to [0.5, 1.0]
// Integral of f(r) dr from r0 to r1 where r = Q/S_ref
// Break point where 1 - 0.5*r = 0.5 => r = 1

function integralSell(r0: number, r1: number): number {
  const clampR = 1.0;
  const a = Math.max(r0, 0.0);
  const b = Math.min(r1, clampR);
  let res = 0;
  if (b > a) {
    // integral of (1 - 0.5*r) = r - 0.25*r^2
    res += (b - a) - 0.25 * (b * b - a * a);
  }
  if (r1 > clampR) {
    res += BALANCE.slippage_sell_min_factor * (r1 - Math.max(r0, clampR));
  }
  return res / (r1 - r0);
}

function integralBuy(r0: number, r1: number): number {
  const clampR = 1.0;
  const a = Math.max(r0, 0.0);
  const b = Math.min(r1, clampR);
  let res = 0;
  if (b > a) {
    // integral of (1 + 0.5*r) = r + 0.25*r^2
    res += (b - a) + 0.25 * (b * b - a * a);
  }
  if (r1 > clampR) {
    res += BALANCE.slippage_buy_max_factor * (r1 - Math.max(r0, clampR));
  }
  return res / (r1 - r0);
}

export function slippageSell(q0: number, q1: number, sRef: number): number {
  if (q1 <= q0) return 1.0;
  const depth = Math.max(sRef, 1);
  return integralSell(q0 / depth, q1 / depth);
}

export function slippageBuy(q0: number, q1: number, sRef: number): number {
  if (q1 <= q0) return 1.0;
  const depth = Math.max(sRef, 1);
  return integralBuy(q0 / depth, q1 / depth);
}

// ---------- Price display ----------

export function getPriceDisplay(itemId: ItemId, stock: number, sRef: number): number {
  const item = getItem(itemId);
  return priceTarget(item.p_base, stock, sRef);
}

