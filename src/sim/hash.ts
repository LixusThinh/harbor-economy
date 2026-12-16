// src/sim/hash.ts
// Full-state hash: canonical serialization (object keys sorted recursively)
// followed by FNV-1a 32-bit. Pure and deterministic.
//
// State is JSON-serializable by contract (see src/sim/state.ts). Because every
// object key is sorted, two states with identical values hash identically no
// matter in which order their keys were inserted.

import type { ExtendedState } from './state';

const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

/**
 * Canonical JSON-like serialization with sorted object keys.
 * Object entries whose value is `undefined` are skipped (same as JSON.stringify).
 */
export function canonicalize(value: unknown): string {
  if (value === null || value === undefined) return 'null';

  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) {
        throw new TypeError(`stateHash: non-finite number "${String(value)}" is not serializable`);
      }
      return String(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'object': {
      if (Array.isArray(value)) {
        return '[' + value.map((entry) => canonicalize(entry)).join(',') + ']';
      }
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      const parts: string[] = [];
      for (const key of keys) {
        const entry = obj[key];
        if (entry === undefined) continue;
        parts.push(JSON.stringify(key) + ':' + canonicalize(entry));
      }
      return '{' + parts.join(',') + '}';
    }
    default:
      throw new TypeError(`stateHash: unsupported value type "${typeof value}"`);
  }
}

/** FNV-1a 32-bit over the UTF-16 code units of `input`. */
export function fnv1a32(input: string): number {
  let h = FNV_OFFSET_BASIS;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

/** Stable, fixed-width (8 hex chars) hash of the FULL state. */
export function stateHash(state: ExtendedState): string {
  return fnv1a32(canonicalize(state)).toString(16).padStart(8, '0');
}
