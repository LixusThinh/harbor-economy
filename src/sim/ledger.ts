// src/sim/ledger.ts
// Ledger: EVERY gold change goes through ledger(reason, amount, account).
// Conservation check: total gold end = total gold start + faucet - sink, per account.

export interface LedgerEntry {
  tick: number;
  reason: string;
  amount: number; // positive = credit, negative = debit
  account: 'player' | 'oris' | 'sink';
  item?: string;
  qty?: number;
}

export class Ledger {
  private entries: LedgerEntry[] = [];
  private totals: Record<'player' | 'oris' | 'sink', number> = {
    player: 0,
    oris: 0,
    sink: 0,
  };

  record(tick: number, reason: string, amount: number, account: 'player' | 'oris' | 'sink'): void {
    this.entries.push({ tick, reason, amount, account });
    this.totals[account] += amount;
  }

  getEntries(): LedgerEntry[] {
    return [...this.entries];
  }

  getTotals(): Record<'player' | 'oris' | 'sink', number> {
    return { ...this.totals };
  }

  clear(): void {
    this.entries = [];
    this.totals = { player: 0, oris: 0, sink: 0 };
  }

  /** Verify conservation: startGold + sum(all ledger) per account should equal endGold per account. */
  verifyConservation(
    start: Record<'player' | 'oris' | 'sink', number>,
    end: Record<'player' | 'oris' | 'sink', number>
  ): { ok: boolean; detail: string } {
    for (const acc of ['player', 'oris', 'sink'] as const) {
      const expected = start[acc] + this.totals[acc];
      if (Math.abs(expected - end[acc]) > 0.001) {
        return {
          ok: false,
          detail: `${acc}: expected ${expected} (start=${start[acc]} + ledger=${this.totals[acc]}), got ${end[acc]}`,
        };
      }
    }
    return { ok: true, detail: 'all accounts conserved' };
  }
}
