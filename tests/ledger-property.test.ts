// tests/ledger-property.test.ts
// Property-based tests (fast-check): random sequences of valid ledger
// operations must conserve gold and items exactly, with no negative balance.
import { describe, it } from 'vitest';
import fc from 'fast-check';
import { Ledger } from '@/sim/ledger.js';
import { newExtendedState } from '@/sim/state.js';
import type { GoldAccountId, ItemId } from '@/sim/state.js';
import { checkInvariants, snapshotBalances } from '@/sim/invariants.js';

function conserved(state: ReturnType<typeof newExtendedState>): boolean {
  const end = snapshotBalances(state);
  const start = state.invariantCheckpoint;
  return checkInvariants({
    seed: state.seed,
    tick: state.tick,
    start,
    end,
    itemEntries: state.ledger.items,
    goldEntries: state.ledger.gold,
    cityLevel: state.city.level,
    populationChanges: state.city.populationChanges,
    shipCapacity: state.player.ship.capacity,
    buildings: state.player.buildings.map((b) => ({ id: b.id, workerCount: b.workerCount })),
    playerWorkerCount: state.player.workerCount,
  }).length === 0;
}

describe('ledger property tests', () => {
  it('random gold operations conserve total gold and never go negative', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.constantFrom('faucet', 'sink', 'transfer'),
            fc.constantFrom<GoldAccountId>('player', 'oris_treasury'),
            fc.integer({ min: 1, max: 10000 })
          ),
          { maxLength: 300 }
        ),
        (ops) => {
          const state = newExtendedState(1);
          const ledger = new Ledger(state);
          let i = 0;
          for (const [op, account, amount] of ops) {
            // Unique reason per operation: a real sim emits one faucet/sink per
            // (tick, reason, item) flow, so reuse of the same reason would be a
            // duplicate transaction.
            const reason = `test${i++}`;
            if (op === 'faucet') {
              ledger.faucet(1, account, amount, reason);
            } else if (op === 'sink') {
              const have = account === 'player' ? state.player.gold : state.city.gold;
              if (have >= amount) ledger.sink(1, account, amount, reason);
            } else {
              const other: GoldAccountId =
                account === 'player' ? 'oris_treasury' : 'player';
              const have = account === 'player' ? state.player.gold : state.city.gold;
              if (have >= amount) ledger.internalTransfer(1, account, other, amount, reason);
            }
            if (state.player.gold < 0 || state.city.gold < 0) return false;
          }
          return conserved(state);
        }
      ),
      { numRuns: 1000 }
    );
  });

  it('random item operations conserve total items and never go negative', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.constantFrom('produce', 'consume', 'transfer'),
            fc.constantFrom<ItemId>('lua_mi', 'bot_mi', 'banh_mi', 'go', 'ca'),
            fc.integer({ min: 1, max: 100 })
          ),
          { maxLength: 300 }
        ),
        (ops) => {
          const state = newExtendedState(1);
          const ledger = new Ledger(state);
          for (const [op, item, qty] of ops) {
            if (op === 'produce') {
              ledger.produce(1, 'player', item, qty, 'production');
            } else if (op === 'consume') {
              const have = state.player.inventory[item] || 0;
              if (have >= qty) ledger.consume(1, 'player', item, qty, 'consumption');
            } else {
              const have = state.player.inventory[item] || 0;
              if (have >= qty) {
                try {
                  ledger.transferItem(1, item, 'player', 'ship', qty);
                } catch {
                  // ship capacity exceeded: operation refused (no transfer)
                }
              }
            }
            for (const key of Object.keys(state.player.inventory) as ItemId[]) {
              if ((state.player.inventory[key] || 0) < 0) return false;
            }
            for (const key of Object.keys(state.player.ship.cargo) as ItemId[]) {
              if ((state.player.ship.cargo[key] || 0) < 0) return false;
            }
          }
          return conserved(state);
        }
      ),
      { numRuns: 1000 }
    );
  });
});
