import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSession, EngineSessionError, SESSION_COMMODITY } from '../src/engine';
import { ensureNoNewInvariants } from '../src/engine/session';
import { newExtendedState } from '../../src/sim/state';

describe('engine session contract', () => {
  it('creates a prepared deterministic initial session', () => {
    const first = createSession(42);
    const second = createSession(42);

    expect(first.commodity).toBe(SESSION_COMMODITY);
    expect(first.snapshot()).toEqual(second.snapshot());
    expect(first.snapshot().ship).toMatchObject({
      atHome: true,
      atOris: false,
      capacity: 50,
      ticksToArrival: 0,
    });
    expect(first.snapshot().inventory?.banh_mi).toBeGreaterThanOrEqual(50);
    expect(first.snapshot().events).toEqual([]);
  });

  it('rejects invalid seed and tick counts with stable error codes', () => {
    for (const seed of [
      NaN,
      Infinity,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
      null as unknown as number,
      undefined as unknown as number,
      true as unknown as number,
      '1' as unknown as number,
    ]) {
      expect(() => createSession(seed)).toThrowError(EngineSessionError);
      try {
        createSession(seed);
      } catch (error) {
        expect((error as EngineSessionError).code).toBe('INVALID_SEED');
      }
    }

    const session = createSession(42);
    for (const ticks of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => session.advance(ticks)).toThrowError(EngineSessionError);
      try {
        session.advance(ticks);
      } catch (error) {
        expect((error as EngineSessionError).code).toBe('INVALID_TICKS');
      }
    }
  });

  it('keeps engine source free of Node-only imports', () => {
    const engineDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../src/engine');
    const files = readdirSync(engineDirectory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
      .map((entry) => join(engineDirectory, entry.name));
    const nodeOnlyImport = /(?:from\s*|import\s*\()\s*['"](?:node:)?(?:fs|path)(?:\/[^'"]*)?['"]/;
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(nodeOnlyImport);
    }
  });

  it('reports every new invariant violation from a step', () => {
    const before = newExtendedState(42);
    const after = {
      ...before,
      invariantViolations: [
        {
          seed: 42,
          tick: 1,
          entity: 'player',
          invariant: 'gold_conservation',
          message: 'gold mismatch',
        },
        {
          seed: 42,
          tick: 1,
          entity: 'banh_mi',
          invariant: 'item_conservation',
          message: 'item mismatch',
        },
      ],
    };

    let caught: unknown;
    try {
      ensureNoNewInvariants(before, after);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(EngineSessionError);
    expect((caught as Error).message).toContain(
      'seed=42 tick=1 entity=player invariant=gold_conservation: gold mismatch'
    );
    expect((caught as Error).message).toContain(
      'seed=42 tick=1 entity=banh_mi invariant=item_conservation: item mismatch'
    );
  });
});
