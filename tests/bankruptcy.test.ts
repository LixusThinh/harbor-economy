// GDD §8.2 bankruptcy, with the interim "out of gold" ruling in docs/GDD_ISSUES.md.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { nextBrokeTicks, isBankrupt } from '@/sim/bankruptcy.js';
import { BALANCE } from '@/sim/balance.js';
import { runSweep } from '../src/cli/run';
import { resetOrisPolicy, setOrisPolicy } from '@/sim/npc/oris.js';

afterEach(() => resetOrisPolicy());

const wage = BALANCE.wage_per_worker_per_tick;
const limit = BALANCE.lose_conditions.bankrupt_ticks;

describe('bankruptcy', () => {
  it('counts ticks on which not even one worker can be paid', () => {
    expect(nextBrokeTicks(0, 0)).toBe(1);
    expect(nextBrokeTicks(7, wage - 1)).toBe(8);
    expect(nextBrokeTicks(7, wage)).toBe(0);
  });

  it('needs bankrupt_ticks consecutive broke ticks', () => {
    expect(isBankrupt(limit - 1)).toBe(false);
    expect(isBankrupt(limit)).toBe(true);
  });

  it('sweep reports a lazy bot that ran out of gold as bankrupt', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      setOrisPolicy({ act: () => ({ type: 'wait' }) });
      runSweep(1, 5000, 'lazy');
      expect(log.mock.calls.flat().join('\n')).toContain('# Bankrupt: 1/1');
    } finally {
      log.mockRestore();
    }
  }, 60_000);
});
