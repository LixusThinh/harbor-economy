// src/sim/step.ts
// Main step function: newState = step(state, actions).
// Pure function, no side effects.
//
// TICK ORDER (chốt, ghi trong docs/DECISIONS.md):
//  1. Receive player/NPC actions
//     Drain queued entries with tick <= the pre-step tick (in queue/action
//     order, removing them exactly once), then apply this step's `actions`.
//  2. Production (all buildings)
//  3. Ship movement / port arrival (route load/unload: placeholder, T5)
//  4. Consumption + faucet (consumer pays city)
//  5. Market maker (placeholder, T5) + cập nhật giá P_display
//  6. Bộ đếm dân / tăng cấp
//  7. "Quên" trust khi qua ngày
//  8. Metrics + invariant (placeholder, T2/T7)
//
// Each step is a plain function; DEFAULT_STEPS lists them in the documented
// order. `step` accepts an alternative step list for tests only, so the call
// order can be asserted without running the real mechanics.

import type { ExtendedState, Action } from './state';
import type { ItemId, NPCId } from './balance';
import { BALANCE, getItem, getBuilding } from './balance';
import { priceTarget, smoothPrice } from './market';
import { tickPopulation } from './population';
import { applyTrustChange, applyDailyForget } from './trust';
import { Ledger } from './ledger';

export interface StepResult {
  state: ExtendedState;
  ledger: Ledger;
  events: string[];
}

/** Per-tick working set shared by the eight steps. */
export interface StepContext {
  /** State clone being mutated this tick (tick already incremented). */
  state: ExtendedState;
  /** Commands received for this tick (applied by step 1). */
  actions: Action[];
  ledger: Ledger;
  events: string[];
  /** Values produced by an earlier step in the same tick and read by a later one. */
  scratch: {
    /** Set by step 4 (consumption), read by step 6 (population counters). */
    satisfied: boolean;
  };
}

export type StepFn = (ctx: StepContext) => void;

/**
 * The eight tick steps, in the order fixed by docs/DECISIONS.md §1.
 * Functions are listed individually (not inlined) so tests can pin the order.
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
  const ledger = new Ledger();
  const events: string[] = [];

  // Deep copy state for immutability
  const s = cloneState(state);
  s.tick += 1;

  const ctx: StepContext = {
    state: s,
    actions,
    ledger,
    events,
    scratch: { satisfied: true },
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
  const pending: ExtendedState['commandQueue'] = [];
  for (const entry of ctx.state.commandQueue) {
    if (entry.tick <= ctx.state.tick - 1) {
      for (const action of entry.actions) {
        applyAction(ctx.state, action, ctx.ledger, ctx.events);
      }
    } else {
      pending.push(entry);
    }
  }
  ctx.state.commandQueue = pending;

  for (const action of ctx.actions) {
    applyAction(ctx.state, action, ctx.ledger, ctx.events);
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

    if (workers > 0) {
      const progressPerTick = workers / (def.cycle_ticks * def.worker_slots);
      building.progress += progressPerTick;

      while (building.progress >= 1) {
        // Kiểm tra input đủ kho
        let canProduce = true;
        if (def.inputs && def.inputs.length > 0) {
          for (const inp of def.inputs) {
            if ((s.player.inventory[inp.item] || 0) < inp.qty) {
              canProduce = false;
              break;
            }
          }
        }
        if (!canProduce) break;

        // Tiêu thụ input
        if (def.inputs && def.inputs.length > 0) {
          for (const inp of def.inputs) {
            s.player.inventory[inp.item] = (s.player.inventory[inp.item] || 0) - inp.qty;
          }
        }

        // Tạo output vào kho người chơi
        s.player.inventory[def.output] = (s.player.inventory[def.output] || 0) + def.output_qty;
        building.progress -= 1;
      }
    }
  }
}

// ================================================================
// STEP 3: Tau di chuyển / cập cảng
// ================================================================
// Load/unload theo tuyến (tàu tự xếp/dỡ hàng khi cập cảng) chưa có trong
// slice này: NO-OP placeholder, triển khai ở T5. Chỉ có di chuyển/cập cảng.
function runShipping(ctx: StepContext): void {
  const s = ctx.state;
  const ship = s.player.ship;
  if (ship.ticksToArrival > 0) {
    ship.ticksToArrival -= 1;
    if (ship.ticksToArrival === 0) {
      if (ship.atHome) {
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
// STEP 4: Tieu thu + faucet (dan tien tien cho nguoi choi)
// ================================================================
function runConsumptionAndFaucet(ctx: StepContext): void {
  const s = ctx.state;
  const pop = s.city.population;
  const demands = getConsumableDemands(pop);

  let satisfied = true;
  for (const itemId of BALANCE.consumable_items) {
    const d = demands[itemId];
    if (d <= 0) continue;
    const stock = s.player.inventory[itemId] || 0;
    if (stock >= d) {
      s.player.inventory[itemId] = stock - d;
      // Faucet: thanh pho tra nguoi choi D * P_base * k
      const item = getItem(itemId);
      const faucetAmount = d * item.p_base * BALANCE.cash_flow.faucet.consumer_payment.k;
      s.player.gold += faucetAmount;
      s.player.faucetTotal += faucetAmount;
      s.city.faucetTotal += faucetAmount;
      ctx.ledger.record(s.tick, 'consumer_payment', faucetAmount, 'player');
    } else {
      satisfied = false;
    }
  }

  // Step 6 needs this tick's satisfaction, but inventory has already been
  // decremented, so it cannot be recomputed later in the tick.
  ctx.scratch.satisfied = satisfied;
}

// ================================================================
// STEP 5: Market maker (placeholder, T5) + Cap nhat gia P_display (lam muot)
// ================================================================
function runMarketMakerAndPrices(ctx: StepContext): void {
  const s = ctx.state;

  // Market maker dùng ngân khố Oris (GDD §4.5) chưa triển khai trong T1:
  // NO-OP placeholder, làm ở T5.

  const demands = getConsumableDemands(s.city.population);
  for (const itemDef of BALANCE.items) {
    const itemId = itemDef.id;
    const item = getItem(itemId);
    const d = demands[itemId] || 0;
    let sRef: number;
    if (d > 0) {
      sRef = d * BALANCE.day_ticks;
    } else {
      sRef = item.default_sref;
    }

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
    existing.display = smoothPrice(existing.display, target);

    const day = Math.floor(s.tick / BALANCE.day_ticks);
    const windowKey = `home:${itemId}`;
    if (day !== s.lastDay) {
      s.slippageWindow[windowKey] = 0;
    }
  }
}

// ================================================================
// STEP 6: Bo dem dan / tang cap
// ================================================================
// Luat tang dan: neu 3600 tick lien tiep thoa man -> pop = floor(pop * growth_factor)
// Neu 3600 tick lien tiep thieu -> pop = floor(pop * 0.9)
// Mot tick sai chuoi -> reset bo dem lien tiep
// Bo dem luu o state.city (them popSatisfiedTicks, popShortageTicks)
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
  if (popResult.levelChanged) {
    s.city.level = popResult.newLevel;
    ctx.events.push(`Thanh pho tang cap ${s.city.level} o tick ${s.tick}`);
  }
}

// ================================================================
// STEP 7: Trust "quen" khi qua ngay
// ================================================================
function runTrustDailyForget(ctx: StepContext): void {
  const s = ctx.state;
  const day = Math.floor(s.tick / BALANCE.day_ticks);
  if (day !== s.lastDay) {
    for (const npc of s.npcs) {
      npc.trust = applyDailyForget(npc.trust);
    }
    s.lastDay = day;
    s.trustDayChange = {} as Record<NPCId, number>;
    ctx.events.push(`Ngay moi ${day} o tick ${s.tick}`);
  }
}

// ================================================================
// STEP 8: Metrics + invariant (placeholder, T2/T7)
// ================================================================
function runMetricsAndInvariants(_ctx: StepContext): void {
  // Thu thập metrics và kiểm tra invariant mỗi tick sẽ được thêm ở T2/T7.
  // NO-OP placeholder để giữ đúng vị trí trong thứ tự cập nhật.
}

function getConsumableDemands(pop: number): Record<ItemId, number> {
  const demands = {} as Record<ItemId, number>;
  for (const itemId of BALANCE.consumable_items) {
    const item = BALANCE.items.find((i) => i.id === itemId);
    demands[itemId] = (pop / 1000) * item!.demand_baseline;
  }
  return demands;
}

function distributeWorkers(s: ExtendedState): void {
  const buildings = s.player.buildings;
  if (buildings.length === 0) return;

  let remaining = s.player.workerCount;

  // Lan 1: cap 1 worker cho moi cong trinh (den worker_slots)
  for (const b of buildings) {
    if (remaining <= 0) break;
    const def = getBuilding(b.id);
    const assign = Math.min(1, def.worker_slots, remaining);
    b.workerCount = assign;
    remaining -= assign;
  }

  // Lan 2: cap them worker cho cac cong trinh con cho phep
  for (const b of buildings) {
    if (remaining <= 0) break;
    const def = getBuilding(b.id);
    const current = b.workerCount ?? 0;
    const canTakeMore = def.worker_slots - current;
    if (canTakeMore > 0) {
      const assign = Math.min(canTakeMore, remaining);
      b.workerCount = current + assign;
      remaining -= assign;
    }
  }

  // Cong trinh con lai nhan 0 worker
  for (const b of buildings) {
    if (b.workerCount === undefined) b.workerCount = 0;
  }
}

function applyAction(
  s: ExtendedState,
  action: Action,
  ledger: Ledger,
  events: string[]
): void {
  switch (action.type) {
    case 'BUILD': {
      const def = getBuilding(action.buildingId!);
      if (s.player.gold >= def.build_cost) {
        s.player.gold -= def.build_cost;
        s.player.sinkTotal += def.build_cost;
        ledger.record(s.tick, 'build_cost', -def.build_cost, 'player');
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
      s.player.workerCount += 1;
      break;
    }
    case 'FIRE_WORKER': {
      if (s.player.workerCount > 0) {
        s.player.workerCount -= 1;
      }
      break;
    }
    case 'LOAD_SHIP': {
      const item = action.item!;
      const qty = action.qty!;
      if (s.player.inventory[item] >= qty && qty <= shipFreeSpace(s.player.ship)) {
        s.player.inventory[item] -= qty;
        s.player.ship.cargo[item] = (s.player.ship.cargo[item] || 0) + qty;
      }
      break;
    }
    case 'UNLOAD_SHIP': {
      const ship = s.player.ship;
      for (const [item, qty] of Object.entries(ship.cargo) as [ItemId, number][]) {
        s.player.inventory[item] = (s.player.inventory[item] || 0) + qty;
      }
      ship.cargo = {} as Record<ItemId, number>;
      break;
    }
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
      const npc = s.npcs.find((n) => n.id === action.npcId);
      if (npc) {
        const res = applyTrustChange(npc.id, npc.trust, 5, 0);
        npc.trust = res.newTrust;
      }
      break;
    }
    case 'REPAY_LOAN':
    case 'TAKE_LOAN':
      break;
  }
}

function shipFreeSpace(ship: { cargo: Record<ItemId, number>; capacity: number }): number {
  const used = Object.values(ship.cargo).reduce((a, b) => a + b, 0);
  return ship.capacity - used;
}

function cloneState(s: ExtendedState): ExtendedState {
  return JSON.parse(JSON.stringify(s));
}
