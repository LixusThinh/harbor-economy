// tests/ledger.test.ts
// Double-entry ledger: gold is integer mg; every mutation is one entry with a
// deterministic txId. Conservation is exact (no epsilon). Covers every gold kind
// (faucet/sink/internal_transfer) and every item reason
// (production/consumption/transformation/transfer/loss).
import { describe, it, expect } from 'vitest';
import { Ledger } from '@/sim/ledger.js';
import { newExtendedState } from '@/sim/state.js';
import { checkInvariants, snapshotBalances } from '@/sim/invariants.js';

function fresh() {
  const state = newExtendedState(1);
  const ledger = new Ledger(state);
  return { state, ledger };
}

function conserved(state: ReturnType<typeof fresh>['state']): boolean {
  const end = snapshotBalances(state);
  const start = state.invariantCheckpoint;
  const violations = checkInvariants({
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
  });
  return violations.length === 0;
}

describe('ledger (double-entry)', () => {
  it('faucet credits player and records world->player', () => {
    const { state, ledger } = fresh();
    const start = state.player.gold;
    ledger.faucet(1, 'player', 400, 'consumer_payment');
    expect(state.player.gold).toBe(start + 400);
    expect(state.player.faucetTotal).toBe(400);
    expect(state.ledger.gold).toHaveLength(1);
    expect(state.ledger.gold[0]).toMatchObject({
      from: 'world',
      to: 'player',
      amount: 400,
      kind: 'faucet',
      reason: 'consumer_payment',
    });
  });

  it('sink debits player and records player->void', () => {
    const { state, ledger } = fresh();
    const start = state.player.gold;
    ledger.sink(1, 'player', 200, 'build_cost');
    expect(state.player.gold).toBe(start - 200);
    expect(state.player.sinkTotal).toBe(200);
    expect(state.ledger.gold[0]).toMatchObject({
      from: 'player',
      to: 'void',
      amount: 200,
      kind: 'sink',
      reason: 'build_cost',
    });
  });

  it('sink refuses to make gold negative', () => {
    const { state, ledger } = fresh();
    state.player.gold = 100;
    expect(() => ledger.sink(1, 'player', 101, 'x')).toThrow(/insufficient gold/);
    expect(state.player.gold).toBe(100);
  });

  it('internalTransfer moves gold between real accounts, net zero', () => {
    const { state, ledger } = fresh();
    const p0 = state.player.gold;
    const c0 = state.city.gold;
    ledger.internalTransfer(1, 'oris_treasury', 'player', 500, 'contract_reward');
    expect(state.player.gold).toBe(p0 + 500);
    expect(state.city.gold).toBe(c0 - 500);
    expect(state.ledger.gold[0]).toMatchObject({
      from: 'oris_treasury',
      to: 'player',
      amount: 500,
      kind: 'internal_transfer',
    });
  });

  it('produce creates an item via world->account (production)', () => {
    const { state, ledger } = fresh();
    ledger.produce(1, 'player', 'lua_mi', 3, 'production');
    expect(state.player.inventory['lua_mi']).toBe(3);
    expect(state.ledger.items[0]).toMatchObject({
      from: 'world',
      to: 'player',
      qty: 3,
      reason: 'production',
    });
  });

  it('consume destroys an item via account->void and never goes negative', () => {
    const { state, ledger } = fresh();
    ledger.produce(1, 'player', 'banh_mi', 5, 'production');
    ledger.consume(1, 'player', 'banh_mi', 2, 'consumption');
    expect(state.player.inventory['banh_mi']).toBe(3);
    expect(() => ledger.consume(1, 'player', 'banh_mi', 99, 'consumption')).toThrow(
      /insufficient/
    );
  });

  it('transform records input consumption and output production as transformation', () => {
    const { state, ledger } = fresh();
    ledger.produce(1, 'player', 'bot_mi', 1, 'production');
    ledger.transform(1, 'player', 'bot_mi', 1, 'banh_mi', 2);
    expect(state.player.inventory['bot_mi']).toBe(0);
    expect(state.player.inventory['banh_mi']).toBe(2);
    expect(state.ledger.items).toEqual([
      expect.objectContaining({ reason: 'production', item: 'bot_mi', qty: 1 }),
      expect.objectContaining({ reason: 'transformation', item: 'bot_mi', from: 'player', to: 'void' }),
      expect.objectContaining({ reason: 'transformation', item: 'banh_mi', from: 'world', to: 'player' }),
    ]);
  });

  it('transferItem moves items between player and ship, balanced', () => {
    const { state, ledger } = fresh();
    ledger.produce(1, 'player', 'banh_mi', 10, 'production');
    ledger.transferItem(1, 'banh_mi', 'player', 'ship', 4);
    expect(state.player.inventory['banh_mi']).toBe(6);
    expect(state.player.ship.cargo['banh_mi']).toBe(4);
    expect(state.ledger.items[1]).toMatchObject({
      from: 'player',
      to: 'ship',
      qty: 4,
      reason: 'transfer',
    });
  });

  it('loss destroys an item with reason loss', () => {
    const { state, ledger } = fresh();
    ledger.produce(1, 'player', 'ca', 10, 'production');
    ledger.loss(1, 'player', 'ca', 3);
    expect(state.player.inventory['ca']).toBe(7);
    expect(state.ledger.items[1]).toMatchObject({ reason: 'loss', qty: 3, to: 'void' });
  });

  it('gold amount must be a positive safe integer', () => {
    const { ledger } = fresh();
    expect(() => ledger.faucet(1, 'player', 1.5, 'x')).toThrow(/safe integer/);
    expect(() => ledger.faucet(1, 'player', -5, 'x')).toThrow(/safe integer/);
  });

  it('gold ledger entries get unique monotonically increasing txIds', () => {
    const { state, ledger } = fresh();
    ledger.faucet(1, 'player', 100, 'a');
    ledger.faucet(1, 'player', 200, 'b');
    ledger.sink(1, 'player', 50, 'c');
    const ids = state.ledger.gold.map((e) => e.txId);
    expect(ids).toEqual([0, 1, 2]);
    expect(new Set(ids).size).toBe(3);
  });

  it('conserves gold and items exactly (checkInvariants)', () => {
    const { state, ledger } = fresh();
    ledger.faucet(1, 'player', 400, 'consumer_payment');
    ledger.sink(1, 'player', 150, 'wage');
    ledger.internalTransfer(1, 'oris_treasury', 'player', 500, 'reward');
    ledger.produce(1, 'player', 'lua_mi', 10, 'production');
    ledger.transform(1, 'player', 'lua_mi', 1, 'bot_mi', 1);
    expect(conserved(state)).toBe(true);
  });
});
