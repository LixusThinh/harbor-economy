// The sweep must exercise and report city growth, not just hold level 1.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { runSweep } from '../src/cli/run';
import { resetOrisPolicy, setOrisPolicy } from '@/sim/npc/oris.js';

afterEach(() => resetOrisPolicy());

describe('sweep growth', () => {
  it('builder grows the city to level 3 and the sweep reports it', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      setOrisPolicy({ act: () => ({ type: 'wait' }) });
      expect(runSweep(1, 7600, 'builder')).toBe(0);
      const out = log.mock.calls.flat().join('\n');
      expect(out).toContain('# Grew: 1/1');
      expect(out).toContain('# Highest level reached: L1=0 L2=0 L3=1 L4=0 L5=0');
      expect(out).toContain('# Median final pop: 1250');
      expect(out).toContain('# Bankrupt: 0/1');
    } finally {
      log.mockRestore();
    }
  }, 120_000);
});
