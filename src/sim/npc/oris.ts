// src/sim/npc/oris.ts
// Oris NPC: Governor. Market maker + contract giver.
// Rule-based policy.

import type { ItemId, NPCId } from '../state';
import { BALANCE, getItem, getTrustBand } from '../balance';
import { priceTarget, smoothPrice } from '../market';
import { TrustResult, applyTrustChange } from '../trust';

export interface OrisObservation {
  tick: number;
  playerGold: number;
  playerInventory: Record<ItemId, number>;
  orisStock: Record<ItemId, number>;
  prices: Record<ItemId, { display: number; stock: number; sRef: number }>;
  trust: number;
  activeContracts: any[];
  day: number;
}

export interface OrisAction {
  type: 'offer_contract' | 'market_maker_buy' | 'market_maker_sell' | 'wait';
  item?: ItemId;
  quantity?: number;
  pricePerUnit?: number;
  deadlineTick?: number;
}

export function marketMakerCheck(
  item: ItemId,
  stock: number,
  sRef: number,
  display: number,
  orisGold: number
): { action: 'buy' | 'sell' | 'wait'; qty: number; price: number } | null {
  const { buy_trigger_ratio, sell_trigger_ratio } = BALANCE.market_maker;
  const ratio = stock / Math.max(sRef, 1);

  if (ratio > buy_trigger_ratio) {
    // Oris buys at P_min (price floor)
    const pBase = getItem(item).p_base;
    const m = 0.4; // m_min
    const buyPrice = pBase * m;
    const qty = Math.floor(orisGold / buyPrice);
    if (qty > 0) return { action: 'buy', qty, price: buyPrice };
  }

  if (ratio < sell_trigger_ratio) {
    // Oris sells at P_max (price ceiling)
    const pBase = getItem(item).p_base;
    const m = 2.0; // m_max
    const sellPrice = pBase * m;
    const needed = Math.ceil((sRef * 0.5 - stock) / 1);
    if (needed > 0) return { action: 'sell', qty: needed, price: sellPrice };
  }

  return null;
}

export function decideOrisAction(obs: OrisObservation): OrisAction {
  // Market maker for consumables
  for (const item of BALANCE.consumable_items) {
    const p = obs.prices[item];
    if (!p) continue;
    const mm = marketMakerCheck(item, p.stock, p.sRef, p.display, obs.orisGold);
    if (mm) {
      return {
        type: mm.action === 'buy' ? 'market_maker_buy' : 'market_maker_sell',
        item,
        quantity: mm.qty,
        pricePerUnit: mm.price,
      };
    }
  }

  // Offer contract if trust >= 0 and no active contract
  if (obs.trust >= 0 && obs.activeContracts.length === 0) {
    return {
      type: 'offer_contract',
      item: 'banh_mi',
      quantity: 50,
      pricePerUnit: 20,
      deadlineTick: obs.tick + 3600 * 7, // 1 week
    };
  }

  return { type: 'wait' };
}

export function applyOrisContractReward(
  trust: number,
  completed: boolean,
  dayChangeSoFar: number
): TrustResult {
  const delta = completed ? BALANCE.trust.contract_complete : -BALANCE.trust.break_contract;
  return applyTrustChange('oris', trust, delta, dayChangeSoFar);
}

