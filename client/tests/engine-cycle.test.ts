import { describe, expect, it } from 'vitest';
import { BALANCE, getCityLevel, getItem } from '../../src/sim/balance';
import { stateHash } from '../../src/sim/hash';
import { getDemand } from '../../src/sim/population';
import type { Action, ExtendedState } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { sellPrice } from '../../src/sim/trade';
import { createSession, prepareTradeState, SESSION_COMMODITY, type Order } from '../src/engine';
import { resolveTrustBand } from '../src/adapter/trust';

function directStep(state: ExtendedState, action?: Action): ExtendedState {
  return step(state, action ? [action] : []).state;
}

function directTravel(
  state: ExtendedState,
  order: Action,
  distance = BALANCE.ship.port_distance_ticks
): ExtendedState {
  let next = directStep(state, order);
  for (let tick = 1; tick < distance; tick++) next = directStep(next);
  return next;
}

function runSessionCycle(qty: number) {
  const session = createSession(42);
  const initial = session.snapshot();
  const load = session.advance(1, { type: 'LOAD_SHIP', item: SESSION_COMMODITY, qty });
  const oris = session.advance(BALANCE.ship.port_distance_ticks, { type: 'SEND_SHIP_TO_ORIS' });
  const orisInventoryBefore = oris.oris.inventory?.[SESSION_COMMODITY] ?? 0;
  const goldBeforeSale = oris.playerGoldMg ?? 0;
  const treasuryBeforeSale = oris.cityTreasuryGoldMg ?? 0;
  const sale = session.advance(1, { type: 'SELL_AT_ORIS', item: SESSION_COMMODITY, qty });
  const home = session.advance(BALANCE.ship.port_distance_ticks, { type: 'SEND_SHIP_HOME' });
  return {
    session,
    initial,
    load,
    oris,
    orisInventoryBefore,
    goldBeforeSale,
    treasuryBeforeSale,
    sale,
    home,
  };
}

describe('engine real-simulation trade cycle', () => {
  it('prepares seed 42 from real actions and maps the complete starting state', () => {
    const state = prepareTradeState(42);
    const session = createSession(42);
    const frame = session.snapshot();
    expect(frame.tick).toBe(state.tick);
    expect(frame.hash).toBe(stateHash(state));
    expect(frame.ship).toMatchObject({
      id: state.player.ship.id,
      x: state.player.ship.x,
      y: state.player.ship.y,
      capacity: BALANCE.ship.capacity,
      atHome: true,
      atOris: false,
      ticksToArrival: 0,
    });
    expect(frame.ship?.cargo).toEqual({ ...state.player.ship.cargo });
    expect(frame.playerGoldMg).toBe(state.player.gold);
    expect(frame.playerWorkerCount).toBe(state.player.workerCount);
    expect(frame.playerWorkerSlotsUsed).toBe(state.player.workerSlotsUsed);
    expect(frame.playerFaucetTotalMg).toBe(state.player.faucetTotal);
    expect(frame.playerSinkTotalMg).toBe(state.player.sinkTotal);
    expect(frame.inventory?.banh_mi).toBeGreaterThanOrEqual(BALANCE.ship.capacity);
    expect(frame.buildings.map(({ id, tileX, tileY, label }) => ({ id, tileX, tileY, label })))
      .toEqual(state.player.buildings.map((building) => ({
        id: building.id,
        tileX: building.tileX,
        tileY: building.tileY,
        label: BALANCE.buildings.find((definition) => definition.id === building.id)?.name,
      })));
    expect(frame.inventory).toEqual(Object.fromEntries(
      BALANCE.items.map((item) => [item.id, state.player.inventory[item.id] ?? 0]).sort(([a], [b]) => String(a).localeCompare(String(b)))
    ));
    expect(frame.prices.map((price) => price.itemId)).toEqual(BALANCE.items.map((item) => item.id));
    expect(frame.prices).toEqual(BALANCE.items.map((item) => ({
      itemId: item.id,
      name: item.name,
      displayMg: state.prices[item.id]?.display ?? null,
      prevDisplayMg: null,
      deltaMg: null,
      pBaseMg: item.p_base,
      stock: state.prices[item.id]?.stock ?? null,
      sRef: state.prices[item.id]?.sRef ?? null,
      trend: 'na',
      tier: state.prices[item.id]?.display === undefined
        ? 'na'
        : state.prices[item.id].display >= item.p_base
          ? 'good'
          : state.prices[item.id].display < item.p_base * 0.8
            ? 'low'
            : 'neutral',
    })));
    expect(frame.cityPopulation).toBe(state.city.population);
    expect(frame.cityLevel).toBe(state.city.level);
    expect(frame.cityTreasuryGoldMg).toBe(state.city.gold);
    expect(frame.oris).toEqual({
      displayMg: Object.fromEntries(BALANCE.items.map(({ id }) => [id, state.orisPrices[id]?.display ?? null])),
      treasuryGoldMg: state.city.gold,
      inventory: Object.fromEntries(
        BALANCE.items.map((item) => [item.id, state.npcs.find((npc) => npc.id === 'oris')!.inventory[item.id] ?? 0])
          .sort(([a], [b]) => String(a).localeCompare(String(b)))
      ),
    });
    expect(frame.npcs[0]).toMatchObject({
      id: 'oris',
      name: BALANCE.npcs.find((npc) => npc.id === 'oris')!.name,
      role: BALANCE.npcs.find((npc) => npc.id === 'oris')!.role,
      trust: state.npcs[0].trust,
      goldMg: state.npcs[0].gold,
      ships: state.npcs[0].ships,
      lastInteractionTick: state.npcs[0].lastInteractionTick,
      trustBandLabel: resolveTrustBand(state.npcs[0].trust, session.meta.trustBands).label,
      trustTone: resolveTrustBand(state.npcs[0].trust, session.meta.trustBands).tone,
      trustEmoji: resolveTrustBand(state.npcs[0].trust, session.meta.trustBands).emoji,
      priceModifier: resolveTrustBand(state.npcs[0].trust, session.meta.trustBands).priceModifier,
      nearThresholdWarning: resolveTrustBand(state.npcs[0].trust, session.meta.trustBands).nearThresholdWarning,
    });
    expect(frame.events).toEqual([]);
    expect(session.meta).toMatchObject({
      seed: 42,
      startTick: state.tick,
      ticks: null,
      bot: 'manual',
      every: null,
      dayTicks: BALANCE.day_ticks,
      portDistanceTicks: BALANCE.ship.port_distance_ticks,
    });
    expect(session.meta.goldScale).toBe(1000);
    expect(Object.isFrozen(session.meta)).toBe(true);
    expect(Object.isFrozen(session.meta.items)).toBe(true);
  });

  it.each([20, 40, 50])('completes an actual %i bread home-Oris-sale-home trip with hash parity', (qty) => {
    const cycle = runSessionCycle(qty);
    const state0 = prepareTradeState(42);
    let direct = state0;
    expect(cycle.initial.hash).toBe(stateHash(direct));

    direct = directStep(direct, { type: 'LOAD_SHIP', item: 'banh_mi', qty });
    expect(cycle.load.hash).toBe(stateHash(direct));
    expect(cycle.load.ship?.cargo.banh_mi).toBe(qty);

    direct = directTravel(direct, { type: 'SEND_SHIP_TO_ORIS' });
    expect(cycle.oris.hash).toBe(stateHash(direct));
    expect(cycle.oris.tick).toBe(state0.tick + 1 + BALANCE.ship.port_distance_ticks);
    expect(cycle.oris.ship).toMatchObject({
      x: BALANCE.ship.port_distance_ticks,
      atHome: false,
      atOris: true,
      ticksToArrival: 0,
    });
    expect(cycle.oris.events).toContainEqual({
      tick: cycle.oris.tick,
      text: `Tau den Oris o tick ${cycle.oris.tick}`,
    });
    expect(cycle.orisInventoryBefore).toBe(direct.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi);

    const beforeSale = direct;
    direct = directStep(direct, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty });
    expect(cycle.sale.hash).toBe(stateHash(direct));
    expect(cycle.sale.tick).toBe(beforeSale.tick + 1);
    expect(cycle.sale.ship?.cargo.banh_mi).toBe(0);
    expect(cycle.sale.playerGoldMg).toBeGreaterThan(cycle.goldBeforeSale);
    expect(cycle.sale.cityTreasuryGoldMg).toBeLessThan(cycle.treasuryBeforeSale);
    expect(cycle.sale.oris.inventory?.banh_mi).toBe(cycle.orisInventoryBefore + qty);
    const item = getItem('banh_mi');
    const expectedSaleMg = sellPrice({
      port: 'oris',
      item: 'banh_mi',
      stock: cycle.orisInventoryBefore,
      sRef: getDemand('banh_mi', getCityLevel(1).pop) * BALANCE.day_ticks,
      display: beforeSale.orisPrices.banh_mi?.display ?? item.p_base,
    }, qty, beforeSale.slippageWindow['oris:banh_mi'] ?? 0).total;
    const actualSaleMg = (cycle.sale.playerGoldMg! - cycle.goldBeforeSale) -
      ((cycle.sale.playerFaucetTotalMg! - cycle.oris.playerFaucetTotalMg!) -
        (cycle.sale.playerSinkTotalMg! - cycle.oris.playerSinkTotalMg!));
    expect(actualSaleMg).toBe(expectedSaleMg);
    expect(cycle.sale.events.some((event) => event.text.startsWith('Trust oris:'))).toBe(true);
    const saleEvent = cycle.sale.events.find((event) => event.text.startsWith('Trust oris:'));
    expect(saleEvent?.tick).toBe(cycle.sale.tick);

    direct = directTravel(direct, { type: 'SEND_SHIP_HOME' });
    expect(cycle.home.hash).toBe(stateHash(direct));
    expect(cycle.home.tick).toBe(beforeSale.tick + 1 + BALANCE.ship.port_distance_ticks);
    expect(cycle.home.ship).toMatchObject({
      x: 0,
      atHome: true,
      atOris: false,
      ticksToArrival: 0,
      cargoTotal: 0,
    });
    expect(cycle.home.events).toContainEqual({
      tick: cycle.home.tick,
      text: `Tau den nha o tick ${cycle.home.tick}`,
    });
    expect(cycle.session.snapshot()).toEqual(cycle.home);
  });

  it('matches direct step hashes at departure, arrival, sale, homeward departure, and return', () => {
    const session = createSession(42);
    let direct = prepareTradeState(42);

    const loaded = session.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    direct = directStep(direct, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    expect(loaded.hash).toBe(stateHash(direct));

    const outbound = session.advance(1, { type: 'SEND_SHIP_TO_ORIS' });
    direct = directStep(direct, { type: 'SEND_SHIP_TO_ORIS' });
    expect(outbound.hash).toBe(stateHash(direct));
    expect(outbound.ship).toMatchObject({ x: 0, atHome: false, atOris: false, ticksToArrival: 299 });

    const arrival = session.advance(BALANCE.ship.port_distance_ticks - 1);
    for (let tick = 1; tick < BALANCE.ship.port_distance_ticks; tick++) direct = directStep(direct);
    expect(arrival.hash).toBe(stateHash(direct));

    const sold = session.advance(1, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 20 });
    direct = directStep(direct, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 20 });
    expect(sold.hash).toBe(stateHash(direct));

    const homeward = session.advance(1, { type: 'SEND_SHIP_HOME' });
    direct = directStep(direct, { type: 'SEND_SHIP_HOME' });
    expect(homeward.hash).toBe(stateHash(direct));
    expect(homeward.ship).toMatchObject({
      x: BALANCE.ship.port_distance_ticks,
      atHome: false,
      atOris: false,
      ticksToArrival: BALANCE.ship.port_distance_ticks - 1,
    });

    const returned = session.advance(BALANCE.ship.port_distance_ticks - 1);
    for (let tick = 1; tick < BALANCE.ship.port_distance_ticks; tick++) direct = directStep(direct);
    expect(returned.hash).toBe(stateHash(direct));
  });

  it('uses the reset Oris slippage window when a sale lands on its rollover tick', () => {
    const session = createSession(42);
    let direct = prepareTradeState(42);

    const load: Order = { type: 'LOAD_SHIP', item: 'banh_mi', qty: 50 };
    session.advance(1, load);
    direct = directStep(direct, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 50 });
    const outbound: Order = { type: 'SEND_SHIP_TO_ORIS' };
    session.advance(BALANCE.ship.port_distance_ticks, outbound);
    direct = directStep(direct, outbound);
    for (let tick = 1; tick < BALANCE.ship.port_distance_ticks; tick++) {
      direct = directStep(direct);
    }

    const firstSale: Order = { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 20 };
    session.advance(1, firstSale);
    direct = directStep(direct, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 20 });
    expect(direct.tick).toBe(1012);

    const targetSaleTick = 4 * BALANCE.slippage_window_ticks;
    const ticksUntilSale = targetSaleTick - 1 - session.snapshot().tick;
    const beforeRolloverSale = session.advance(ticksUntilSale);
    for (let tick = 0; tick < ticksUntilSale; tick++) direct = directStep(direct);
    expect(beforeRolloverSale.tick).toBe(targetSaleTick - 1);
    expect(beforeRolloverSale.hash).toBe(stateHash(direct));

    const item = getItem('banh_mi');
    const oris = direct.npcs.find((npc) => npc.id === 'oris')!;
    const sRef = getDemand('banh_mi', getCityLevel(1).pop) * BALANCE.day_ticks;
    const display = direct.orisPrices.banh_mi?.display ?? item.p_base;
    const stock = oris.inventory.banh_mi ?? 0;
    const staleQBefore = direct.slippageWindow['oris:banh_mi'] ?? 0;
    const effectiveQBefore = targetSaleTick % BALANCE.slippage_window_ticks === 0
      ? 0
      : staleQBefore;
    expect(staleQBefore).toBe(20);
    expect(effectiveQBefore).toBe(0);
    const expectedProceeds = sellPrice({
      port: 'oris',
      item: 'banh_mi',
      stock,
      sRef,
      display,
    }, 30, effectiveQBefore).total;
    const staleProceeds = sellPrice({
      port: 'oris',
      item: 'banh_mi',
      stock,
      sRef,
      display,
    }, 30, staleQBefore).total;
    expect(staleProceeds).not.toBe(expectedProceeds);

    const rolloverSale: Order = { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 30 };
    const beforeSale = direct;
    const cargoBeforeSale = direct.player.ship.cargo.banh_mi ?? 0;
    const sale = session.advance(1, rolloverSale);
    direct = directStep(direct, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 30 });
    const filled = cargoBeforeSale - (direct.player.ship.cargo.banh_mi ?? 0);
    const actualProceeds = (direct.player.gold - beforeSale.player.gold) -
      ((direct.player.faucetTotal - beforeSale.player.faucetTotal) -
        (direct.player.sinkTotal - beforeSale.player.sinkTotal));
    expect(sale.tick).toBe(targetSaleTick);
    expect(filled).toBe(30);
    expect(sale.ship?.cargo.banh_mi).toBe(0);
    expect(sale.hash).toBe(stateHash(direct));
    expect(actualProceeds).toBe(expectedProceeds);
  });

  it('makes a larger load change full-state hashes and actual sale value', () => {
    const small = runSessionCycle(20);
    const large = runSessionCycle(40);
    expect(small.load.hash).not.toBe(large.load.hash);
    expect(small.sale.hash).not.toBe(large.sale.hash);
    expect(small.home.hash).not.toBe(large.home.hash);
    const smallProceeds = (small.sale.playerGoldMg! - small.goldBeforeSale) -
      ((small.sale.playerFaucetTotalMg! - small.oris.playerFaucetTotalMg!) -
        (small.sale.playerSinkTotalMg! - small.oris.playerSinkTotalMg!));
    const largeProceeds = (large.sale.playerGoldMg! - large.goldBeforeSale) -
      ((large.sale.playerFaucetTotalMg! - large.oris.playerFaucetTotalMg!) -
        (large.sale.playerSinkTotalMg! - large.oris.playerSinkTotalMg!));
    expect(largeProceeds).toBeGreaterThan(smallProceeds);
    expect(large.home.playerGoldMg!).toBeGreaterThan(small.home.playerGoldMg!);
    expect(large.sale.oris.inventory?.banh_mi).toBeGreaterThan(small.sale.oris.inventory?.banh_mi ?? 0);
  });

  it('matches batched advances with equivalent single-tick runs', () => {
    const batchedOrder = createSession(42);
    const singlesOrder = createSession(42);
    const batchedArrival = batchedOrder.advance(BALANCE.ship.port_distance_ticks, {
      type: 'SEND_SHIP_TO_ORIS',
    });
    singlesOrder.advance(1, { type: 'SEND_SHIP_TO_ORIS' });
    const singleArrival = singlesOrder.advance(BALANCE.ship.port_distance_ticks - 1);
    expect(batchedArrival.hash).toBe(singleArrival.hash);
    expect(batchedArrival.tick).toBe(singleArrival.tick);

    const fiveWithOrder = createSession(42);
    const singlesWithOrder = createSession(42);
    const batchedOrderResult = fiveWithOrder.advance(5, {
      type: 'LOAD_SHIP',
      item: 'banh_mi',
      qty: 20,
    });
    singlesWithOrder.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    let orderSinglesResult = singlesWithOrder.snapshot();
    for (let tick = 1; tick < 5; tick++) orderSinglesResult = singlesWithOrder.advance(1);
    expect(batchedOrderResult.hash).toBe(orderSinglesResult.hash);
    expect(batchedOrderResult.tick).toBe(orderSinglesResult.tick);

    const five = createSession(42);
    const fiveSingles = createSession(42);
    const batched = five.advance(5);
    let single = fiveSingles.snapshot();
    for (let tick = 0; tick < 5; tick++) single = fiveSingles.advance(1);
    expect(batched.hash).toBe(single.hash);
    expect(batched.tick).toBe(single.tick);
  });

  it('returns isolated snapshots and repeats an identical session after restart', () => {
    const first = createSession(42);
    const original = first.snapshot();
    const changed = first.snapshot();
    changed.inventory!.banh_mi = -1;
    changed.ship!.cargo.banh_mi = 999;
    changed.events.push({ tick: -1, text: 'tampered' });
    changed.buildings[0].tileX = -1;
    changed.prices[0].displayMg = -1;
    changed.npcs[0].trust = -999;
    expect(first.snapshot()).toEqual(original);

    const completed = runSessionCycle(20).home;
    const restarted = createSession(42);
    expect(restarted.snapshot().hash).toBe(original.hash);
    const replay = runSessionCycle(20);
    expect(replay.home.hash).toBe(completed.hash);
  });

  it('unloads all movable cargo at home regardless of the requested quantity and matches step', () => {
    const session = createSession(42);
    const prepared = prepareTradeState(42);
    const loaded = session.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    let direct = directStep(prepared, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    expect(loaded.hash).toBe(stateHash(direct));

    const beforeCargo = direct.player.ship.cargo.banh_mi ?? 0;
    const beforeInventory = direct.player.inventory.banh_mi ?? 0;
    const expectedMoved = Math.max(
      0,
      Math.min(beforeCargo, BALANCE.city_levels.find((level) => level.level === direct.city.level)!.cap_per_good - beforeInventory)
    );
    const unloaded = session.advance(1, { type: 'UNLOAD_SHIP', item: 'banh_mi', qty: 10 });
    direct = directStep(direct, { type: 'UNLOAD_SHIP' });
    expect(unloaded.hash).toBe(stateHash(direct));
    expect(unloaded.ship?.cargo.banh_mi).toBe(beforeCargo - expectedMoved);
    expect(unloaded.inventory?.banh_mi).toBe(direct.player.inventory.banh_mi);
  });

  it('keeps only real events from the latest advance batch with their engine ticks', () => {
    const session = createSession(42);
    session.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    const arrival = session.advance(BALANCE.ship.port_distance_ticks, { type: 'SEND_SHIP_TO_ORIS' });
    expect(arrival.events).toContainEqual({
      tick: arrival.tick,
      text: `Tau den Oris o tick ${arrival.tick}`,
    });
    const sale = session.advance(1, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 20 });
    expect(sale.events.every((event) => event.tick === sale.tick)).toBe(true);
    expect(sale.events.some((event) => event.text.startsWith('Trust oris:'))).toBe(true);
  });
});
