// tests/balance.test.ts
// balance.json structural loader/validator: required fields, types, id cross-references.
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BALANCE, loadBalance } from '@/sim/balance.js';
import { validateBalance } from '@/sim/balance-schema.js';

interface MutableBalance {
  ship?: Record<string, unknown>;
  items: Array<Record<string, unknown>>;
  buildings: Array<Record<string, unknown>>;
}

function cloneBalance(): MutableBalance {
  return JSON.parse(JSON.stringify(BALANCE)) as MutableBalance;
}

describe('balance loader', () => {
  it('loads the default data/balance.json with items and buildings', () => {
    const balance = loadBalance();
    expect(balance.items.length).toBeGreaterThan(0);
    expect(balance.buildings.length).toBeGreaterThan(0);
  });

  it('accepts the shipped data/balance.json without errors', () => {
    expect(validateBalance(JSON.parse(JSON.stringify(BALANCE)))).toEqual([]);
  });

  it('reports a missing required field with its path', () => {
    const data = cloneBalance();
    delete data.ship;
    const errors = validateBalance(data);
    expect(errors).toContain('balance: missing required field "ship"');
  });

  it('reports a field type error with its path', () => {
    const data = cloneBalance();
    data.items[0].p_base = '4';
    const errors = validateBalance(data);
    expect(errors).toContain('balance.items[0].p_base: expected number, got string');
  });

  it('tolerates extra fields at any level', () => {
    const data = cloneBalance() as MutableBalance & Record<string, unknown>;
    data.future_mechanic = { enabled: true };
    data.items[0].future_attr = 'anything';
    data.buildings[0].future_inputs = [];
    expect(validateBalance(data)).toEqual([]);
  });

  it('reports an unknown output item id', () => {
    const data = cloneBalance();
    data.buildings[0].output = 'khong_ton_tai';
    const errors = validateBalance(data);
    expect(errors).toContain(
      'balance.buildings[0].output: unknown item id "khong_ton_tai"'
    );
  });

  it('throws with the field path when loading an invalid file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harbor-balance-'));
    const file = path.join(dir, 'balance.invalid.json');
    const data = cloneBalance();
    data.items[0].p_base = 'not-a-number';
    fs.writeFileSync(file, JSON.stringify(data), 'utf8');

    try {
      expect(() => loadBalance(file)).toThrow(/balance\.items\[0\]\.p_base/);
      expect(() => loadBalance(file)).toThrow(/balance\.json is invalid:/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
