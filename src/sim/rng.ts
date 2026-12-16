// src/sim/rng.ts
// Stateless mulberry32 helpers. The caller owns and serializes rngState.

export interface RNGState {
  rngState: number;
}

export function nextUInt32(state: RNGState): number {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

export function nextFloat(state: RNGState, min = 0, max = 1): number {
  return min + (nextUInt32(state) / 4294967296) * (max - min);
}

export function nextInt(state: RNGState, min: number, max: number): number {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
    throw new RangeError('nextInt: bounds must be integers with min <= max');
  }
  return min + Math.floor(nextFloat(state) * (max - min + 1));
}

export function hashSeed(seed: string | number): number {
  // Deterministic string -> number seed
  let h = 2166136261;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
