// src/sim/policy.ts
// Policy interface: policy.act(observation) -> action.
// Rule-based baseline for Oris and a "builder" player bot. No ML required.

import type { Action } from './state';
import type { BuildingId, ItemId, NPCId } from './balance';
import { BALANCE, getBuilding } from './balance';
import { GOLD_SCALE } from './money';
import { getDemand } from './population';
import { computeRequiredBuildings } from './requirements';
import { SHIP_MIN_CARGO_RATIO, SHIP_SAFETY_CYCLES } from './config';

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

export const SHIP_MIN_CARGO = Math.floor(BALANCE.ship.capacity * SHIP_MIN_CARGO_RATIO);

/**
 * Estimate sustainable home bread output per tick from the player's staffed
 * wheat -> flour -> bread chain using balance.json building definitions.
 */
function estimateStaffedBreadRate(obs: PolicyObservation): number {
  const counts: Partial<Record<BuildingId, number>> = {};
  let totalSlots = 0;
  for (const b of obs.playerBuildings) {
    counts[b.id] = (counts[b.id] || 0) + b.count;
    totalSlots += b.count * getBuilding(b.id).worker_slots;
  }
  if (totalSlots <= 0 || obs.playerWorkerCount <= 0) return 0;

  const staffingFactor = Math.min(1, obs.playerWorkerCount / totalSlots);
  const farmDef = getBuilding('nong_tra_lua');
  const millDef = getBuilding('coi_xay');
  const bakeryDef = getBuilding('lo_banh');

  const wheatRate =
    (counts.nong_tra_lua || 0) * (farmDef.output_qty / farmDef.cycle_ticks) * staffingFactor;
  const millMaxFlourRate =
    (counts.coi_xay || 0) * (millDef.output_qty / millDef.cycle_ticks) * staffingFactor;
  const flourRate = Math.min(
    millMaxFlourRate,
    wheatRate * (millDef.output_qty / millDef.inputs[0].qty)
  );
  const bakeryMaxBreadRate =
    (counts.lo_banh || 0) * (bakeryDef.output_qty / bakeryDef.cycle_ticks) * staffingFactor;
  return Math.min(
    bakeryMaxBreadRate,
    flourRate * (bakeryDef.output_qty / bakeryDef.inputs[0].qty)
  );
}

/**
 * Bread stock reserved for home consumers before loading export cargo:
 * covers any net round-trip drain plus a bakery-cycle safety buffer.
 */
export function computeBreadReserve(obs: PolicyObservation): number {
  const breadDemand = getDemand('banh_mi', obs.cityPop);
  const staffedBreadRate = estimateStaffedBreadRate(obs);
  const netDrainPerTick = Math.max(0, breadDemand - staffedBreadRate);
  const bakeryDef = getBuilding('lo_banh');
  const cycleSafetyReserve = Math.ceil(breadDemand * bakeryDef.cycle_ticks * SHIP_SAFETY_CYCLES);
  return Math.max(cycleSafetyReserve, netDrainPerTick * BALANCE.ship.round_trip_ticks);
}

/**
 * Load only a shipment that can actually sail, keeping home bread reserve in
 * stock. At Oris it sells its bread cargo before returning.
 */
function shipAction(obs: PolicyObservation): PolicyAction | null {
  const cargo = Object.values(obs.playerShipCargo).reduce((a, b) => a + b, 0);
  if (obs.playerShipAtOris) {
    const bread = obs.playerShipCargo['banh_mi'] || 0;
    return bread > 0
      ? { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: bread }
      : { type: 'SEND_SHIP_HOME' };
  }
  if (!obs.playerShipAtHome) return null;
  const minCargo = Math.floor(obs.playerShipCapacity * SHIP_MIN_CARGO_RATIO);
  if (cargo >= minCargo) return { type: 'SEND_SHIP_TO_ORIS' };

  const reserve = computeBreadReserve(obs);
  const spare = Math.floor((obs.playerInventory['banh_mi'] || 0) - reserve);
  if (spare < minCargo - cargo) return null;
  return { type: 'LOAD_SHIP', item: 'banh_mi', qty: Math.min(spare, obs.playerShipCapacity - cargo) };
}

// ---------- Builder bot ----------
// Builds enough buildings to satisfy current demand.
// Hires workers. Sends ship to Oris when cargo meets the configured threshold.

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
