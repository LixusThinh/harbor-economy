// src/sim/trade.ts
// Trade execution at Oris via ship.
// Player cannot sell to home port. Buy/sell only at Oris using slippage model.

import type { ItemId } from './balance';
import { BALANCE, getItem } from './balance';
import { priceTarget, slippageBuy, slippageSell } from './market';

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

/** Compute sell unit price at a port. Player can only sell at Oris. */
export function sellPrice(ctx: PortContext, qty: number, qCumBefore: number): TradeResult {
  const item = getItem(ctx.item);
  const pBase = item.p_base;
  const spread = BALANCE.spread;

  const sRef = ctx.sRef;
  const qCumAfter = qCumBefore + qty;

  const slip = slippageSell(qCumBefore, qCumAfter, sRef);
  const unitPrice = ctx.display * (1 - spread) * slip;
  const total = qty * unitPrice;

  // Dump check: Q_cum / S_ref > 1
  const isDump = qCumAfter / sRef > 1;

  return {
    item: ctx.item,
    qty,
    unitPrice,
    total,
    isSell: true,
    slippageFactor: slip,
    newStock: Math.max(ctx.stock - qty, 0),
  };
}

/** Compute buy unit price at a port. */
export function buyPrice(ctx: PortContext, qty: number, qCumBefore: number): TradeResult {
  const item = getItem(ctx.item);
  const spread = BALANCE.spread;

  const sRef = ctx.sRef;
  const qCumAfter = qCumBefore + qty;

  const slip = slippageBuy(qCumBefore, qCumAfter, sRef);
  const unitPrice = ctx.display * (1 + spread) * slip;
  const total = qty * unitPrice;

  return {
    item: ctx.item,
    qty,
    unitPrice,
    total,
    isSell: false,
    slippageFactor: slip,
    newStock: ctx.stock + qty,
  };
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
  return { whole, split: splitTotal, equal: Math.abs(whole - splitTotal) < 1e-6 };
}

