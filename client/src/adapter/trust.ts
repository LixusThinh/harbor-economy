// client/src/adapter/trust.ts
// Resolves NPC trust band label, tone, and early warning strictly from
// frames meta.trustBands (never hardcoding numeric band thresholds).

import { NA_LABEL, type TrustBandDef, type TrustTone } from './types';

export interface ResolvedTrustBand {
  label: string;
  tone: TrustTone;
  emoji: string;
  priceModifier: number | null;
  nearThresholdWarning: boolean;
}

const NA_TRUST_BAND: ResolvedTrustBand = {
  label: NA_LABEL,
  tone: 'na',
  emoji: '—',
  priceModifier: null,
  nearThresholdWarning: false,
};

function classifyBandVisual(
  band: TrustBandDef,
  sortedBands: readonly TrustBandDef[],
  index: number
): { tone: TrustTone; emoji: string } {
  // Classify purely relative to 0 and band ordering in meta.trustBands.
  if (band.max <= 0) {
    return index === 0
      ? { tone: 'danger', emoji: '😠' }
      : { tone: 'warn', emoji: '☹' };
  }
  if (band.min <= 0 && band.max > 0) {
    return { tone: 'neutral', emoji: '😐' };
  }
  if (index === sortedBands.length - 1) {
    return { tone: 'ally', emoji: '😄' };
  }
  return { tone: 'good', emoji: '🙂' };
}

export function resolveTrustBand(
  trust: number | null | undefined,
  bands: readonly TrustBandDef[]
): ResolvedTrustBand {
  if (trust === null || trust === undefined || !Number.isFinite(trust)) {
    return NA_TRUST_BAND;
  }
  if (!bands || bands.length === 0) {
    return NA_TRUST_BAND;
  }

  const sorted = [...bands].sort((a, b) => a.min - b.min);
  let matchedIndex = sorted.findIndex((b) => trust >= b.min && trust < b.max);

  // Handle exact upper bound of the top band (e.g., trust === 100 when max === 100).
  if (matchedIndex === -1) {
    const lastIdx = sorted.length - 1;
    if (trust === sorted[lastIdx].max) {
      matchedIndex = lastIdx;
    }
  }

  if (matchedIndex === -1) {
    return NA_TRUST_BAND;
  }

  const band = sorted[matchedIndex];
  const { tone, emoji } = classifyBandVisual(band, sorted, matchedIndex);
  // Early warning (GDD §12.3): within 5 points of dropping below the current band.
  const nearThresholdWarning = matchedIndex > 0 && trust - band.min <= 5;

  return {
    label: band.label || NA_LABEL,
    tone,
    emoji,
    priceModifier: band.priceModifier,
    nearThresholdWarning,
  };
}
