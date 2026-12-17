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

