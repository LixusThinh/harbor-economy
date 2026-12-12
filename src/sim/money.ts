// src/sim/money.ts
// Single source of truth for the money unit: integer milli-gold (mg).
// 1 gold = 1000 mg. State stores ONLY integer mg (Number.isSafeInteger).
// Display/CSV conversion happens here via toGold, nowhere else in the sim.

export const GOLD_SCALE = 1000;

/**
 * Convert a gold-denominated number (as written in data/balance.json) to
 * integer milli-gold. Throws if the value is not an exact whole number of mg
 * (tolerance 1e-9) so a hand-written fractional gold price can never silently
 * lose or mint money.
 */
export function toMg(gold: number): number {
  const scaled = gold * GOLD_SCALE;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) >= 1e-9) {
    throw new Error(
      `toMg: ${gold} gold is not representable as integer milli-gold (${scaled} mg)`
    );
  }
  return rounded;
}

/** Display/CSV only: format integer mg as a gold string with 3 decimals. */
export function toGold(mg: number): string {
  return (mg / GOLD_SCALE).toFixed(3);
}
