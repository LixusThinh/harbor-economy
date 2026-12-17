import { describe, expect, it } from 'vitest';
import { BALANCE, getCityLevel, getItem, getTrustBand, type ItemId } from '@/sim/balance.js';
import { snapshotBalances } from '@/sim/invariants.js';
import { getDemand } from '@/sim/population.js';
import {
  enqueue,
  newExtendedState,
  type Action,
  type ExtendedState,
  type GoldLedgerEntry,
  type ItemLedgerEntry,
} from '@/sim/state.js';
import { stateHash } from '@/sim/hash.js';
import { buyPrice } from '@/sim/trade.js';
import { DEFAULT_STEPS, step, type StepFn } from '@/sim/step.js';

function getOris(state: ExtendedState) {
  const npc = state.npcs.find((candidate) => candidate.id === 'oris');
  if (!npc) throw new Error('Oris NPC missing from state');
  return npc;
}

function captureStep(state: ExtendedState, actions: Action[]) {
  let items: ItemLedgerEntry[] = [];
  let gold: GoldLedgerEntry[] = [];
  const capture: StepFn = (ctx) => {
    items = ctx.ledger.getItems();
    gold = ctx.ledger.getGold();
  };
  const steps = [...DEFAULT_STEPS.slice(0, 7), capture, DEFAULT_STEPS[7]];
  const result = step(state, actions, steps);
  return { ...result, items, gold };
}

function atOris() {
  const state = newExtendedState(805);
  state.player.ship.atHome = false;
  state.player.ship.atOris = true;
  state.player.ship.ticksToArrival = 0;
  state.player.gold = 10_000_000;
  state.city.gold = 10_000_000;
  return state;
}

function setRummageForHighValueSale(state: ExtendedState): void {
  state.player.ship.cargo.rum = state.player.ship.capacity;
  state.orisPrices.rum = {
    item: 'rum',
    stock: getOris(state).inventory.rum,
    sRef: getItem('rum').default_sref,
    display: BALANCE.m_max * getItem('rum').p_base,
  };
}

function buyCost(
  trust: number,
  quantities: number[],
  queueFirst = false
): { mg: number; filledQty: number } {
  const state = atOris();
  state.player.ship.cargo = {};
  state.player.gold = 10_000_000;
  state.npcs.find((npc) => npc.id === 'oris')!.trust = trust;
  getOris(state).inventory.banh_mi = 100;
  state.invariantCheckpoint = snapshotBalances(state);
  const actions = quantities.map((qty, index) => ({
    id: 400 + index,
    type: 'BUY_AT_ORIS' as const,
    item: 'banh_mi' as const,
    qty,
  }));
  if (queueFirst) enqueue(state, state.tick, actions[0]);
  const result = captureStep(state, queueFirst ? actions.slice(1) : actions);
  return {
    mg: result.state.player.portBuySpend - state.player.portBuySpend,
    filledQty: Object.values(result.state.player.ship.cargo).reduce((sum, qty) => sum + qty, 0),
  };
}

describe('T5 Oris correctness regressions', () => {
  it('resets the daily trust cap before queued commands at the new-day boundary', () => {
    const state = atOris();
    state.tick = BALANCE.day_ticks - 1;
    state.trustDayChange.oris = BALANCE.trust.cap_per_day_per_npc;
    const startingTrust = BALANCE.trust.cap_per_event;
    getOris(state).trust = startingTrust;
    setRummageForHighValueSale(state);
    state.invariantCheckpoint = snapshotBalances(state);
    enqueue(state, state.tick, {
      id: 301,
      type: 'SELL_AT_ORIS',
      item: 'rum',
      qty: state.player.ship.capacity,
    });

    const result = captureStep(state, []);

    expect(result.state.tick).toBe(BALANCE.day_ticks);
    expect(getOris(result.state).trust).toBe(startingTrust + BALANCE.trust.cap_per_event);
    expect(result.state.trustDayChange.oris).toBe(BALANCE.trust.cap_per_event);
    expect(result.events.some((event) =>
      event.includes(
        `Trust oris: cmd=301 tick=${BALANCE.day_ticks} delta=${BALANCE.trust.cap_per_event} ` +
        `${startingTrust}->${startingTrust + BALANCE.trust.cap_per_event}`
      )
    )).toBe(true);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('logs and accrues only the actual trust delta after global and daily clamps', () => {
    const state = atOris();
    state.player.ship.cargo.banh_mi = 50;
    getOris(state).trust = BALANCE.trust.max - BALANCE.trust.gift;
    getOris(state).inventory.banh_mi = 100;
    state.orisPrices.banh_mi = {
      item: 'banh_mi',
      stock: 100,
      sRef: 720,
      display: BALANCE.m_max * getItem('banh_mi').p_base,
    };
    state.invariantCheckpoint = snapshotBalances(state);

    const result = captureStep(state, [
      { id: 302, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 50 },
      { id: 303, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 50 },
    ]);

    expect(getOris(result.state).trust).toBe(BALANCE.trust.max - BALANCE.trust.gift);
    expect(result.state.trustDayChange.oris).toBe(0);
    expect(result.events.filter((event) => event.startsWith('Trust oris:'))).toEqual([
      `Trust oris: cmd=302 tick=1 delta=${BALANCE.trust.gift} ` +
        `${BALANCE.trust.max - BALANCE.trust.gift}->${BALANCE.trust.max} (trade)`,
      `Trust oris: cmd=303 tick=1 delta=${-BALANCE.trust.gift} ` +
        `${BALANCE.trust.max}->${BALANCE.trust.max - BALANCE.trust.gift} (trade_reversal)`,
    ]);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it.each([59, 79])(
    'uses the tick-start trust-price band at trust %i for whole and split buy orders',
    (trust) => {
      const whole = buyCost(trust, [50]);
      const split10Then40 = buyCost(trust, [10, 40]);
      const split40Then10 = buyCost(trust, [40, 10]);
      const queued10Then40 = buyCost(trust, [10, 40], true);
      const queued40Then10 = buyCost(trust, [40, 10], true);

      expect(whole.filledQty).toBe(BALANCE.ship.capacity);
      expect(split10Then40.filledQty).toBe(whole.filledQty);
      expect(split40Then10.filledQty).toBe(whole.filledQty);
      expect(queued10Then40.filledQty).toBe(whole.filledQty);
      expect(queued40Then10.filledQty).toBe(whole.filledQty);
      expect(split10Then40.mg).toBe(whole.mg);
      expect(split40Then10.mg).toBe(whole.mg);
      expect(queued10Then40.mg).toBe(whole.mg);
      expect(queued40Then10.mg).toBe(whole.mg);
    }
  );

  it('uses the trust band reached during this tick starting with the next tick', () => {
    const state = atOris();
    state.player.ship.cargo = {};
    state.player.gold = 10_000_000;
    getOris(state).trust = 59;
    getOris(state).inventory.banh_mi = 100;
    state.invariantCheckpoint = snapshotBalances(state);

    const firstTick = captureStep(state, [
      { id: 316, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 10 },
    ]).state;
    const trustAtNextTick = getOris(firstTick).trust;
    expect(trustAtNextTick).toBeGreaterThanOrEqual(60);

    const nextTick = captureStep(firstTick, [
      { id: 317, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 1 },
    ]);
    const entry = nextTick.gold.find((gold) => gold.reason === 'port_buy');
    const item = getItem('banh_mi');
    const portContext = {
      port: 'oris' as const,
      item: 'banh_mi' as const,
      stock: getOris(firstTick).inventory.banh_mi,
      sRef: getDemand('banh_mi', getCityLevel(1).pop) * BALANCE.day_ticks,
      display: firstTick.orisPrices.banh_mi?.display ?? item.p_base,
    };
    const qBefore = firstTick.slippageWindow['oris:banh_mi:buy'] || 0;
    const nextTickModifier = getTrustBand(trustAtNextTick)?.price_modifier ?? 0;
    const previousTickModifier = getTrustBand(59)?.price_modifier ?? 0;

    expect(entry?.amount).toBe(buyPrice(portContext, 1, qBefore, nextTickModifier).total);
    expect(entry?.amount).not.toBe(buyPrice(portContext, 1, qBefore, previousTickModifier).total);
    expect(firstTick.invariantViolations).toEqual([]);
    expect(nextTick.state.invariantViolations).toEqual([]);
  });

  it('rejects Oris port sales while trust is in the no-sell-any-port band', () => {
    const state = atOris();
    state.player.ship.cargo.banh_mi = 0;
    getOris(state).trust = -80;
    getOris(state).inventory.banh_mi = 100;
    state.invariantCheckpoint = snapshotBalances(state);
    const goldBefore = state.player.gold;

    const result = captureStep(state, [
      { id: 304, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 1 },
    ]);

    expect(result.state.player.ship.cargo.banh_mi || 0).toBe(0);
    expect(result.state.player.gold).toBe(goldBefore);
    expect(result.gold.filter((entry) => entry.reason === 'port_buy')).toEqual([]);
    expect(result.items.filter((entry) =>
      (entry.from === 'oris' && entry.to === 'ship') ||
      (entry.from === 'ship' && entry.to === 'oris')
    )).toEqual([]);
    expect(result.events.some((event) => event.startsWith('Tu choi BUY_AT_ORIS'))).toBe(true);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('moves a valid gift through the ledger once per NPC per day and traces its applied trust', () => {
    const state = atOris();
    state.player.inventory.go = 5;
    const orisGoBefore = getOris(state).inventory.go;
    state.invariantCheckpoint = snapshotBalances(state);

    const result = captureStep(state, [
      { id: 305, type: 'GIFT', npcId: 'oris', item: 'go', qty: 3 },
      { id: 306, type: 'GIFT', npcId: 'oris', item: 'go', qty: 1 },
    ]);

    expect(result.state.player.inventory.go).toBe(2);
    expect(getOris(result.state).inventory.go).toBe(orisGoBefore + 3);
    expect(getOris(result.state).trust).toBe(BALANCE.trust.gift);
    expect(result.state.trustDayChange.oris).toBe(BALANCE.trust.gift);
    expect(result.items.filter((entry) => entry.from === 'player' && entry.to === 'oris'))
      .toEqual([expect.objectContaining({ item: 'go', qty: 3, reason: 'transfer' })]);
    expect(result.gold).toEqual([]);
    expect(result.events.filter((event) => event.includes('(gift)'))).toEqual([
      expect.stringContaining(`cmd=305 tick=1 delta=${BALANCE.trust.gift} 0->${BALANCE.trust.gift}`),
    ]);
    expect(result.state.invariantViolations).toEqual([]);

    result.state.tick = BALANCE.day_ticks - 1;
    result.state.lastDay = 0;
    result.state.invariantCheckpoint = snapshotBalances(result.state);
    const nextDay = captureStep(result.state, [
      { id: 313, type: 'GIFT', npcId: 'oris', item: 'go', qty: 1 },
    ]);
    expect(nextDay.state.player.inventory.go).toBe(1);
    expect(getOris(nextDay.state).inventory.go).toBe(orisGoBefore + 4);
    expect(getOris(nextDay.state).trust).toBe(BALANCE.trust.gift * 2);
    expect(nextDay.state.trustDayChange.oris).toBe(BALANCE.trust.gift);
    expect(nextDay.items.filter((entry) => entry.from === 'player' && entry.to === 'oris'))
      .toEqual([expect.objectContaining({ item: 'go', qty: 1, reason: 'transfer' })]);
    expect(nextDay.state.invariantViolations).toEqual([]);
  });

  it('does not award trust or move goods for invalid, missing, or unfunded gifts', () => {
    const state = atOris();
    state.player.inventory.go = 2;
    state.invariantCheckpoint = snapshotBalances(state);

    const result = captureStep(state, [
      { id: 307, type: 'GIFT', npcId: 'roka', item: 'go', qty: 1 },
      { id: 308, type: 'GIFT', npcId: 'oris', item: 'not-an-item' as ItemId, qty: 1 },
      { id: 309, type: 'GIFT', npcId: 'oris', item: 'go', qty: 0 },
      { id: 310, type: 'GIFT', npcId: 'oris', item: 'go', qty: 1.5 },
      { id: 311, type: 'GIFT', npcId: 'oris', item: 'go', qty: Number.MAX_SAFE_INTEGER + 1 },
      { id: 314, type: 'GIFT', npcId: 'oris', item: 'go', qty: Number.NaN },
      { id: 315, type: 'GIFT', npcId: 'oris', item: 'go', qty: 3 },
    ]);

    expect(result.state.player.inventory.go).toBe(2);
    expect(getOris(result.state).inventory.go).toBe(state.npcs.find((npc) => npc.id === 'oris')!.inventory.go);
    expect(getOris(result.state).trust).toBe(0);
    expect(result.state.trustDayChange.oris || 0).toBe(0);
    expect(result.items.filter((entry) => entry.from === 'player' && entry.to === 'oris')).toEqual([]);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('applies gift trust through the shared daily cap using the actual delta', () => {
    const state = atOris();
    state.player.inventory.go = 2;
    getOris(state).trust = 10;
    state.trustDayChange.oris = BALANCE.trust.cap_per_day_per_npc - 1;
    state.invariantCheckpoint = snapshotBalances(state);

    const result = captureStep(state, [
      { id: 312, type: 'GIFT', npcId: 'oris', item: 'go', qty: 1 },
    ]);

    expect(state.player.inventory.go - result.state.player.inventory.go).toBe(1);
    expect(getOris(result.state).trust).toBe(11);
    expect(result.state.trustDayChange.oris).toBe(BALANCE.trust.cap_per_day_per_npc);
    expect(result.events.some((event) => event.includes('delta=1 10->11 (gift)'))).toBe(true);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('transfers a gift at max trust without emitting a zero-delta trust event', () => {
    const state = atOris();
    state.player.inventory.go = 1;
    getOris(state).trust = BALANCE.trust.max;
    const orisGoBefore = getOris(state).inventory.go;
    state.invariantCheckpoint = snapshotBalances(state);

    const result = captureStep(state, [
      { id: 322, type: 'GIFT', npcId: 'oris', item: 'go', qty: 1 },
    ]);

    expect(result.state.player.inventory.go || 0).toBe(0);
    expect(getOris(result.state).inventory.go).toBe(orisGoBefore + 1);
    expect(result.items.filter((entry) => entry.from === 'player' && entry.to === 'oris'))
      .toEqual([expect.objectContaining({ item: 'go', qty: 1, reason: 'transfer' })]);
    expect(result.events.some((event) => event.startsWith('Gift oris: cmd=322 tick=1')))
      .toBe(true);
    expect(result.events.some((event) => event.startsWith('Trust oris:'))).toBe(false);
    expect(getOris(result.state).trust).toBe(BALANCE.trust.max);
    expect(result.state.trustDayChange.oris).toBe(0);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('replays queued and direct T5 commands with identical full-state hashes and no invariant violations', () => {
    const initial = atOris();
    initial.player.inventory.go = 2;
    initial.player.ship.cargo = {};
    getOris(initial).trust = 59;
    getOris(initial).inventory.banh_mi = 100;
    initial.invariantCheckpoint = snapshotBalances(initial);
    enqueue(initial, initial.tick, {
      id: 318,
      type: 'BUY_AT_ORIS',
      item: 'banh_mi',
      qty: 10,
    });

    let original = initial;
    let replayed = JSON.parse(JSON.stringify(initial)) as ExtendedState;
    const actionsByTick: Action[][] = [
      [{ id: 319, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 40 }],
      [{ id: 320, type: 'GIFT', npcId: 'oris', item: 'go', qty: 1 }],
      [{ id: 321, type: 'GIFT', npcId: 'oris', item: 'go', qty: 1 }],
    ];

    for (const actions of actionsByTick) {
      original = step(original, actions).state;
      replayed = step(replayed, actions).state;
      expect(original.invariantViolations).toEqual([]);
      expect(replayed.invariantViolations).toEqual([]);
      expect(stateHash(replayed)).toBe(stateHash(original));
    }
  });
});
