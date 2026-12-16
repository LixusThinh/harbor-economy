// src/sim/policy.ts
// Policy interface: policy.act(observation) -> action.
// Rule-based baseline for Oris and a "builder" player bot. No ML required.

import type { Action } from './state';
import type { BuildingId, ItemId, NPCId } from './balance';
import { BALANCE, getBuilding } from './balance';
import { GOLD_SCALE } from './money';
import { getDemand } from './population';
import { computeRequiredBuildings } from './requirements';

export interface PolicyObservation {
  tick: number;
  playerGold: number;
  playerInventory: Record<ItemId, number>;
  playerBuildings: { id: BuildingId; count: number }[];
  playerWorkerCount: number;
  playerWorkerSlotsUsed: number;
  playerShipCargo: Record<ItemId, number>;
  playerShipCapacity: number;
  playerShipAtHome: boolean;
  playerShipAtOris: boolean;
  orisStock: Record<ItemId, number>;
  orisDisplayPrice: Record<ItemId, number>;
  trust: number;
  cityLevel: number;
  cityPop: number;
  demands: Record<ItemId, number>;
}

export interface PolicyAction {
  type: Action['type'];
  item?: ItemId;
  qty?: number;
  buildingId?: BuildingId;
  tileX?: number;
  tileY?: number;
  npcId?: NPCId;
  amount?: number;
}

export interface Policy {
  act(obs: PolicyObservation): PolicyAction;
}

// ---------- Shared shipping rule ----------

const SHIP_MIN_CARGO = 40;

/**
 * Load only a shipment that can actually sail, keeping one round trip of home
 * bread demand in stock. Selling at Oris is not wired yet (T5), so the cargo
 * stays aboard and the ship just shuttles.
 */
function shipAction(obs: PolicyObservation): PolicyAction | null {
  const cargo = Object.values(obs.playerShipCargo).reduce((a, b) => a + b, 0);
  if (obs.playerShipAtOris) return { type: 'SEND_SHIP_HOME' };
  if (!obs.playerShipAtHome) return null;
  if (cargo >= SHIP_MIN_CARGO) return { type: 'SEND_SHIP_TO_ORIS' };

  const reserve = getDemand('banh_mi', obs.cityPop) * BALANCE.ship.round_trip_ticks;
  const spare = Math.floor((obs.playerInventory['banh_mi'] || 0) - reserve);
  if (spare < SHIP_MIN_CARGO - cargo) return null;
  return { type: 'LOAD_SHIP', item: 'banh_mi', qty: Math.min(spare, obs.playerShipCapacity - cargo) };
}

// ---------- Builder bot ----------
// Builds enough buildings to satisfy current demand.
// Hires workers. Sends ship to Oris when cargo >= 40.

export class BuilderBot implements Policy {
  act(obs: PolicyObservation): PolicyAction {
    const { cityLevel, cityPop, playerGold, playerBuildings, playerWorkerCount } = obs;

    const have = {} as Record<BuildingId, number>;
    for (const b of playerBuildings) have[b.id] = b.count;

    // Build what current demand needs (owner ruling R3: computed, not tabulated).
    const need = computeRequiredBuildings(cityPop, cityLevel);
    for (const [bId, count] of Object.entries(need) as [BuildingId, number][]) {
      if ((have[bId] || 0) < count && playerGold >= getBuilding(bId).build_cost) {
        return { type: 'BUILD', buildingId: bId };
      }
    }

    // Staff every slot while there is a comfortable gold buffer.
    const totalSlots = playerBuildings.reduce(
      (sum, b) => sum + b.count * getBuilding(b.id).worker_slots,
      0
    );
    if (playerWorkerCount < totalSlots && playerGold >= 100 * GOLD_SCALE) {
      return { type: 'HIRE_WORKER' };
    }

    const shipping = shipAction(obs);
    if (shipping) return shipping;

    return { type: 'WAIT' as any };
  }
}

// ---------- Lazy bot (variant: no extra building) ----------

export class LazyBot implements Policy {
  act(obs: PolicyObservation): PolicyAction {
    const shipping = shipAction(obs);
    if (shipping) return shipping;

    if (obs.playerShipAtHome && obs.playerGold >= 200 * GOLD_SCALE && obs.playerInventory['banh_mi'] === 0) {
      return { type: 'BUILD', buildingId: 'lo_banh' };
    }
    return { type: 'WAIT' as any };
  }
}

// ---------- Oris rule-based policy ----------

export class OrisPolicy implements Policy {
  act(obs: PolicyObservation): PolicyAction {
    // Simple market maker: if Oris stock low and player has goods, buy from player
    for (const item of BALANCE.consumable_items) {
      const stock = obs.orisStock[item] || 0;
      const sRef = 2000; // default for consumables
      if (stock < sRef * 0.5) {
        return { type: 'BUY_FROM_PLAYER' as any, item, qty: 50 };
      }
    }
    return { type: 'WAIT' as any };
  }
}

