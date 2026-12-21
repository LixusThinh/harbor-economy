// client/src/adapter/money.ts
// Display-only conversion from integer milli-gold (mg) to gold.
// Scale comes from frames meta (matching the sim's GOLD_SCALE = 1000).

import { NA_LABEL } from './types';

export const DEFAULT_GOLD_SCALE = 1000;

export function mgToGold(
  mg: number | null | undefined,
  goldScale: number = DEFAULT_GOLD_SCALE
): number | null {
  if (mg === null || mg === undefined || !Number.isFinite(mg)) return null;
  if (!Number.isFinite(goldScale) || goldScale <= 0) return null;
  return mg / goldScale;
}

/**
 * Formats integer milli-gold (mg) as display gold string.
 * Returns "n/a" for missing or non-finite values.
 */
export function formatGoldFromMg(
  mg: number | null | undefined,
  goldScale: number = DEFAULT_GOLD_SCALE,
  decimals: number = 3
): string {
  const gold = mgToGold(mg, goldScale);
  if (gold === null) return NA_LABEL;
  const fixed = gold.toFixed(decimals);
  const [intPart, fracPart] = fixed.split('.');
  const withSep = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fracPart !== undefined ? `${withSep}.${fracPart}` : withSep;
}

/**
 * Formats a unit price in mg as display gold (2 decimals by default).
 */
export function formatPriceFromMg(
  mg: number | null | undefined,
  goldScale: number = DEFAULT_GOLD_SCALE
): string {
  return formatGoldFromMg(mg, goldScale, 2);
}

export function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NA_LABEL;
  return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatDecimal(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NA_LABEL;
  return value.toFixed(decimals);
}
