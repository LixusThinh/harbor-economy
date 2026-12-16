import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE, getCityLevel, getItem } from '@/sim/balance.js';
import { newExtendedState } from '@/sim/state.js';
import { DEFAULT_STEPS, step } from '@/sim/step.js';
import { Ledger } from '@/sim/ledger.js';
import {
  buildOrisObservation,
  DefaultOrisPolicy,
  getOrisPolicy,
  resetOrisPolicy,
  setOrisPolicy,
} from '@/sim/npc/oris.js';
import { getDemand } from '@/sim/population.js';
import { MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK } from '@/sim/config.js';
import { obsFromState } from '../src/cli/run';

afterEach(() => resetOrisPolicy());

describe('Oris market maker', () => {
  it('stores Oris stock in the Oris NPC account and maps it through the ledger', () => {
    const state = newExtendedState(8);
    const oris = state.npcs.find((npc) => npc.id === 'oris')!;
    expect(oris.inventory.banh_mi).toBe(200);
    expect(state.city).not.toHaveProperty('inventory');

    state.player.inventory.banh_mi = 2;
    new Ledger(state).transferItem(0, 'banh_mi', 'player', 'oris', 1);
    expect(oris.inventory.banh_mi).toBe(201);
    expect(state.ledger.items.at(-1)).toMatchObject({
      from: 'player',
      to: 'oris',
      item: 'banh_mi',
      qty: 1,
    });
  });

  it('uses only Oris-public information and ignores player-private state', () => {
    const state = newExtendedState(9);
    state.player.ship.atHome = false;
    state.player.ship.atOris = true;
    const policy = new DefaultOrisPolicy();
    const observation = buildOrisObservation(state);
    expect(Object.keys(observation).sort()).toEqual([
      'orisGold',
      'orisPrices',
      'orisStock',
      'shipDockedAtOris',
      'tick',
      'trust',
    ]);

    const actionBefore = policy.act(observation);
    const sRef = getDemand('banh_mi', 200) * BALANCE.day_ticks;
    const expectedQty = Math.min(
      Math.ceil(BALANCE.market_maker.sell_trigger_ratio * sRef - state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi),
      Math.floor(
        (state.city.gold * MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK)
          / (BALANCE.m_min * getItem('banh_mi').p_base)
      )
    );
    expect(actionBefore).toEqual({ type: 'market_maker_buy', item: 'banh_mi', qty: expectedQty });
    state.player.gold = 1;
    state.player.inventory.banh_mi = 456;
    state.player.buildings.push({
      id: 'lo_banh',
      tileX: 9,
      tileY: 9,
      progress: 0,
      workerCount: 0,
    });
    state.player.ship.cargo.ca = 17;

    const afterPrivateChanges = buildOrisObservation(state);
    expect(afterPrivateChanges).toEqual(observation);
    expect(policy.act(afterPrivateChanges)).toEqual(actionBefore);
  });

  it('buys scarce Oris stock from docked ship cargo and clamps by treasury/cargo', () => {
    const state = newExtendedState(10);
    state.player.ship.atHome = false;
    state.player.ship.atOris = true;
    state.player.ship.cargo.banh_mi = 2;
    state.city.gold = 100_000; // 10% treasury budget buys only one unit at P_min
    const original = getOrisPolicy();
    setOrisPolicy({
      act: () => ({ type: 'market_maker_buy', item: 'banh_mi', qty: 1000 }),
    });
    const result = step(state, [], [DEFAULT_STEPS[4]]);
    setOrisPolicy(original);

    const oris = result.state.npcs.find((npc) => npc.id === 'oris')!;
    expect(oris.inventory.banh_mi).toBe(201);
    expect(result.state.player.ship.cargo.banh_mi).toBe(1);
    expect(result.state.city.gold).toBe(92_000);
    expect(result.state.player.gold).toBe(BALANCE.start_gold + 8_000);
    expect(result.state.ledger.items.some((entry) =>
      entry.from === 'ship' && entry.to === 'oris' && entry.qty === 1
    )).toBe(true);
    expect(result.state.ledger.gold.some((entry) =>
      entry.reason === 'market_maker_buy' && entry.from === 'oris_treasury' && entry.to === 'player'
    )).toBe(true);
  });

  it('sells Oris oversupply only into docked ship space and clamps to player gold', () => {
    const state = newExtendedState(11);
    const oris = state.npcs.find((npc) => npc.id === 'oris')!;
    state.player.ship.atHome = false;
    state.player.ship.atOris = true;
    state.player.gold = 5_000_000;
    oris.inventory.banh_mi = 3_000;

    const action = new DefaultOrisPolicy().act(buildOrisObservation(state));
    const result = step(state, [], [DEFAULT_STEPS[4]]);
    const after = result.state.npcs.find((npc) => npc.id === 'oris')!;
    expect(action).toMatchObject({ type: 'market_maker_sell', item: 'banh_mi' });
    expect(result.state.player.ship.cargo.banh_mi).toBe(result.state.player.ship.capacity);
    expect(after.inventory.banh_mi).toBe(3_000 - result.state.player.ship.capacity);
    expect(result.state.player.gold).toBeLessThan(5_000_000);
    expect(result.state.ledger.items.some((entry) =>
      entry.from === 'oris' && entry.to === 'ship'
    )).toBe(true);
    expect(after.inventory.banh_mi).toBeGreaterThanOrEqual(0);
    expect(after.inventory.banh_mi).toBeLessThanOrEqual(getCityLevel(1).cap_per_good);
  });

  it('does not trade when the player ship is not docked at Oris', () => {
    const state = newExtendedState(12);
    state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi = 3_000;
    const result = step(state, [], [DEFAULT_STEPS[4]]);
    expect(result.state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi).toBe(3_000);
    expect(result.state.ledger.items).toEqual([]);
    expect(result.state.ledger.gold).toEqual([]);
  });

  it('refills the treasury daily and consumes Oris bread through the ledger', () => {
    const state = newExtendedState(13);
    state.tick = BALANCE.day_ticks - 1;
    const startGold = state.city.gold;
    const tax = step(state, [], [DEFAULT_STEPS[6]]);
    expect(tax.state.city.gold - startGold).toBe(2000);
    expect(tax.state.ledger.gold.some((entry) =>
      entry.reason === 'resident_tax' && entry.from === 'world' && entry.to === 'oris_treasury'
    )).toBe(true);

    let consumptionState = newExtendedState(14);
    consumptionState.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi = 1;
    for (let i = 0; i < 25; i++) {
      consumptionState = step(consumptionState, [], [DEFAULT_STEPS[3]]).state;
    }
    expect(consumptionState.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi).toBe(0);
    expect(consumptionState.ledger.items.some((entry) =>
      entry.from === 'oris' && entry.to === 'void' && entry.item === 'banh_mi'
    )).toBe(true);
  });

  it('includes Oris price data in public observation without exposing private fields', () => {
    const state = newExtendedState(15);
    const item = getItem('banh_mi');
    const expectedSRef = getDemand('banh_mi', 200) * BALANCE.day_ticks;
    expect(buildOrisObservation(state)).toMatchObject({
      orisStock: expect.objectContaining({ banh_mi: 200 }),
      orisPrices: expect.objectContaining({ banh_mi: item.p_base }),
    });
    expect(expectedSRef).toBeGreaterThan(0);
  });

  it('prices Oris stock independently of player inventory', () => {
    const quote = (orisStock: number, playerStock: number): number => {
      const state = newExtendedState(16);
      state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi = orisStock;
      state.player.inventory.banh_mi = playerStock;
      return step(state, [], [DEFAULT_STEPS[4]]).state.orisPrices.banh_mi.display;
    };

    expect(quote(200, 0)).toBe(quote(200, getCityLevel(1).cap_per_good));
    expect(quote(200, 0)).not.toBe(quote(3_000, 0));
  });

  it('passes Oris stock and Oris display prices to CLI player-policy observations', () => {
    const state = newExtendedState(18);
    state.player.inventory.banh_mi = 777;
    state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi = 123;
    state.orisPrices.banh_mi = {
      item: 'banh_mi',
      stock: 123,
      sRef: getDemand('banh_mi', 200) * BALANCE.day_ticks,
      display: 17_654,
    };
    const observation = obsFromState(state);
    expect(observation.orisStock.banh_mi).toBe(123);
    expect(observation.orisDisplayPrice.banh_mi).toBe(17_654);
    expect(observation.orisStock.banh_mi).not.toBe(state.player.inventory.banh_mi);
  });
});
