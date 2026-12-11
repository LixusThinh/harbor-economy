// tests/ledger.test.ts
// Ledger conservation: total gold end = total gold start + faucet - sink, per account.
import { describe, it, expect } from 'vitest';
import { Ledger } from '@/sim/ledger.js';

describe('ledger', () => {
  it('conserves gold per account', () => {
    const ledger = new Ledger();
    const start = { player: 5000, oris: 100000, sink: 0 };

    // Player earns faucet
    ledger.record(100, 'consumer_payment', 400, 'player');
    // Player pays build cost (sink)
    ledger.record(101, 'build_cost', -200, 'player');
    ledger.record(101, 'build_cost', 200, 'sink');
    // Oris pays contract reward (sink -> player)
    ledger.record(102, 'contract_reward', 500, 'player');
    ledger.record(102, 'contract_reward', -500, 'oris');

    const end = {
      player: start.player + 400 - 200 + 500,
      oris: start.oris - 500,
      sink: start.sink + 200,
    };

    const result = ledger.verifyConservation(start, end);
    expect(result.ok).toBe(true);
    expect(result.detail).toContain('conserved');
  });

  it('detects non-conservation', () => {
    const ledger = new Ledger();
    ledger.record(1, 'test', 100, 'player');

    const start = { player: 5000, oris: 100000, sink: 0 };
    const end = { player: 6000, oris: 100000, sink: 0 }; // player got 1000 but ledger says 100

    const result = ledger.verifyConservation(start, end);
    expect(result.ok).toBe(false);
  });
});
