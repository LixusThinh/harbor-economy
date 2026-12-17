// src/sim/trust.ts
// Trust logic: cap per event (20), cap per day (40), forget x0.95/day if no interaction,
// continuous bands [min, max) read from balance.json.

import type { NPCId } from './balance';
import { BALANCE, getTrustBand } from './balance';
import type { TradeTrustVolume } from './state';

export interface TradeTrustTarget {
  desiredCenti: number;
  carry: number;
}

/** Sum each item's whole-day net trade value, rounding down per item. */
export function getNetTradeValueMg(
  items: Iterable<TradeTrustVolume>
): number {
  let total = 0n;
  for (const { boughtQty, boughtMg, soldQty, soldMg } of items) {
    if (boughtQty > soldQty && boughtQty > 0) {
      total += BigInt(boughtMg) * BigInt(boughtQty - soldQty) / BigInt(boughtQty);
    } else if (soldQty > boughtQty && soldQty > 0) {
      total += BigInt(soldMg) * BigInt(soldQty - boughtQty) / BigInt(soldQty);
    }
  }
  return Number(total);
}

/** Convert the day's net value plus prior carry into integer centi-trust. */
export function getTradeTrustTarget(
  valueMg: number,
  carry: number,
  gainUnits: number,
  denominator: number
): TradeTrustTarget {
  const total = BigInt(carry) + BigInt(valueMg) * BigInt(gainUnits);
  const divisor = BigInt(denominator);
  return {
    desiredCenti: Number(total / divisor),
    carry: Number(total % divisor),
  };
}

export interface TrustResult {
  npcId: NPCId;
  oldTrust: number;
  newTrust: number;
  delta: number;
  bandChanged: boolean;
  oldBand?: string;
  newBand?: string;
}

export function applyTrustChange(
  npcId: NPCId,
  oldTrust: number,
  delta: number,
  dayChangeSoFar: number
): TrustResult {
  const centi = (value: number): number => Math.round(value * 100);
  const capPerEvent = centi(BALANCE.trust.cap_per_event);
  const capPerDay = centi(BALANCE.trust.cap_per_day_per_npc);
  const oldCenti = centi(oldTrust);
  let cappedDelta = Math.max(-capPerEvent, Math.min(capPerEvent, centi(delta)));

  const remainingDayCap = Math.max(0, capPerDay - Math.abs(centi(dayChangeSoFar)));
  if (cappedDelta > 0) cappedDelta = Math.min(cappedDelta, remainingDayCap);
  else if (cappedDelta < 0) cappedDelta = Math.max(cappedDelta, -remainingDayCap);

  const minTrust = centi(BALANCE.trust.min);
  const maxTrust = centi(BALANCE.trust.max);
  const newCenti = Math.max(minTrust, Math.min(maxTrust, oldCenti + cappedDelta));
  const newTrust = newCenti / 100;
  const actualCenti = newCenti - oldCenti;
  const actualDelta = actualCenti / 100;

  const oldBand = getTrustBand(oldTrust);
  const newBand = getTrustBand(newTrust);
  const bandChanged = oldBand?.label !== newBand?.label;

  return {
    npcId,
    oldTrust,
    newTrust,
    delta: actualDelta,
    bandChanged,
    oldBand: oldBand?.label,
    newBand: newBand?.label,
  };
}

export function applyDailyForget(trust: number): number {
  const factor = BALANCE.trust.decay_factor_per_day;
  return Math.round(trust * factor * 100) / 100;
}

export function getBandLabel(trust: number): string | undefined {
  const band = getTrustBand(trust);
  return band?.label;
}

