// src/sim/trust.ts
// Trust logic: cap per event (20), cap per day (40), forget x0.95/day if no interaction,
// continuous bands [min, max) read from balance.json.

import type { NPCId } from './balance';
import { BALANCE, getTrustBand } from './balance';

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
  const capPerEvent = BALANCE.trust.cap_per_event;
  const capPerDay = BALANCE.trust.cap_per_day_per_npc;

  // Cap per event
  let cappedDelta = delta;
  if (cappedDelta > capPerEvent) cappedDelta = capPerEvent;
  if (cappedDelta < -capPerEvent) cappedDelta = -capPerEvent;

  // Cap per day
  let remainingDayCap = capPerDay - Math.abs(dayChangeSoFar);
  if (remainingDayCap < 0) remainingDayCap = 0;
  if (cappedDelta > 0) {
    if (cappedDelta > remainingDayCap) cappedDelta = remainingDayCap;
  } else if (cappedDelta < 0) {
    if (cappedDelta < -remainingDayCap) cappedDelta = -remainingDayCap;
  }

  const newTrust = Math.max(BALANCE.trust.min, Math.min(BALANCE.trust.max, oldTrust + cappedDelta));
  const actualDelta = newTrust - oldTrust;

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

