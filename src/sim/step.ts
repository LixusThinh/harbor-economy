// src/sim/step.ts
// Main step function: newState = step(state, actions).
// Pure function, no side effects.
//
// TICK ORDER (chốt, ghi trong docs/DECISIONS.md):
//  1. Reset new-day trust and slippage windows, then receive player/NPC actions
//  2. Production (all buildings)
//  3. Ship movement / port arrival
//  4. Wages + consumption + faucet (economic step)
//  5. Oris market maker + cập nhật giá P_display
//  6. Bộ đếm dân / tăng cấp
//  7. "Quên" trust khi qua ngày
//  8. Metrics + invariant (T2)
//
// All conserved mutations (gold/inventory/cargo/remainders) go through the
// Ledger (src/sim/ledger.ts). Event code receives a ReadonlyState so direct
// assignment to conserved fields is a compile error.

import {
  ensureStateDefaults,
  type ExtendedState,
  type Action,
  type ReadonlyState,
  type ItemId,
  type PriceState,
} from './state';
import type { BuildingDef } from './balance';
import { BALANCE, getItem, getBuilding, getCityLevel, getTrustBand } from './balance';
import { GOLD_SCALE, toMg } from './money';
import { isValidPrice, priceTarget, smoothPrice } from './market';
import { buyPrice, sellPrice } from './trade';
import {
  getDemand,
  getHouseholdConsumables,
  getLevelForPop,
  tickPopulation,
} from './population';
import {
  applyTrustChange,
  applyDailyForget,
  getNetTradeValueMg,
  getTradeTrustTarget,
} from './trust';
import { Ledger } from './ledger';
import { checkInvariants, snapshotBalances } from './invariants';
import {
  buildOrisObservation,
  getOrisPolicy,
} from './npc/oris';

const TRUST_GAIN_SCALE = 1_000_000;

function getOrisPop(): number {
  return getCityLevel(1).pop;
}

function addTrustDayChange(dayChange: number, delta: number): number {
  const updatedCenti = Math.round(dayChange * 100) + Math.abs(Math.round(delta * 100));
  return updatedCenti / 100;
}

export interface StepResult {
  state: ExtendedState;
  ledger: Ledger;
  events: string[];
}

/** Per-tick working set shared by the eight steps. */
export interface StepContext {
  /** Readonly view of the state being mutated this tick (tick already incremented). */
  state: ReadonlyState;
  /** Commands received for this tick (applied by step 1). */
  actions: Action[];
  ledger: Ledger;
  events: string[];
  /** Values produced by an earlier step in the same tick and read by a later one. */
  scratch: {
    /** Raw input before JSON cloning can coerce a corrupt nonfinite price to null. */
    previousPrices: Readonly<Record<ItemId, PriceState>>;
    previousOrisPrices: Readonly<Record<ItemId, PriceState>>;
    /** Oris buy-price trust modifier sampled before this tick's commands. */
    orisTrustPriceModifier: number;
    /** Set by step 4 (consumption), read by step 6 (population counters). */
    satisfied: boolean;
  };
}

export type StepFn = (ctx: StepContext) => void;

/**
 * The eight tick steps, in the order fixed by docs/DECISIONS.md §1.
 */
export const DEFAULT_STEPS: readonly StepFn[] = [
  applyCommands, // step 1
  runProduction, // step 2
  runShipping, // step 3
  runConsumptionAndFaucet, // step 4
  runMarketMakerAndPrices, // step 5
  runPopulationCounters, // step 6
  runTrustDailyForget, // step 7
  runMetricsAndInvariants, // step 8
];

export function step(
  state: ExtendedState,
  actions: Action[],
  steps: readonly StepFn[] = DEFAULT_STEPS
): StepResult {
  const events: string[] = [];

  // Deep copy state for immutability.
  const s = cloneState(state);
  ensureStateDefaults(s);
  s.tick += 1;

  const ledger = new Ledger(s);
  const oris = s.npcs.find((npc) => npc.id === 'oris');

  const ctx: StepContext = {
    state: s,
    actions,
    ledger,
    events,
    scratch: {
      satisfied: true,
      previousPrices: state.prices,
      previousOrisPrices: state.orisPrices,
      orisTrustPriceModifier: getTrustBand(oris?.trust ?? BALANCE.trust.start)?.price_modifier ?? 0,
    },
  };

  for (const runStep of steps) {
    runStep(ctx);
  }

  return { state: s, ledger, events };
}

// ================================================================
// STEP 1: Nhận hành động người chơi/NPC
// ================================================================
function applyCommands(ctx: StepContext): void {
  const gameDay = Math.floor(ctx.state.tick / BALANCE.day_ticks);
  if (gameDay !== ctx.state.lastDay) {
    ctx.state.trustDayChange = {} as Record<string, number>;
    const gainUnits = Math.round(BALANCE.trust.trade_gain_per_100_gold * TRUST_GAIN_SCALE);
    const denom = GOLD_SCALE * TRUST_GAIN_SCALE;
    const dailyValueMg = getNetTradeValueMg(
      Object.values(ctx.state.trustTradeVolume.oris ?? {})
    );
    const tradeCarry = getTradeTrustTarget(
      dailyValueMg,
      ctx.state.trustTradeCarry.oris || 0,
      gainUnits,
      denom
    );
    ctx.state.trustTradeCarry.oris = tradeCarry.carry;
    ctx.state.trustTradeVolume = { oris: {} };
    ctx.state.trustTradeDesired = { oris: 0 };
    ctx.state.trustTradeGranted = { oris: 0 };
  }
  if (ctx.state.tick % BALANCE.slippage_window_ticks === 0) {
    for (const key of Object.keys(ctx.state.slippageWindow)) {
      ctx.state.slippageWindow[key] = 0;
    }
  }
  const pending: ExtendedState['commandQueue'] = [];
  for (const entry of ctx.state.commandQueue) {
    if (entry.tick <= ctx.state.tick - 1) {
      for (const action of entry.actions) {
        const id = action.id ?? ctx.state.nextCommandId++;
        if (ctx.state.appliedCommandIds[id]) {
          ctx.events.push(`Bo qua lenh trung id ${id} o tick ${ctx.state.tick}`);
          continue;
        }
        ctx.state.appliedCommandIds[id] = 1;
        applyAction(ctx, action, id);
      }
    } else {
      pending.push(entry);
    }
  }
  ctx.state.commandQueue = pending;

  for (const action of ctx.actions) {
    const id = action.id ?? ctx.state.nextCommandId++;
    if (ctx.state.appliedCommandIds[id]) {
      ctx.events.push(`Bo qua lenh trung id ${id} o tick ${ctx.state.tick}`);
      continue;
    }
    ctx.state.appliedCommandIds[id] = 1;
    applyAction(ctx, action, id);
  }
}

// ================================================================
// STEP 2: Sản xuất (tất cả công trình)
// ================================================================
function runProduction(ctx: StepContext): void {
  const s = ctx.state;

  // Phân phối workerCount của người chơi cho các công trình (đến worker_slots)
  distributeWorkers(s);

  for (const building of s.player.buildings) {
    const def = getBuilding(building.id);
    const workers = building.workerCount;

    if (workers <= 0) continue;

    // R1: progress only accrues when every input is available AND workers > 0.
    if (def.inputs.length > 0 && !hasAllInputs(s, def)) continue;

    // R11: a full silo must not keep priming the building.
    if (outputWouldExceedCap(s, def)) continue;

    const progressPerTick = workers / (def.cycle_ticks * def.worker_slots);
    building.progress += progressPerTick;

    while (building.progress >= 1) {
      // Re-check inputs before each completed cycle (a cycle may exhaust them).
      if (def.inputs.length > 0 && !hasAllInputs(s, def)) break;
      // R11: never complete a cycle that would push output over cap.
      if (outputWouldExceedCap(s, def)) break;

      if (def.inputs.length > 0) {
        for (const inp of def.inputs) {
          ctx.ledger.consume(s.tick, 'player', inp.item, inp.qty, 'transformation');
        }
        ctx.ledger.produce(s.tick, 'player', def.output, def.output_qty, 'transformation');
      } else {
        ctx.ledger.produce(s.tick, 'player', def.output, def.output_qty, 'production');
      }
      building.progress -= 1;
    }
  }
}

// ================================================================
// STEP 3: Tàu di chuyển / cập cảng
// ================================================================
function runShipping(ctx: StepContext): void {
  const s = ctx.state;
  const ship = s.player.ship;
  if (ship.ticksToArrival > 0) {
    ship.ticksToArrival -= 1;
    if (ship.ticksToArrival === 0) {
      // x is still the departure dock while in transit: 0 means outbound to Oris.
      // (atHome/atOris are both false at sea, so they cannot say the direction.)
      if (ship.x === 0) {
        ship.atHome = false;
        ship.atOris = true;
        ship.x = BALANCE.ship.port_distance_ticks;
        ctx.events.push(`Tau den Oris o tick ${s.tick}`);
      } else {
        ship.atHome = true;
        ship.atOris = false;
        ship.x = 0;
        ctx.events.push(`Tau den nha o tick ${s.tick}`);
      }
    }
  }
}

// ================================================================
// STEP 4: Lương worker + tiêu thụ + faucet (bước kinh tế)
// ================================================================
function runConsumptionAndFaucet(ctx: StepContext): void {
  const s = ctx.state;

  payWages(ctx);

  const pop = s.city.population;
  let satisfied = true;
  for (const itemId of getHouseholdConsumables(s.city.level)) {
    const d = getDemand(itemId, pop);
    const stock = s.player.inventory[itemId] || 0;
    if (stock >= d) {
      const item = getItem(itemId);
      const demandTenths = Math.round(item.demand_baseline * 10);
      ctx.ledger.consumeStream(s.tick, 'player', itemId, demandTenths, pop, 'consumption');
      const rawTenthsMg = computeFaucetTenthsMg(itemId, pop);
      ctx.ledger.faucetStream(s.tick, 'player', itemId, rawTenthsMg, 'consumer_payment');
    } else {
      satisfied = false;
    }
  }

  const orisInventory = s.npcs.find((npc) => npc.id === 'oris')!.inventory;
  const orisPop = getOrisPop();
  const orisBread = orisInventory.banh_mi || 0;
  const orisBreadDemand = getDemand('banh_mi', orisPop);
  if (orisBread >= orisBreadDemand) {
    const demandTenths = Math.round(getItem('banh_mi').demand_baseline * 10);
    ctx.ledger.consumeStream(s.tick, 'oris', 'banh_mi', demandTenths, orisPop, 'consumption');
  }

  // Step 6 needs this tick's satisfaction.
  ctx.scratch.satisfied = satisfied;
}

/**
 * Worker wage (owner ruling R9): one aggregated sink per tick, amount
 * n_worker × wage_per_worker_per_tick. If gold can't cover it, pay the largest
 * affordable number of workers and lay off the rest (last-hired-first, which is
 * a plain count decrement here). Gold never goes negative.
 */
function payWages(ctx: StepContext): void {
  const s = ctx.state;
  const wage = BALANCE.wage_per_worker_per_tick;
  const n = s.player.workerCount;
  if (n <= 0 || wage <= 0) return;

  const due = n * wage;
  const available = s.player.gold;
  if (available >= due) {
    ctx.ledger.sink(s.tick, 'player', due, 'wage');
    return;
  }

  const affordableWorkers = Math.floor(available / wage);
  if (affordableWorkers > 0) {
    ctx.ledger.sink(s.tick, 'player', affordableWorkers * wage, 'wage');
  }
  const layoffs = n - affordableWorkers;
  s.player.workerCount = affordableWorkers;
  // Re-balance the building assignment so step 8 sees workerCount == Σ building
  // workers even on the same tick the layoff happens (worker_assignment invariant).
  distributeWorkers(s);
  for (let i = 0; i < layoffs; i++) {
    ctx.events.push(`Sa thai worker o tick ${s.tick} (khong du luong)`);
  }
}

// ================================================================
// STEP 5: Oris market maker + Cập nhật giá P_display
// ================================================================
function runMarketMakerAndPrices(ctx: StepContext): void {
  const s = ctx.state;
  runOrisMarketMaker(ctx);

  for (const item of BALANCE.items) {
    const itemId = item.id;
    const sRef = item.demand_baseline > 0
      ? getDemand(itemId, s.city.population) * BALANCE.day_ticks
      : item.default_sref;

    const stock = s.player.inventory[itemId] || 0;
    const target = priceTarget(item.p_base, stock, sRef);

    let existing = s.prices[itemId];
    if (!existing) {
      existing = {
        item: itemId,
        stock,
        sRef,
        display: item.p_base,
      };
      s.prices[itemId] = existing;
    }
    existing.stock = stock;
    existing.sRef = sRef;
    // The invariant reports corrupt raw input. Keep the computed display usable.
    const previous = isValidPrice(existing.display) ? existing.display : item.p_base;
    existing.display = smoothPrice(previous, target);

    const orisSRef = item.demand_baseline > 0
      ? getDemand(itemId, getOrisPop()) * BALANCE.day_ticks
      : item.default_sref;
    const orisStock = s.npcs.find((npc) => npc.id === 'oris')!.inventory[itemId] || 0;
    const orisTarget = priceTarget(item.p_base, orisStock, orisSRef);
    let orisExisting = s.orisPrices[itemId];
    if (!orisExisting) {
      orisExisting = { item: itemId, stock: orisStock, sRef: orisSRef, display: item.p_base };
      s.orisPrices[itemId] = orisExisting;
    }
    orisExisting.stock = orisStock;
    orisExisting.sRef = orisSRef;
    const previousOris = isValidPrice(orisExisting.display) ? orisExisting.display : item.p_base;
    orisExisting.display = smoothPrice(previousOris, orisTarget);
  }
}

function runOrisMarketMaker(ctx: StepContext): void {
  const s = ctx.state;
  const obs = buildOrisObservation(s);
  const action = getOrisPolicy().act(obs);
  if (action.type === 'wait') return;
  const itemId = action.item;
  const requested = action.qty;
  if ((action.type !== 'market_maker_buy' && action.type !== 'market_maker_sell') ||
      !itemId || !Number.isSafeInteger(requested) || requested! <= 0 ||
      !BALANCE.consumable_items.includes(itemId)) {
    ctx.events.push(`Tu choi market maker action khong hop le o tick ${s.tick}`);
    return;
  }
  // Interim ruling (docs/GDD_ISSUES.md — "Đối tác giao dịch của market maker chưa định nghĩa"):
  // GDD §4.5 defines no counterparty for market-maker trades, R6 forbids creating goods/gold
  // from thin air, and owner decision forbids unsolicited trades with the player, ship, or
  // player inventory. Market maker does not initiate autonomous transfers; its role is limited
  // to (i) returning §4.5 intent from DefaultOrisPolicy for observation/logging (T6) and
  // (ii) floor/ceiling pricing applied to explicit player commands (SELL_AT_ORIS, BUY_AT_ORIS).
}

// ================================================================
// STEP 6: Bộ đếm dân / tăng cấp
// ================================================================
function runPopulationCounters(ctx: StepContext): void {
  const s = ctx.state;
  const popResult = tickPopulation(
    s.city.population,
    s.city.level,
    ctx.scratch.satisfied,
    s.city.popSatisfiedTicks ?? 0,
    s.city.popShortageTicks ?? 0
  );
  s.city.population = popResult.newPop;
  s.city.popSatisfiedTicks = popResult.consecutiveSatisfied;
  s.city.popShortageTicks = popResult.consecutiveShortage;
  const newLevel = getLevelForPop(s.city.population);
  if (newLevel !== s.city.level) {
    const direction = newLevel > s.city.level ? 'tang' : 'giam';
    s.city.level = newLevel;
    ctx.events.push(`Thanh pho ${direction} cap ${s.city.level} o tick ${s.tick}`);
  }
  if (popResult.change) {
    s.city.populationChanges.push({
      tick: s.tick,
      entity: 'city',
      ...popResult.change,
    });
  }
}

// ================================================================
// STEP 7: Trust "quên" khi qua ngày
// ================================================================
function runTrustDailyForget(ctx: StepContext): void {
  const s = ctx.state;
  const day = Math.floor(s.tick / BALANCE.day_ticks);
  if (day !== s.lastDay) {
    const taxGoldPerPop = BALANCE.tax.resident_per_day_per_pop / GOLD_SCALE;
    const residentTaxMg = Math.round(getOrisPop() * toMg(taxGoldPerPop));
    if (residentTaxMg > 0) {
      ctx.ledger.faucet(s.tick, 'oris_treasury', residentTaxMg, 'resident_tax');
    }
    for (const npc of s.npcs) {
      if (s.tick - npc.lastInteractionTick >=
          BALANCE.trust.decay_if_no_interaction_days * BALANCE.day_ticks) {
        const oldTrust = npc.trust;
        npc.trust = applyDailyForget(npc.trust);
        if (npc.trust !== oldTrust) {
          const message = `Trust ${npc.id}: tick=${s.tick} ${oldTrust}->${npc.trust} (daily_forget)`;
          s.eventLog.push(message);
          ctx.events.push(message);
        }
      }
    }
    s.lastDay = day;
    ctx.events.push(`Ngay moi ${day} o tick ${s.tick}`);
  }
}

// ================================================================
// STEP 8: Metrics + invariant (T2)
// ================================================================
function runMetricsAndInvariants(ctx: StepContext): void {
  const s = ctx.state;
  if (s.invariantPeriod <= 0) return;
  if (s.tick % s.invariantPeriod !== 0) return;

  const checkpoint = s.invariantCheckpoint;
  const start = checkpoint.tick === undefined
    ? { ...checkpoint, tick: Math.max(0, s.tick - s.invariantPeriod) }
    : checkpoint;
  const end = snapshotBalances(s);
  const violations = checkInvariants({
    seed: s.seed,
    tick: s.tick,
    start,
    end,
    itemEntries: s.ledger.items,
    goldEntries: s.ledger.gold,
    cityLevel: s.city.level,
    populationChanges: s.city.populationChanges,
    shipCapacity: s.player.ship.capacity,
    buildings: s.player.buildings.map((b) => ({ id: b.id, workerCount: b.workerCount })),
    playerWorkerCount: s.player.workerCount,
    prices: s.prices,
    previousPrices: ctx.scratch.previousPrices,
    orisPrices: s.orisPrices,
    previousOrisPrices: ctx.scratch.previousOrisPrices,
  });
  if (violations.length > 0) {
    for (const v of violations) s.invariantViolations.push(v);
  }
  // Reset checkpoint + accumulator after the check (deterministic cadence).
  s.invariantCheckpoint = end;
  ctx.ledger.clearEntries();
}

/**
 * Pure helper: integer tenths-of-mg faucet stream for one item. Throws (rather
 * than silently rounding) on any input that would produce a fractional mg amount.
 */
export function faucetTenthsMg(
  pBaseMg: number,
  demandBaseline: number,
  pop: number,
  k: number
): number {
  if (!Number.isInteger(pBaseMg) || pBaseMg % GOLD_SCALE !== 0) {
    throw new Error(`faucetTenthsMg: pBaseMg ${pBaseMg} is not a whole number of gold`);
  }
  const demandTenths = demandBaseline * 10;
  if (!Number.isInteger(demandTenths)) {
    throw new Error(
      `faucetTenthsMg: demandBaseline ${demandBaseline} has more than 1 decimal`
    );
  }
  const raw = pop * demandTenths * (pBaseMg / GOLD_SCALE) * k;
  if (!Number.isInteger(raw)) {
    throw new Error(`faucetTenthsMg: raw stream ${raw} is not an integer tenths-of-mg`);
  }
  return raw;
}

/** Integer tenths-of-mg faucet stream for consumer payment of `itemId` at `pop`. */
export function computeFaucetTenthsMg(itemId: ItemId, pop: number): number {
  const item = getItem(itemId);
  const k = BALANCE.cash_flow.faucet.consumer_payment.k;
  return faucetTenthsMg(item.p_base, item.demand_baseline, pop, k);
}

function hasAllInputs(s: ReadonlyState, def: BuildingDef): boolean {
  for (const inp of def.inputs) {
    if ((s.player.inventory[inp.item] || 0) < inp.qty) return false;
  }
  return true;
}

/** R11: true if producing one cycle of `def.output` would exceed cap_per_good. */
function outputWouldExceedCap(s: ReadonlyState, def: BuildingDef): boolean {
  const cap = getCityLevel(s.city.level).cap_per_good;
  const current = s.player.inventory[def.output] || 0;
  return current + def.output_qty > cap;
}

function distributeWorkers(s: ReadonlyState): void {
  const buildings = s.player.buildings;
  // Reset every building to zero first so a fire / layoff cannot leave stale
  // assignments producing with workers the player no longer has.
  for (const b of buildings) b.workerCount = 0;
  if (buildings.length === 0) return;

  let remaining = s.player.workerCount;

  // Lượt 1: cấp 1 worker cho mỗi công trình (đến worker_slots)
  for (const b of buildings) {
    if (remaining <= 0) break;
    const def = getBuilding(b.id);
    const assign = Math.min(1, def.worker_slots, remaining);
    b.workerCount = assign;
    remaining -= assign;
  }

  // Lượt 2: cấp thêm worker cho công trình còn chỗ
  for (const b of buildings) {
    if (remaining <= 0) break;
    const def = getBuilding(b.id);
    const current = b.workerCount;
    const canTakeMore = def.worker_slots - current;
    if (canTakeMore > 0) {
      const assign = Math.min(canTakeMore, remaining);
      b.workerCount = current + assign;
      remaining -= assign;
    }
  }
}

function applyAction(ctx: StepContext, action: Action, commandId: number): void {
  const s = ctx.state;
  const ledger = ctx.ledger;
  const events = ctx.events;

  switch (action.type) {
    case 'BUILD': {
      const def = getBuilding(action.buildingId!);
      if (s.player.gold >= def.build_cost) {
        ledger.sink(s.tick, 'player', def.build_cost, 'build_cost', commandId);
        s.player.buildings.push({
          id: def.id,
          tileX: action.tileX ?? 0,
          tileY: action.tileY ?? 0,
          progress: 0,
          workerCount: 0,
        });
        events.push(`Xay ${def.name} o tick ${s.tick}`);
      }
      break;
    }
    case 'HIRE_WORKER': {
      const wage = BALANCE.wage_per_worker_per_tick;
      const required = (s.player.workerCount + 1) * wage;
      if (s.player.gold >= required) {
        s.player.workerCount += 1;
      } else {
        const msg = `Tu choi thue worker o tick ${s.tick}: khong du vang (can ${required} mg)`;
        s.eventLog.push(msg);
        events.push(msg);
      }
      break;
    }
    case 'FIRE_WORKER': {
      if (s.player.workerCount > 0) {
        s.player.workerCount -= 1;
      }
      break;
    }
    case 'LOAD_SHIP': {
      if (!s.player.ship.atHome || s.player.ship.ticksToArrival !== 0) {
        const msg = `Tu choi LOAD_SHIP o tick ${s.tick}: tau khong o cang nha`;
        s.eventLog.push(msg);
        events.push(msg);
        break;
      }
      const item = action.item!;
      const qty = action.qty!;
      if ((s.player.inventory[item] || 0) >= qty && shipFreeSpace(s.player.ship) >= qty) {
        ledger.transferItem(s.tick, item, 'player', 'ship', qty);
      }
      break;
    }
    case 'UNLOAD_SHIP': {
      if (!s.player.ship.atHome || s.player.ship.ticksToArrival !== 0) {
        const msg = `Tu choi UNLOAD_SHIP o tick ${s.tick}: tau khong o cang nha`;
        s.eventLog.push(msg);
        events.push(msg);
        break;
      }
      const cap = getCityLevel(s.city.level).cap_per_good;
      for (const [item, qty] of Object.entries(s.player.ship.cargo) as [ItemId, number][]) {
        if (qty <= 0) continue;
        const free = cap - (s.player.inventory[item] || 0);
        const toMove = Math.min(qty, free);
        if (toMove > 0) {
          ledger.transferItem(s.tick, item, 'ship', 'player', toMove);
        }
      }
      break;
    }
    case 'SELL_AT_ORIS':
    case 'BUY_AT_ORIS':
      applyOrisTrade(ctx, action, commandId);
      break;
    case 'SEND_SHIP_TO_ORIS': {
      const ship = s.player.ship;
      if (ship.atHome && ship.ticksToArrival === 0) {
        ship.ticksToArrival = BALANCE.ship.port_distance_ticks;
        ship.atHome = false;
      }
      break;
    }
    case 'SEND_SHIP_HOME': {
      const ship = s.player.ship;
      if (ship.atOris && ship.ticksToArrival === 0) {
        ship.ticksToArrival = BALANCE.ship.port_distance_ticks;
        ship.atOris = false;
      }
      break;
    }
    case 'GIFT': {
      applyGift(ctx, action, commandId);
      break;
    }
    case 'REPAY_LOAN':
    case 'TAKE_LOAN':
      break;
  }
}

function applyGift(ctx: StepContext, action: Action, commandId: number): void {
  const s = ctx.state;
  const reject = (reason: string): void => {
    const message = `Tu choi GIFT o tick ${s.tick}: ${reason}`;
    s.eventLog.push(message);
    ctx.events.push(message);
  };
  const npc = s.npcs.find((candidate) => candidate.id === action.npcId);
  if (!npc) {
    reject('khong tim thay NPC');
    return;
  }
  const item = action.item;
  if (!item || !BALANCE.items.some((definition) => definition.id === item)) {
    reject('mat hang khong hop le');
    return;
  }
  const qty = action.qty;
  if (!Number.isSafeInteger(qty) || qty! <= 0) {
    reject('so luong khong hop le');
    return;
  }
  if (npc.id !== 'oris') {
    reject('khong co tai khoan kho hang duoc ho tro');
    return;
  }
  if ((s.player.inventory[item] || 0) < qty!) {
    reject('khong du hang trong kho nguoi choi');
    return;
  }
  if ((npc.inventory[item] || 0) + qty! > getCityLevel(1).cap_per_good) {
    reject('kho NPC da day');
    return;
  }
  const gameDay = Math.floor(s.tick / BALANCE.day_ticks);
  if (s.giftedNpcDay[npc.id] === gameDay) {
    reject('NPC da nhan qua trong ngay game nay');
    return;
  }

  ctx.ledger.transferItem(s.tick, item, 'player', 'oris', qty!);
  const dayChange = s.trustDayChange[npc.id] || 0;
  const result = applyTrustChange(
    npc.id,
    npc.trust,
    BALANCE.trust.gift,
    dayChange
  );
  npc.trust = result.newTrust;
  npc.lastInteractionTick = s.tick;
  s.trustDayChange[npc.id] = addTrustDayChange(dayChange, result.delta);
  s.giftedNpcDay[npc.id] = gameDay;

  const giftMessage = `Gift ${npc.id}: cmd=${commandId} tick=${s.tick} item=${item} qty=${qty}`;
  s.eventLog.push(giftMessage);
  ctx.events.push(giftMessage);
  if (result.delta !== 0) {
    const trustMessage = `Trust ${npc.id}: cmd=${commandId} tick=${s.tick} delta=${result.delta} ${result.oldTrust}->${result.newTrust} (gift)`;
    s.eventLog.push(trustMessage);
    ctx.events.push(trustMessage);
  }
}

function applyOrisTrade(ctx: StepContext, action: Action, commandId: number): void {
  const s = ctx.state;
  const ship = s.player.ship;
  const item = action.item;
  const requested = action.qty;
  const isSell = action.type === 'SELL_AT_ORIS';
  const verb = isSell ? 'SELL_AT_ORIS' : 'BUY_AT_ORIS';
  const reject = (reason: string): void => {
    const message = `Tu choi ${verb} o tick ${s.tick}: ${reason}`;
    s.eventLog.push(message);
    ctx.events.push(message);
  };
  if (!ship.atOris || ship.ticksToArrival !== 0) {
    reject('tau khong o Oris');
    return;
  }
  if (!item || !Number.isSafeInteger(requested) || requested! <= 0) {
    reject('so luong khong hop le');
    return;
  }
  const itemDef = getItem(item);
  const orisInventory = s.npcs.find((npc) => npc.id === 'oris')?.inventory;
  if (!orisInventory) {
    reject('khong tim thay kho Oris');
    return;
  }
  const sRef = itemDef.demand_baseline > 0
    ? getDemand(item, getOrisPop()) * BALANCE.day_ticks
    : itemDef.default_sref;
  const display = s.orisPrices[item]?.display ?? itemDef.p_base;
  const key = isSell ? `oris:${item}` : `oris:${item}:buy`;
  const qBefore = s.slippageWindow[key] || 0;
  const trustNpc = s.npcs.find((npc) => npc.id === 'oris');
  if (!trustNpc) {
    reject('khong tim thay trust Oris');
    return;
  }
  if (!isSell && getTrustBand(trustNpc.trust)?.no_sell_any_port === true) {
    reject('trust band no_sell_any_port');
    return;
  }
  const trustModifier = isSell ? 0 : ctx.scratch.orisTrustPriceModifier;
  const portContext = {
    port: 'oris' as const,
    item,
    stock: orisInventory[item] || 0,
    sRef,
    display,
  };

  let maxQty = isSell
    ? Math.min(
      requested!,
      ship.cargo[item] || 0,
      getCityLevel(1).cap_per_good - (orisInventory[item] || 0)
    )
    : Math.min(
      requested!,
      orisInventory[item] || 0,
      shipFreeSpace(ship)
    );
  const amountFor = (qty: number): number => {
    return isSell
      ? sellPrice(portContext, qty, qBefore).total
      : buyPrice(portContext, qty, qBefore, trustModifier).total;
  };

  // Find the greatest fill whose complete-order cumulative price is affordable.
  const budget = isSell ? s.city.gold : s.player.gold;
  let low = 0;
  let high = Math.max(0, maxQty);
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (amountFor(middle) <= budget) low = middle;
    else high = middle - 1;
  }
  maxQty = low;
  if (maxQty <= 0) {
    const message = `Partial ${verb} o tick ${s.tick}: 0/${requested} ${item}`;
    s.eventLog.push(message);
    ctx.events.push(message);
    return;
  }

  const amountMg = amountFor(maxQty);
  ctx.ledger.transferItem(
    s.tick,
    item,
    isSell ? 'ship' : 'oris',
    isSell ? 'oris' : 'ship',
    maxQty
  );
  ctx.ledger.internalTransfer(
    s.tick,
    isSell ? 'oris_treasury' : 'player',
    isSell ? 'player' : 'oris_treasury',
    amountMg,
    isSell ? 'port_sale' : 'port_buy',
    commandId,
    item
  );
  s.slippageWindow[key] = qBefore + maxQty;
  if (isSell) s.player.portSaleRevenue += amountMg;
  else s.player.portBuySpend += amountMg;

  const dumping = isSell && (qBefore + maxQty) / Math.max(sRef, 1) > 1;
  if (dumping) s.city.dumpCount += 1;
  s.trustTradeVolume.oris ??= {};
  const volume = s.trustTradeVolume.oris[item] ??= {
    boughtQty: 0,
    boughtMg: 0,
    soldQty: 0,
    soldMg: 0,
  };
  if (isSell) {
    volume.soldQty += maxQty;
    volume.soldMg += amountMg;
  } else {
    volume.boughtQty += maxQty;
    volume.boughtMg += amountMg;
  }
  const gainUnits = Math.round(BALANCE.trust.trade_gain_per_100_gold * TRUST_GAIN_SCALE);
  const denom = GOLD_SCALE * TRUST_GAIN_SCALE;
  const dailyValueMg = getNetTradeValueMg(Object.values(s.trustTradeVolume.oris));
  const target = getTradeTrustTarget(
    dailyValueMg,
    s.trustTradeCarry.oris || 0,
    gainUnits,
    denom
  );
  const desiredBefore = s.trustTradeDesired.oris || 0;
  const desiredDelta = target.desiredCenti - desiredBefore;

  if (desiredDelta > 0) {
    if (!dumping) {
      const dayChange = s.trustDayChange.oris || 0;
      const result = applyTrustChange('oris', trustNpc.trust, desiredDelta / 100, dayChange);
      trustNpc.trust = result.newTrust;
      s.trustDayChange.oris = addTrustDayChange(dayChange, result.delta);
      s.trustTradeGranted.oris = (s.trustTradeGranted.oris || 0)
        + Math.max(0, Math.round(result.delta * 100));
      if (result.delta !== 0) {
        const message = `Trust oris: cmd=${commandId} tick=${s.tick} delta=${result.delta} ${result.oldTrust}->${result.newTrust} (trade)`;
        s.eventLog.push(message);
        ctx.events.push(message);
      }
    }
  } else if (desiredDelta < 0) {
    const granted = s.trustTradeGranted.oris || 0;
    const requestedReversal = Math.min(granted, Math.max(0, granted - target.desiredCenti));
    if (requestedReversal > 0) {
      const oldCenti = Math.round(trustNpc.trust * 100);
      const minimumCenti = Math.round(BALANCE.trust.min * 100);
      const newCenti = Math.max(minimumCenti, oldCenti - requestedReversal);
      const reversed = oldCenti - newCenti;
      trustNpc.trust = newCenti / 100;
      s.trustTradeGranted.oris = granted - reversed;
      const dayChangeCenti = Math.round((s.trustDayChange.oris || 0) * 100);
      s.trustDayChange.oris = Math.max(0, dayChangeCenti - reversed) / 100;
      if (reversed > 0) {
        const delta = -reversed / 100;
        const message = `Trust oris: cmd=${commandId} tick=${s.tick} delta=${delta} ${oldCenti / 100}->${trustNpc.trust} (trade_reversal)`;
        s.eventLog.push(message);
        ctx.events.push(message);
      }
    }
  }
  s.trustTradeDesired.oris = target.desiredCenti;
  trustNpc.lastInteractionTick = s.tick;
  if (dumping) {
    const rawDelta = -(BALANCE.trust.sell_dump_penalty_per_event
      + Math.floor(amountMg / (500 * GOLD_SCALE))
      * BALANCE.trust.sell_dump_penalty_per_500_gold);
    const dayChange = s.trustDayChange.oris || 0;
    const result = applyTrustChange('oris', trustNpc.trust, rawDelta, dayChange);
    trustNpc.trust = result.newTrust;
    s.trustDayChange.oris = addTrustDayChange(dayChange, result.delta);
    if (result.delta !== 0) {
      const message = `Trust oris: cmd=${commandId} tick=${s.tick} delta=${result.delta} ${result.oldTrust}->${result.newTrust} (dumping)`;
      s.eventLog.push(message);
      ctx.events.push(message);
    }
  }

  if (maxQty < requested!) {
    const message = `Partial ${verb} o tick ${s.tick}: ${maxQty}/${requested} ${item}`;
    s.eventLog.push(message);
    ctx.events.push(message);
  }
}

function shipFreeSpace(ship: { cargo: Record<ItemId, number>; capacity: number }): number {
  const used = Object.values(ship.cargo).reduce((a, b) => a + b, 0);
  return ship.capacity - used;
}

const EXTENDED_STATE_FIELDS = {
  tick: true,
  seed: true,
  rngState: true,
  player: true,
  city: true,
  npcs: true,
  prices: true,
  orisPrices: true,
  slippageWindow: true,
  trustDayChange: true,
  giftedNpcDay: true,
  trustTradeCarry: true,
  trustTradeVolume: true,
  trustTradeDesired: true,
  trustTradeGranted: true,
  lastDay: true,
  eventLog: true,
  moneyRemainder: true,
  itemDemandRemainder: true,
  ledger: true,
  nextCommandId: true,
  appliedCommandIds: true,
  invariantPeriod: true,
  invariantCheckpoint: true,
  invariantViolations: true,
  contracts: true,
  loan: true,
  commandQueue: true,
} satisfies Record<keyof ExtendedState, true>;

const OMIT_JSON_VALUE = Symbol('omit-json-value');

/**
 * Copy JSON-compatible data with JSON.stringify/parse value semantics, without
 * allocating an intermediate serialized string. Arrays normalize omitted
 * values to null; omitted object members are skipped. `ancestors` tracks only
 * the current traversal path, so shared references are copied independently as
 * they are by a JSON round trip.
 */
function cloneJsonValue(
  value: unknown,
  ancestors: Set<object>,
  arrayEntry: boolean,
  key: string
): unknown | typeof OMIT_JSON_VALUE {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? (Object.is(value, -0) ? 0 : value) : null;
  }
  if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol') {
    return arrayEntry ? null : OMIT_JSON_VALUE;
  }
  if (typeof value === 'bigint') {
    throw new TypeError('Do not know how to serialize a BigInt');
  }

  const toJSON: unknown = Reflect.get(value, 'toJSON');
  if (typeof toJSON === 'function') {
    const normalized: unknown = Reflect.apply(toJSON, value, [key]);
    if (normalized !== value) {
      return cloneJsonValue(normalized, ancestors, arrayEntry, key);
    }
  }
  if (ancestors.has(value)) {
    throw new TypeError('Converting circular structure to JSON');
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const cloned: unknown[] = new Array(value.length);
      for (let index = 0; index < value.length; index++) {
        const entry = cloneJsonValue(value[index], ancestors, true, String(index));
        cloned[index] = entry === OMIT_JSON_VALUE ? null : entry;
      }
      return cloned;
    }

    const cloned: Record<string, unknown> = {};
    for (const property of Object.keys(value)) {
      const entry = cloneJsonValue(
        Reflect.get(value, property),
        ancestors,
        false,
        property
      );
      if (entry === OMIT_JSON_VALUE) continue;
      if (property === '__proto__') {
        Object.defineProperty(cloned, property, {
          value: entry,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      } else {
        cloned[property] = entry;
      }
    }
    return cloned;
  } finally {
    ancestors.delete(value);
  }
}

function cloneState(s: ExtendedState): ExtendedState {
  // The mapped key list makes adding a new ExtendedState field a compile-time
  // reminder to review this clone. The generic fallback still preserves extra
  // runtime fields (including fields in legacy/future nested records).
  const cloned: ExtendedState = { ...s };
  const enumerableKeys = new Set(Object.keys(s));
  const ancestors = new Set<object>();
  const copyProperty = (key: string): void => {
    const value = cloneJsonValue(Reflect.get(s, key), ancestors, false, key);
    if (value === OMIT_JSON_VALUE) {
      Reflect.deleteProperty(cloned, key);
    } else {
      Reflect.set(cloned, key, value);
    }
  };

  for (const key of Object.keys(EXTENDED_STATE_FIELDS)) {
    if (enumerableKeys.has(key)) copyProperty(key);
  }
  for (const key of enumerableKeys) {
    if (!Object.hasOwn(EXTENDED_STATE_FIELDS, key)) copyProperty(key);
  }
  for (const symbol of Object.getOwnPropertySymbols(s)) {
    if (Object.prototype.propertyIsEnumerable.call(s, symbol)) {
      Reflect.deleteProperty(cloned, symbol);
    }
  }
  return cloned;
}
