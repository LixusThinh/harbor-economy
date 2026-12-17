// src/sim/trade.ts
// Trade execution at Oris via ship.
// Player cannot sell to home port. Buy/sell only at Oris using slippage model.

import type { ItemId } from './balance';
import { BALANCE } from './balance';
import { slippageBuy, slippageSell } from './market';

export interface TradeResult {
  item: ItemId;
  qty: number;
  unitPrice: number;
  total: number;
  isSell: boolean;
  slippageFactor: number;
  newStock: number;
}

export interface PortContext {
  port: 'home' | 'oris';
  item: ItemId;
  stock: number; // S[c][g] at this port
  sRef: number;
  display: number; // P_display
}

/** Keep trust discounts from making an immediate same-port round trip profitable. */
export function effectiveBuyModifier(modifier: number): number {
  const spread = BALANCE.spread;
  const noArbitrageFloor = (1 - spread) / (1 + spread) - 1;
  return Math.max(modifier, noArbitrageFloor);
}

/** Compute sell unit price at a port. Player can only sell at Oris. */
export function sellPrice(ctx: PortContext, qty: number, qCumBefore: number): TradeResult {
  const spread = BALANCE.spread;

  const sRef = ctx.sRef;
  const qCumAfter = qCumBefore + qty;

  const slip = slippageSell(qCumBefore, qCumAfter, sRef);
  const unitPrice = ctx.display * (1 - spread) * slip;
  const total = Math.floor(cumulativeSellMg(ctx.display, sRef, qCumAfter))
    - Math.floor(cumulativeSellMg(ctx.display, sRef, qCumBefore));

  return {
    item: ctx.item,
    qty,
    unitPrice,
    total,
    isSell: true,
    slippageFactor: slip,
    newStock: ctx.stock + qty,
  };
}

/** Compute buy unit price at a port. */
export function buyPrice(
  ctx: PortContext,
  qty: number,
  qCumBefore: number,
  trustModifier = 0
): TradeResult {
  const spread = BALANCE.spread;
  const effectiveModifier = effectiveBuyModifier(trustModifier);

  const sRef = ctx.sRef;
  const qCumAfter = qCumBefore + qty;

  const slip = slippageBuy(qCumBefore, qCumAfter, sRef);
  const unitPrice = ctx.display * (1 + effectiveModifier) * (1 + spread) * slip;
  const total = Math.ceil(cumulativeBuyMg(ctx.display, effectiveModifier, sRef, qCumAfter))
    - Math.ceil(cumulativeBuyMg(ctx.display, effectiveModifier, sRef, qCumBefore));

  return {
    item: ctx.item,
    qty,
    unitPrice,
    total,
    isSell: false,
    slippageFactor: slip,
    newStock: Math.max(ctx.stock - qty, 0),
  };
}

/** Unrounded cumulative sell value in integer-mg price units. */
export function cumulativeSellMg(displayMg: number, sRef: number, q: number): number {
  return displayMg * (1 - BALANCE.spread) * slippageSell(0, q, sRef) * q;
}

/** Unrounded cumulative buy value in integer-mg price units. */
export function cumulativeBuyMg(
  displayMg: number,
  trustModifier: number,
  sRef: number,
  q: number
): number {
  const effectiveModifier = effectiveBuyModifier(trustModifier);
  return displayMg * (1 + effectiveModifier) * (1 + BALANCE.spread) * slippageBuy(0, q, sRef) * q;
}

/** Verify ordering invariance: selling Q in one chunk equals sum of chunks. */
export function orderingInvariance(
  ctx: PortContext,
  totalQty: number,
  chunks: number[]
): { whole: number; split: number; equal: boolean } {
  const whole = sellPrice(ctx, totalQty, 0).total;
  let qCum = 0;
  let splitTotal = 0;
  for (const c of chunks) {
    const r = sellPrice(ctx, c, qCum);
    splitTotal += r.total;
    qCum += c;
  }
  return { whole, split: splitTotal, equal: whole === splitTotal };
}

