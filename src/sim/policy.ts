// src/sim/policy.ts
// Policy interface: policy.act(observation) -> action.
// Rule-based baseline for Oris and a "builder" player bot. No ML required.

import type { Action, BuildingId, ItemId, NPCId } from './state';
import type { BuildingDef } from './balance';
import { BALANCE, getBuilding, getItem } from './balance';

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

// ---------- Builder bot ----------
// Builds enough buildings to satisfy demand of current city level.
// Hires workers. Sends ship to Oris when cargo >= 40.

export class BuilderBot implements Policy {
  private lastBuildTick = 0;
  private lastHireTick = 0;

  act(obs: PolicyObservation): PolicyAction {
    const { cityLevel, playerGold, playerBuildings, playerWorkerCount, demands } = obs;

    // Count buildings by type
    const buildingCounts: Record<BuildingId, number> = {};
    for (const b of playerBuildings) {
      buildingCounts[b.id] = b.count;
    }

    // Determine required buildings for current level
    const req = this.getRequirementForLevel(cityLevel);

    // Build missing buildings (cheapest first that we can afford)
    for (const bId of req.buildings) {
      const have = buildingCounts[bId] || 0;
      const need = req.buildings.filter((x) => x === bId).length;
      if (have < need) {
        const def = getBuilding(bId);
        if (playerGold >= def.build_cost) {
          this.lastBuildTick = obs.tick;
          return { type: 'BUILD', buildingId: bId };
        }
      }
    }

    // Hire workers if we have building slots unused and can afford wage
    if (playerWorkerCount < req.worker_count && playerGold >= 100) {
      // Simple heuristic: hire if we have buildings that need workers
      const totalSlots = Object.values(playerBuildings).reduce(
        (sum, b) => sum + b.count * getBuilding(b.id as BuildingId).worker_slots,
        0
      );
      if (playerWorkerCount < totalSlots) {
        this.lastHireTick = obs.tick;
        return { type: 'HIRE_WORKER' };
      }
    }

    // Send ship to Oris when cargo >= 40 and at home
    const cargoTotal = Object.values(obs.playerShipCargo).reduce((a, b) => a + b, 0);
    if (obs.playerShipAtHome && cargoTotal >= 40) {
      return { type: 'SEND_SHIP_TO_ORIS' };
    }

    // If ship at Oris, unload
    if (obs.playerShipAtOris && cargoTotal > 0) {
      return { type: 'UNLOAD_SHIP' };
    }

    // If ship at home and cargo < 40 but we have bread, load it
    if (obs.playerShipAtHome && cargoTotal === 0 && obs.playerInventory['banh_mi'] > 0) {
      return { type: 'LOAD_SHIP', item: 'banh_mi', qty: Math.min(obs.playerInventory['banh_mi'], obs.playerShipCapacity) };
    }

    return { type: 'WAIT' as any };
  }

  private getRequirementForLevel(level: number) {
    // Return buildings needed for this level
    // Based on balance.json population_growth_requirements
    const reqs: Record<number, { buildings: BuildingId[]; worker_count: number }> = {
      1: { buildings: ['nong_tra_lua', 'nong_tra_lua', 'coi_xay', 'lo_banh', 'ben_ca'], worker_count: 4 },
      2: { buildings: ['nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'coi_xay', 'coi_xay', 'lo_banh', 'lo_banh', 'ben_ca'], worker_count: 8 },
      3: { buildings: ['nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'coi_xay', 'coi_xay', 'coi_xay', 'lo_banh', 'lo_banh', 'lo_banh', 'lo_banh', 'ben_ca', 'ben_ca'], worker_count: 14 },
      4: { buildings: ['nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'nong_tra_lua', 'coi_xay', 'coi_xay', 'coi_xay', 'coi_xay', 'coi_xay', 'lo_banh', 'lo_banh', 'lo_banh', 'lo_banh', 'lo_banh', 'lo_banh', 'lo_banh', 'ben_ca', 'ben_ca', 'ben_ca'], worker_count: 23 },
    };
    return reqs[level] || reqs[1];
  }
}

// ---------- Lazy bot (variant: no extra building) ----------

export class LazyBot implements Policy {
  act(obs: PolicyObservation): PolicyAction {
    const cargoTotal = Object.values(obs.playerShipCargo).reduce((a, b) => a + b, 0);

    if (obs.playerShipAtHome && cargoTotal === 0 && obs.playerInventory['banh_mi'] > 0) {
      return { type: 'LOAD_SHIP', item: 'banh_mi', qty: Math.min(obs.playerInventory['banh_mi'], obs.playerShipCapacity) };
    }
    if (obs.playerShipAtHome && cargoTotal >= 40) {
      return { type: 'SEND_SHIP_TO_ORIS' };
    }
    if (obs.playerShipAtOris && cargoTotal > 0) {
      return { type: 'UNLOAD_SHIP' };
    }
    if (obs.playerShipAtHome && obs.playerGold >= 200 && obs.playerInventory['banh_mi'] === 0) {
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

