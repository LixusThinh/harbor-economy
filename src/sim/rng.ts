// src/sim/rng.ts
// Deterministic RNG: mulberry32 (32-bit, fast, good statistical quality).
// Never use the unseeded platform random API in src/sim.

export class RNG {
  private state: number;

  constructor(seed: number) {
    // Normalize seed to 32-bit unsigned
    this.state = ((seed >>> 0) | 0) || 0x9e3779b9;
  }

  nextUInt32(): number {
    // Mulberry32
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  nextFloat(min = 0, max = 1): number {
    return min + this.nextUInt32() * (max - min);
  }

  nextInt(min: number, max: number): number {
    return min + Math.floor(this.nextUInt32() / 4294967296 * (max - min + 1));
  }

  clone(): RNG {
    const cloned = new RNG(0);
    cloned.state = this.state;
    return cloned;
  }

  getState(): number {
    return this.state;
  }

  setState(state: number): void {
    this.state = state;
  }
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
