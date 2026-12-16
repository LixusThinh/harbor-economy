// tests/price-table.test.ts
// Price table: m(ratio_max) = m_min, monotonic decreasing.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import * as market from '@/sim/market.js';
import { runSweep } from '../src/cli/run';
import { BALANCE } from '@/sim/balance.js';
import { snapshotBalances } from '@/sim/invariants.js';
import { newExtendedState } from '@/sim/state.js';
import { DEFAULT_STEPS, step, type StepFn } from '@/sim/step.js';
import { resetOrisPolicy, setOrisPolicy } from '@/sim/npc/oris.js';

const { mFromRatio } = market;
beforeEach(() => setOrisPolicy({ act: () => ({ type: 'wait' }) }));
afterEach(() => resetOrisPolicy());

describe('price table', () => {
  it('m(ratio_max) == m_min', () => {
    const m = mFromRatio(BALANCE.ratio_max);
    expect(m).toBeCloseTo(BALANCE.m_min, 6);
  });

  it('m(1.0) == 1.0', () => {
    expect(mFromRatio(1.0)).toBeCloseTo(1.0, 6);
  });

  it('m is monotonically decreasing', () => {
    const ratios = [0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0];
    const ms = ratios.map((r) => mFromRatio(r));
    for (let i = 1; i < ms.length; i++) {
      expect(ms[i]).toBeLessThanOrEqual(ms[i - 1]);
    }
  });

  it('m is clamped within [m_min, m_max]', () => {
    expect(mFromRatio(0)).toBeLessThanOrEqual(BALANCE.m_max);
    expect(mFromRatio(100)).toBeGreaterThanOrEqual(BALANCE.m_min);
  });
});

describe('market prices during step', () => {
  it('makes the sweep fail and prints the affected seed, tick, and item when pricing is corrupt', () => {
    const prices = vi.spyOn(market, 'smoothPrice').mockReturnValueOnce(Infinity);
    const output = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(runSweep(1, 1, 'lazy')).toBe(1);
      expect(output).toHaveBeenCalledWith(expect.stringContaining(
        'seed=1 tick=1 entity=home:lua_mi invariant=invalid_price'
      ));
    } finally {
      output.mockRestore();
      prices.mockRestore();
    }
  });

  it('uses the positive demand baseline for raw goods, independent of household eligibility', () => {
    const initial = newExtendedState(42);
    initial.player.inventory.lua_mi = 360;
    initial.invariantCheckpoint = snapshotBalances(initial);
    const state = step(initial, []).state;
    expect(state.prices.lua_mi.sRef).toBe(360);
    expect(state.prices.lua_mi.display).toBe(BALANCE.items.find((item) => item.id === 'lua_mi')!.p_base);
    expect(state.player.inventory.lua_mi).toBe(360);
  });

  it.each([-1, NaN, Infinity, -Infinity])('reports invalid display %s with seed, tick, and item', (display) => {
    const inject: StepFn = ({ state }) => { state.prices.banh_mi.display = display; };
    const state = step(newExtendedState(42), [], [
      ...DEFAULT_STEPS.slice(0, -1), inject, DEFAULT_STEPS[7],
    ]).state;
    expect(state.invariantViolations).toContainEqual(expect.objectContaining({
      seed: 42, tick: 1, entity: 'home:banh_mi', invariant: 'invalid_price',
    }));
  });

  it.each([-1, NaN, Infinity, -Infinity])('reports corrupt incoming price %s during a default tick', (display) => {
    const initial = step(newExtendedState(42), []).state;
    initial.prices.banh_mi.display = display;
    const state = step(initial, []).state;
    expect(state.invariantViolations).toContainEqual(expect.objectContaining({
      seed: 42, tick: 2, entity: 'home:banh_mi', invariant: 'invalid_price',
    }));
  });

  it('uses scarcity and abundance targets with display smoothing during normal ticks', () => {
    const initial = newExtendedState(42);
    initial.player.inventory.bot_mi = 4000;
    initial.invariantCheckpoint = snapshotBalances(initial);
    const first = step(initial, []).state;
    const second = step(first, []).state;
    const flourBase = BALANCE.items.find((item) => item.id === 'bot_mi')!.p_base;
    const breadBase = BALANCE.items.find((item) => item.id === 'banh_mi')!.p_base;
    expect(first.prices.bot_mi.display).toBeCloseTo(flourBase * 0.94);
    expect(second.prices.bot_mi.display).toBeCloseTo(flourBase * 0.886);
    expect(first.prices.banh_mi.display).toBeCloseTo(breadBase * 1.1);
    expect(second.prices.banh_mi.display).toBeCloseTo(breadBase * 1.19);
    expect(second.invariantViolations).toEqual([]);
  });
});
