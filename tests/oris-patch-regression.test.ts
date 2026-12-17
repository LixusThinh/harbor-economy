import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE, getCityLevel, getItem, type ItemId } from '@/sim/balance.js';
import { MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK } from '@/sim/config.js';
import { snapshotBalances } from '@/sim/invariants.js';
import {
  DefaultOrisPolicy,
  resetOrisPolicy,
  type OrisObservation,
} from '@/sim/npc/oris.js';
import { BuilderBot, LazyBot, type Policy } from '@/sim/policy.js';
import { getDemand } from '@/sim/population.js';
import {
  newExtendedState,
  type Action,
  type ExtendedState,
  type GoldLedgerEntry,
  type ItemLedgerEntry,
} from '@/sim/state.js';
import { DEFAULT_STEPS, step, type StepFn, type StepResult } from '@/sim/step.js';
import { buildInitialState, obsFromState } from '../src/cli/run';

afterEach(() => resetOrisPolicy());

interface CapturedStepResult extends StepResult {
  goldEntries: GoldLedgerEntry[];
  itemEntries: ItemLedgerEntry[];
}

/**
 * Run all 8 DEFAULT_STEPS unmodified while capturing the tick's ledger entries
 * right before step 8 checks invariants and clears the per-tick ledger buffers.
 */
function stepFullAndCapture(state: ExtendedState, actions: Action[]): CapturedStepResult {
  expect(DEFAULT_STEPS).toHaveLength(8);
  let goldEntries: GoldLedgerEntry[] = [];
  let itemEntries: ItemLedgerEntry[] = [];
  const tap: StepFn = (ctx) => {
    goldEntries = ctx.ledger.getGold();
    itemEntries = ctx.ledger.getItems();
  };
  const steps: readonly StepFn[] = [
    ...DEFAULT_STEPS.slice(0, 7),
    tap,
    DEFAULT_STEPS[7],
  ];
  const result = step(state, actions, steps);
  return { ...result, goldEntries, itemEntries };
}

function getOris(state: ExtendedState) {
  const oris = state.npcs.find((npc) => npc.id === 'oris');
  if (!oris) throw new Error('Oris NPC missing from state');
  return oris;
}

function orisSRef(itemId: ItemId): number {
  const def = getItem(itemId);
  return def.demand_baseline > 0
    ? getDemand(itemId, 200) * BALANCE.day_ticks
    : def.default_sref;
}

function makeNeutralOrisObs(overrides: Partial<OrisObservation> = {}): OrisObservation {
  const orisStock = Object.fromEntries(
    BALANCE.items.map((item) => [item.id, Math.round(orisSRef(item.id))])
  ) as Record<ItemId, number>;
  const orisPrices = Object.fromEntries(
    BALANCE.items.map((item) => [item.id, item.p_base])
  ) as Record<ItemId, number>;
  return {
    tick: 10,
    orisGold: BALANCE.cash_flow.city_treasury_oris.initial_gold,
    orisStock,
    orisPrices,
    trust: BALANCE.trust.start,
    shipDockedAtOris: true,
    ...overrides,
  };
}

describe('T5-P1 Oris market maker and trust regressions', () => {
  describe('P1a: docked ship at Oris with no player commands must never be traded', () => {
    it('keeps cargo, player gold, Oris treasury, Oris stock, and ledger untouched for >= 50 ticks when Oris has low stock', () => {
      let state = newExtendedState(101);
      state.player.ship.atHome = false;
      state.player.ship.atOris = true;
      state.player.ship.x = BALANCE.ship.port_distance_ticks;
      state.player.ship.ticksToArrival = 0;
      const partialCargo = Math.floor(BALANCE.ship.capacity / 2);
      state.player.ship.cargo.banh_mi = partialCargo;
      // Oris starts at 200 banh_mi < 0.5 * sRef (360)
      state.invariantCheckpoint = snapshotBalances(state);

      expect(partialCargo).toBeGreaterThan(0);
      expect(partialCargo).toBeLessThan(state.player.ship.capacity);
      expect(state.player.gold).toBeGreaterThanOrEqual(
        BALANCE.m_max * getItem('banh_mi').p_base * (state.player.ship.capacity - partialCargo)
      );

      const initialCargo = { ...state.player.ship.cargo };
      const initialPlayerGold = state.player.gold;
      const waitTicks = 60;

      for (let i = 0; i < waitTicks; i++) {
        const prevCityGold = state.city.gold;
        const prevOrisInv = { ...getOris(state).inventory };

        const res = stepFullAndCapture(state, []);
        state = res.state;

        expect(state.invariantViolations).toEqual([]);
        expect(state.player.ship.cargo).toEqual(initialCargo);
        expect(state.player.gold).toBe(initialPlayerGold);

        const taxThisTick = res.goldEntries
          .filter((e) => e.reason === 'resident_tax' && e.to === 'oris_treasury')
          .reduce((sum, e) => sum + e.amount, 0);
        expect(state.city.gold - prevCityGold).toBe(taxThisTick);

        for (const item of BALANCE.items) {
          const consumedThisTick = res.itemEntries
            .filter(
              (e) =>
                e.item === item.id &&
                e.from === 'oris' &&
                e.to === 'void' &&
                e.reason === 'consumption'
            )
            .reduce((sum, e) => sum + e.qty, 0);
          expect((getOris(state).inventory[item.id] || 0) - (prevOrisInv[item.id] || 0)).toBe(
            0 - consumedThisTick
          );
        }

        const unexpectedGold = res.goldEntries.filter(
          (e) => !(e.reason === 'resident_tax' && e.to === 'oris_treasury')
        );
        expect(unexpectedGold).toEqual([]);

        const unexpectedItems = res.itemEntries.filter(
          (e) => !(e.from === 'oris' && e.to === 'void' && e.reason === 'consumption')
        );
        expect(unexpectedItems).toEqual([]);
      }
    });

    it('keeps partially loaded docked ship, player gold, Oris treasury, Oris stock, and ledger untouched for >= 50 ticks when Oris has oversupply (S > 2*S_ref)', () => {
      let state = newExtendedState(102);
      state.player.ship.atHome = false;
      state.player.ship.atOris = true;
      state.player.ship.x = BALANCE.ship.port_distance_ticks;
      state.player.ship.ticksToArrival = 0;
      const partialCargo = Math.floor(BALANCE.ship.capacity / 2);
      state.player.ship.cargo.banh_mi = partialCargo;
      const breadSRef = orisSRef('banh_mi');
      getOris(state).inventory.banh_mi =
        Math.ceil(BALANCE.market_maker.buy_trigger_ratio * breadSRef) + 500;
      state.invariantCheckpoint = snapshotBalances(state);

      expect(partialCargo).toBeGreaterThan(0);
      expect(partialCargo).toBeLessThan(state.player.ship.capacity);
      expect(state.player.gold).toBeGreaterThanOrEqual(
        BALANCE.m_max * getItem('banh_mi').p_base * (state.player.ship.capacity - partialCargo)
      );

      const initialCargo = { ...state.player.ship.cargo };
      const initialPlayerGold = state.player.gold;
      const waitTicks = 60;

      for (let i = 0; i < waitTicks; i++) {
        const prevCityGold = state.city.gold;
        const prevOrisInv = { ...getOris(state).inventory };

        const res = stepFullAndCapture(state, []);
        state = res.state;

        expect(state.invariantViolations).toEqual([]);
        expect(state.player.ship.cargo).toEqual(initialCargo);
        expect(state.player.gold).toBe(initialPlayerGold);

        const taxThisTick = res.goldEntries
          .filter((e) => e.reason === 'resident_tax' && e.to === 'oris_treasury')
          .reduce((sum, e) => sum + e.amount, 0);
        expect(state.city.gold - prevCityGold).toBe(taxThisTick);

        for (const item of BALANCE.items) {
          const consumedThisTick = res.itemEntries
            .filter(
              (e) =>
                e.item === item.id &&
                e.from === 'oris' &&
                e.to === 'void' &&
                e.reason === 'consumption'
            )
            .reduce((sum, e) => sum + e.qty, 0);
          expect((getOris(state).inventory[item.id] || 0) - (prevOrisInv[item.id] || 0)).toBe(
            0 - consumedThisTick
          );
        }

        const unexpectedGold = res.goldEntries.filter(
          (e) => !(e.reason === 'resident_tax' && e.to === 'oris_treasury')
        );
        expect(unexpectedGold).toEqual([]);

        const unexpectedItems = res.itemEntries.filter(
          (e) => !(e.from === 'oris' && e.to === 'void' && e.reason === 'consumption')
        );
        expect(unexpectedItems).toEqual([]);
      }
    });
  });

  describe('P1b: real SELL_AT_ORIS after docked wait pays once and deduplicates repeat commandId', () => {
    it('executes SELL_AT_ORIS cleanly through all 8 steps and ignores duplicate command id', () => {
      let state = newExtendedState(103);
      state.player.ship.atHome = false;
      state.player.ship.atOris = true;
      state.player.ship.x = BALANCE.ship.port_distance_ticks;
      state.player.ship.ticksToArrival = 0;
      state.player.ship.cargo.banh_mi = 50;
      state.invariantCheckpoint = snapshotBalances(state);

      // Stand idle at Oris for >= 50 ticks before issuing SELL_AT_ORIS
      for (let i = 0; i < 55; i++) {
        const waitRes = stepFullAndCapture(state, []);
        state = waitRes.state;
        expect(state.invariantViolations).toEqual([]);
      }

      const sellQty = 10;
      const cargoBefore = state.player.ship.cargo.banh_mi || 0;
      expect(cargoBefore).toBe(50);
      const orisBreadBefore = getOris(state).inventory.banh_mi || 0;
      const playerGoldBefore = state.player.gold;
      const orisGoldBefore = state.city.gold;

      const sellCmd: Action = {
        id: 501,
        type: 'SELL_AT_ORIS',
        item: 'banh_mi',
        qty: sellQty,
      };
      const sellRes = stepFullAndCapture(state, [sellCmd]);
      state = sellRes.state;

      expect(state.invariantViolations).toEqual([]);
      expect(state.player.ship.cargo.banh_mi).toBe(cargoBefore - sellQty);

      const orisConsumedThisTick = sellRes.itemEntries
        .filter(
          (e) =>
            e.item === 'banh_mi' &&
            e.from === 'oris' &&
            e.to === 'void' &&
            e.reason === 'consumption'
        )
        .reduce((sum, e) => sum + e.qty, 0);
      expect(getOris(state).inventory.banh_mi).toBe(
        orisBreadBefore + sellQty - orisConsumedThisTick
      );

      const itemTransfers = sellRes.itemEntries.filter(
        (e) => e.from === 'ship' && e.to === 'oris' && e.item === 'banh_mi'
      );
      expect(itemTransfers).toHaveLength(1);
      expect(itemTransfers[0]).toMatchObject({
        item: 'banh_mi',
        from: 'ship',
        to: 'oris',
        qty: sellQty,
        reason: 'transfer',
      });

      const portSaleEntries = sellRes.goldEntries.filter((e) => e.reason === 'port_sale');
      expect(portSaleEntries).toHaveLength(1);
      const saleEntry = portSaleEntries[0];
      expect(saleEntry).toMatchObject({
        kind: 'internal_transfer',
        from: 'oris_treasury',
        to: 'player',
        reason: 'port_sale',
        commandId: 501,
        item: 'banh_mi',
      });
      expect(saleEntry.amount).toBeGreaterThan(0);

      expect(
        sellRes.goldEntries.filter(
          (e) => e.reason === 'market_maker_buy' || e.reason === 'market_maker_sell'
        )
      ).toEqual([]);

      const taxOnSellTick = sellRes.goldEntries
        .filter((e) => e.reason === 'resident_tax' && e.to === 'oris_treasury')
        .reduce((sum, e) => sum + e.amount, 0);
      expect(state.player.gold).toBe(playerGoldBefore + saleEntry.amount);
      expect(state.city.gold).toBe(orisGoldBefore - saleEntry.amount + taxOnSellTick);

      // Re-sending the exact same command id must not pay or move cargo a second time.
      const cargoAfterSell = state.player.ship.cargo.banh_mi;
      const playerGoldAfterSell = state.player.gold;
      const orisGoldAfterSell = state.city.gold;

      const dupRes = stepFullAndCapture(state, [sellCmd]);
      state = dupRes.state;

      expect(state.invariantViolations).toEqual([]);
      expect(state.player.ship.cargo.banh_mi).toBe(cargoAfterSell);
      expect(state.player.gold).toBe(playerGoldAfterSell);
      const taxOnDupTick = dupRes.goldEntries
        .filter((e) => e.reason === 'resident_tax' && e.to === 'oris_treasury')
        .reduce((sum, e) => sum + e.amount, 0);
      expect(state.city.gold).toBe(orisGoldAfterSell + taxOnDupTick);
      expect(dupRes.goldEntries.filter((e) => e.reason === 'port_sale')).toEqual([]);
      expect(
        dupRes.itemEntries.filter((e) => e.from === 'ship' || e.to === 'ship')
      ).toEqual([]);
      expect(dupRes.events.some((ev) => ev.includes('501'))).toBe(true);
    });
  });

  describe('P1c: DefaultOrisPolicy.act follows GDD §4.5 direction and reads thresholds from balance', () => {
    it('intends to BUY when S > buy_trigger_ratio * S_ref, SELL (bounded by stock) when S < sell_trigger_ratio * S_ref, and WAIT in between', () => {
      const policy = new DefaultOrisPolicy();
      const { buy_trigger_ratio, sell_trigger_ratio } = BALANCE.market_maker;

      for (const itemId of ['banh_mi', 'ca'] as const) {
        const def = getItem(itemId);
        const sRef = orisSRef(itemId);
        const buyThreshold = buy_trigger_ratio * sRef;
        const sellThreshold = sell_trigger_ratio * sRef;
        const pMin = BALANCE.m_min * def.p_base;
        const pMax = BALANCE.m_max * def.p_base;
        expect(pMax).toBeGreaterThan(pMin);

        // 1. S > 2 * S_ref => BUY intention bounded by treasury spend fraction at m_min * p_base
        const surplusObs = makeNeutralOrisObs();
        surplusObs.orisStock[itemId] = Math.floor(buyThreshold) + 120;
        const buyAction = policy.act(surplusObs);
        const maxAffordable = Math.floor(
          (surplusObs.orisGold * MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK) / pMin
        );
        expect(buyAction.type).toBe('market_maker_buy');
        expect(buyAction.item).toBe(itemId);
        expect(Number.isSafeInteger(buyAction.qty)).toBe(true);
        expect(buyAction.qty!).toBeGreaterThanOrEqual(1);
        expect(buyAction.qty!).toBeLessThanOrEqual(maxAffordable);

        // Tight treasury check: qty respects m_min * p_base and spend ratio
        const tightTreasuryObs = makeNeutralOrisObs({
          orisGold: Math.floor((3 * pMin) / MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK),
        });
        tightTreasuryObs.orisStock[itemId] = Math.floor(buyThreshold) + 120;
        const tightBuy = policy.act(tightTreasuryObs);
        expect(tightBuy.type).toBe('market_maker_buy');
        expect(tightBuy.item).toBe(itemId);
        expect(tightBuy.qty!).toBeGreaterThanOrEqual(1);
        expect(tightBuy.qty!).toBeLessThanOrEqual(3);

        // Zero affordable budget => wait
        const brokeTreasuryObs = makeNeutralOrisObs({ orisGold: Math.max(0, pMin - 1) });
        brokeTreasuryObs.orisStock[itemId] = Math.floor(buyThreshold) + 120;
        expect(policy.act(brokeTreasuryObs)).toEqual({ type: 'wait' });

        // 2. 0 < S < 0.5 * S_ref => SELL intention from Oris stock, never exceeding stock
        const lowStock = 5;
        expect(lowStock).toBeLessThan(sellThreshold);
        const shortageObs = makeNeutralOrisObs();
        shortageObs.orisStock[itemId] = lowStock;
        const sellAction = policy.act(shortageObs);
        expect(sellAction.type).toBe('market_maker_sell');
        expect(sellAction.item).toBe(itemId);
        expect(Number.isSafeInteger(sellAction.qty)).toBe(true);
        expect(sellAction.qty!).toBeGreaterThanOrEqual(1);
        expect(sellAction.qty!).toBeLessThanOrEqual(lowStock);

        // 2b. S === 0 (< 0.5 * S_ref, but Oris has 0 stock) => must NOT sell from thin air
        const emptyObs = makeNeutralOrisObs();
        emptyObs.orisStock[itemId] = 0;
        expect(policy.act(emptyObs)).toEqual({ type: 'wait' });

        // 3. Inside [sell_trigger_ratio * S_ref, buy_trigger_ratio * S_ref] => wait
        for (const stock of [
          Math.ceil(sellThreshold),
          Math.round(sRef),
          Math.floor(buyThreshold),
        ]) {
          const neutralObs = makeNeutralOrisObs();
          neutralObs.orisStock[itemId] = stock;
          expect(policy.act(neutralObs)).toEqual({ type: 'wait' });
        }
      }
    });
  });

  describe('P1d: 20,000-tick multi-seed sweep across BuilderBot and LazyBot', () => {
    it(
      'never trades with player without a player command and keeps invariants, stock caps, and treasury non-negative across 5 seeds x 2 bots',
      () => {
        // 5 seeds across both bots: seeds 1 and 5 include initial surplus bread so both bots
        // actively load, sail to Oris, dock, and issue real SELL_AT_ORIS commands; seeds 2..4
        // use unmodified buildInitialState.
        const seedConfigs = [
          { seed: 1, surplusBread: 500 },
          { seed: 2, surplusBread: 0 },
          { seed: 3, surplusBread: 0 },
          { seed: 4, surplusBread: 0 },
          { seed: 5, surplusBread: 500 },
        ];
        const ticks = 20_000;
        const orisCap = getCityLevel(1).cap_per_good;
        const bots: { name: string; create: () => Policy }[] = [
          { name: 'builder', create: () => new BuilderBot() },
          { name: 'lazy', create: () => new LazyBot() },
        ];

        const portSalesByBot: Record<string, number> = { builder: 0, lazy: 0 };

        for (const botSpec of bots) {
          for (const { seed, surplusBread } of seedConfigs) {
            let state = buildInitialState(seed);
            if (surplusBread > 0) {
              state.player.inventory.banh_mi = surplusBread;
              state.invariantCheckpoint = snapshotBalances(state);
            }
            const bot = botSpec.create();

            for (let t = 0; t < ticks; t++) {
              const rawAction = bot.act(obsFromState(state));
              const isWait = (rawAction.type as string) === 'WAIT';
              const actions: Action[] = isWait
                ? []
                : [
                    {
                      type: rawAction.type,
                      item: rawAction.item,
                      qty: rawAction.qty,
                      buildingId: rawAction.buildingId,
                      tileX: rawAction.tileX,
                      tileY: rawAction.tileY,
                      npcId: rawAction.npcId,
                      amount: rawAction.amount,
                    },
                  ];

              const expectedCmdId = !isWait ? state.nextCommandId : undefined;
              const isPlayerOrisTradeCmd =
                !isWait &&
                (rawAction.type === 'SELL_AT_ORIS' || rawAction.type === 'BUY_AT_ORIS');

              const res = stepFullAndCapture(state, actions);
              state = res.state;

              expect(
                state.invariantViolations,
                `bot=${botSpec.name} seed=${seed} tick=${state.tick}`
              ).toEqual([]);

              // Treasury and Oris stock bounds every tick
              expect(
                state.city.gold,
                `bot=${botSpec.name} seed=${seed} tick=${state.tick}`
              ).toBeGreaterThanOrEqual(0);

              const orisInv = getOris(state).inventory;
              for (const item of BALANCE.items) {
                const qty = orisInv[item.id] || 0;
                expect(
                  qty,
                  `bot=${botSpec.name} seed=${seed} tick=${state.tick} item=${item.id}`
                ).toBeGreaterThanOrEqual(0);
                expect(
                  qty,
                  `bot=${botSpec.name} seed=${seed} tick=${state.tick} item=${item.id}`
                ).toBeLessThanOrEqual(orisCap);
              }

              // Gold ledger audit: zero market_maker trades with player; all port trades must have player commandId
              for (const entry of res.goldEntries) {
                expect(
                  entry.reason,
                  `bot=${botSpec.name} seed=${seed} tick=${state.tick} unexpected market_maker gold entry`
                ).not.toBe('market_maker_buy');
                expect(
                  entry.reason,
                  `bot=${botSpec.name} seed=${seed} tick=${state.tick} unexpected market_maker gold entry`
                ).not.toBe('market_maker_sell');

                const isPortTradeEntry =
                  entry.reason === 'port_sale' ||
                  entry.reason === 'port_buy' ||
                  entry.reason === 'port_purchase' ||
                  (entry.kind === 'internal_transfer' &&
                    ((entry.from === 'player' && entry.to === 'oris_treasury') ||
                      (entry.from === 'oris_treasury' && entry.to === 'player')));

                if (isPortTradeEntry) {
                  expect(
                    isPlayerOrisTradeCmd,
                    `bot=${botSpec.name} seed=${seed} tick=${state.tick} port trade without player command`
                  ).toBe(true);
                  expect(
                    entry.commandId,
                    `bot=${botSpec.name} seed=${seed} tick=${state.tick} missing commandId`
                  ).toBe(expectedCmdId);
                  if (entry.reason === 'port_sale') {
                    portSalesByBot[botSpec.name] += 1;
                  }
                }
              }

              // Item ledger audit: ship <-> oris transfers only when player sent SELL_AT_ORIS/BUY_AT_ORIS
              for (const entry of res.itemEntries) {
                const isShipOrisTransfer =
                  (entry.from === 'ship' && entry.to === 'oris') ||
                  (entry.from === 'oris' && entry.to === 'ship');
                if (isShipOrisTransfer) {
                  expect(
                    isPlayerOrisTradeCmd,
                    `bot=${botSpec.name} seed=${seed} tick=${state.tick} ship<->oris transfer without player command`
                  ).toBe(true);
                }
              }
            }
          }
        }

        expect(portSalesByBot.builder).toBeGreaterThan(0);
        expect(portSalesByBot.lazy).toBeGreaterThan(0);
      },
      300_000
    );
  });

  describe('P1e: full-game Trust audit across multiple days', () => {
    it('traces every trust change to its commandId/tick/delta/before->after and enforces per-event (20) and per-day (40) caps', () => {
      let state = newExtendedState(105);
      // Dock ship at Oris; store 100 go at home for Day 2 dumping loop.
      state.player.ship.atHome = false;
      state.player.ship.atOris = true;
      state.player.ship.x = BALANCE.ship.port_distance_ticks;
      state.player.ship.ticksToArrival = 0;
      state.player.ship.cargo.rum = 50;
      state.player.inventory.go = 100;
      state.player.gold = 1_000_000_000;
      state.city.gold = 1_000_000_000;
      getOris(state).trust = 10;

      // A 50-rum sale and 50-bread purchase each exceed the +20 event cap.
      const rumSRef = orisSRef('rum');
      getOris(state).inventory.rum = Math.round(rumSRef);
      state.orisPrices.rum = {
        item: 'rum',
        stock: getOris(state).inventory.rum,
        sRef: rumSRef,
        display: BALANCE.m_max * getItem('rum').p_base,
      };
      const breadSRef = orisSRef('banh_mi');
      state.orisPrices.banh_mi = {
        item: 'banh_mi',
        stock: getOris(state).inventory.banh_mi,
        sRef: breadSRef,
        display: BALANCE.m_max * getItem('banh_mi').p_base,
      };
      state.invariantCheckpoint = snapshotBalances(state);

      // Schedule commands by target tick (tick after step() increments state.tick).
      const schedule = new Map<number, Action[]>();
      const addCmd = (tick: number, action: Action) => {
        const list = schedule.get(tick) ?? [];
        list.push(action);
        schedule.set(tick, list);
      };

      // Day 0: two positive trades hit the +20/event cap and +40/day cap.
      // A third positive attempt is blocked; selling the buys back reverses the actual +40.
      addCmd(1, { id: 1001, type: 'SELL_AT_ORIS', item: 'rum', qty: 50 });
      addCmd(2, { id: 1002, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 50 });
      addCmd(3, { id: 1003, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 1 });
      addCmd(3, { id: 1004, type: 'BUY_AT_ORIS', item: 'go', qty: 1 });
      addCmd(4, { id: 1005, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 49 });
      addCmd(4, { id: 1006, type: 'SELL_AT_ORIS', item: 'go', qty: 1 });
      addCmd(5, { id: 1007, type: 'BUY_AT_ORIS', item: 'rum', qty: 50 });
      addCmd(6, { id: 1008, type: 'SEND_SHIP_HOME' });
      addCmd(306, { id: 1009, type: 'UNLOAD_SHIP', item: 'rum', qty: 50 });

      // Day 1 (ticks 3600..7199): no Oris interactions -> Day 2 boundary (tick 7200) triggers daily_forget.
      // The ship returned on tick 305 and was unloaded; load 50 go and sail to Oris (arrives tick 7500).
      addCmd(7200, { id: 1010, type: 'LOAD_SHIP', item: 'go', qty: 50 });
      addCmd(7201, { id: 1011, type: 'SEND_SHIP_TO_ORIS' });

      // Day 2 inside a single slippage window [7500, 7799]: sell 5x 50 go = 250 > sRef(216) to trigger dumping.
      addCmd(7501, { id: 1012, type: 'SELL_AT_ORIS', item: 'go', qty: 50 });
      addCmd(7502, { id: 1013, type: 'BUY_AT_ORIS', item: 'go', qty: 50 });
      addCmd(7503, { id: 1014, type: 'SELL_AT_ORIS', item: 'go', qty: 50 });
      addCmd(7504, { id: 1015, type: 'BUY_AT_ORIS', item: 'go', qty: 50 });
      addCmd(7505, { id: 1016, type: 'SELL_AT_ORIS', item: 'go', qty: 50 });
      addCmd(7506, { id: 1017, type: 'BUY_AT_ORIS', item: 'go', qty: 50 });
      addCmd(7507, { id: 1018, type: 'SELL_AT_ORIS', item: 'go', qty: 50 });
      addCmd(7508, { id: 1019, type: 'BUY_AT_ORIS', item: 'go', qty: 50 });
      addCmd(7509, { id: 1020, type: 'SELL_AT_ORIS', item: 'go', qty: 50 });

      const tradeTraceRe =
        /^Trust oris: cmd=(\d+) tick=(\d+) delta=(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)->(-?\d+(?:\.\d+)?) \((trade|dumping|trade_reversal)\)$/;
      const forgetTraceRe =
        /^Trust oris: tick=(\d+) (-?\d+(?:\.\d+)?)->(-?\d+(?:\.\d+)?) \(daily_forget\)$/;

      const dayMaxAllowance = new Map<number, number>();
      const dayAllowance = new Map<number, number>();
      const dayPositiveTrade = new Map<number, number>();
      const dayReversal = new Map<number, number>();
      const dayDumpingLoss = new Map<number, number>();
      const dayStartTrust = new Map<number, number>();
      let sawPerEventCap = false;
      let sawPerDayCapBlocked = false;
      let sawDailyForget = false;
      let sawDumping = false;
      let sawNormalTradeGain = false;
      let sawUncappedReversal = false;

      const totalTicks = 7600;
      for (let t = 1; t <= totalTicks; t++) {
        const actions = schedule.get(t) ?? [];
        const day = Math.floor(t / BALANCE.day_ticks);
        const prevTrust = getOris(state).trust;
        const prevLastInteractionTick = getOris(state).lastInteractionTick;
        const prevEventLogLen = state.eventLog.length;
        if (!dayAllowance.has(day)) {
          dayAllowance.set(day, 0);
          dayPositiveTrade.set(day, 0);
          dayReversal.set(day, 0);
          dayDumpingLoss.set(day, 0);
          dayStartTrust.set(day, prevTrust);
        }

        const res = stepFullAndCapture(state, actions);
        state = res.state;

        expect(state.invariantViolations).toEqual([]);

        const curTrust = getOris(state).trust;
        const trustEvents = res.events.filter((ev) => ev.startsWith('Trust oris:'));
        const newEventLogTrust = state.eventLog
          .slice(prevEventLogLen)
          .filter((ev) => ev.startsWith('Trust oris:'));
        expect(newEventLogTrust).toEqual(trustEvents);

        const submittedTradeCmdIds = new Set(
          actions
            .filter((a) => a.type === 'SELL_AT_ORIS' || a.type === 'BUY_AT_ORIS')
            .map((a) => a.id)
        );

        if (curTrust === prevTrust && trustEvents.length === 0) {
          expect(trustEvents).toEqual([]);
          if (t === 3) {
            // Third positive trade executes, but the live daily allowance is exhausted.
            expect(res.goldEntries.some((e) => e.reason === 'port_buy' && e.commandId === 1004)).toBe(true);
            sawPerDayCapBlocked = true;
          }
          expect(state.trustDayChange.oris || 0).toBe(dayAllowance.get(day));
          continue;
        }

        expect(trustEvents.length).toBeGreaterThan(0);
        let tracedTrust = prevTrust;
        for (const trace of trustEvents) {
          const tradeMatch = trace.match(tradeTraceRe);
          const forgetMatch = trace.match(forgetTraceRe);
          expect(tradeMatch || forgetMatch, `Unrecognized trust trace: ${trace}`).not.toBeNull();

          if (tradeMatch) {
            const cmdId = Number(tradeMatch[1]);
            const traceTick = Number(tradeMatch[2]);
            const delta = Number(tradeMatch[3]);
            const before = Number(tradeMatch[4]);
            const after = Number(tradeMatch[5]);
            const reason = tradeMatch[6];

            expect(submittedTradeCmdIds.has(cmdId)).toBe(true);
            expect(
              res.goldEntries.some(
                (e) => (e.reason === 'port_sale' || e.reason === 'port_buy') && e.commandId === cmdId
              )
            ).toBe(true);
            expect(traceTick).toBe(t);
            expect(before).toBe(tracedTrust);
            expect(after - before).toBeCloseTo(delta, 6);

            let allowance = dayAllowance.get(day)!;
            if (reason === 'trade') {
              expect(delta).toBeGreaterThan(0);
              expect(Math.abs(delta)).toBeLessThanOrEqual(BALANCE.trust.cap_per_event);
              dayPositiveTrade.set(day, dayPositiveTrade.get(day)! + delta);
              allowance += delta;
              if (Math.abs(delta) === BALANCE.trust.cap_per_event) sawPerEventCap = true;
              if (delta < BALANCE.trust.cap_per_event) sawNormalTradeGain = true;
            } else if (reason === 'dumping') {
              expect(delta).toBeLessThan(0);
              expect(Math.abs(delta)).toBeLessThanOrEqual(BALANCE.trust.cap_per_event);
              dayDumpingLoss.set(day, dayDumpingLoss.get(day)! + Math.abs(delta));
              allowance += Math.abs(delta);
              sawDumping = true;
            } else {
              expect(reason).toBe('trade_reversal');
              expect(delta).toBeLessThan(0);
              const reversed = Math.abs(delta);
              expect(reversed).toBeLessThanOrEqual(dayPositiveTrade.get(day)!);
              dayReversal.set(day, dayReversal.get(day)! + reversed);
              expect(dayReversal.get(day)).toBeLessThanOrEqual(dayPositiveTrade.get(day)!);
              expect(after).toBeGreaterThanOrEqual(
                dayStartTrust.get(day)! - dayDumpingLoss.get(day)!
              );
              expect(allowance).toBeGreaterThanOrEqual(reversed);
              allowance -= reversed;
              if (reversed > BALANCE.trust.cap_per_event) sawUncappedReversal = true;
            }

            expect(allowance).toBeGreaterThanOrEqual(0);
            expect(allowance).toBeLessThanOrEqual(BALANCE.trust.cap_per_day_per_npc);
            dayAllowance.set(day, allowance);
            dayMaxAllowance.set(day, Math.max(dayMaxAllowance.get(day) ?? 0, allowance));
            tracedTrust = after;
          } else if (forgetMatch) {
            const traceTick = Number(forgetMatch[1]);
            const before = Number(forgetMatch[2]);
            const after = Number(forgetMatch[3]);

            expect(traceTick).toBe(t);
            expect(t % BALANCE.day_ticks).toBe(0);
            expect(t - prevLastInteractionTick).toBeGreaterThanOrEqual(
              BALANCE.trust.decay_if_no_interaction_days * BALANCE.day_ticks
            );
            expect(before).toBe(tracedTrust);
            expect(after).toBe(curTrust);
            dayStartTrust.set(day, after);
            sawDailyForget = true;
            tracedTrust = after;
          }
        }
        expect(tracedTrust).toBe(curTrust);
        expect(state.trustDayChange.oris || 0).toBe(dayAllowance.get(day));
      }

      expect(sawPerEventCap).toBe(true);
      expect(dayMaxAllowance.get(0)).toBe(BALANCE.trust.cap_per_day_per_npc);
      expect(sawPerDayCapBlocked).toBe(true);
      expect(sawDailyForget).toBe(true);
      expect(sawNormalTradeGain).toBe(true);
      expect(sawDumping).toBe(true);
      expect(sawUncappedReversal).toBe(true);
      expect(state.city.dumpCount).toBeGreaterThanOrEqual(1);
    }, 60_000);
  });
});
