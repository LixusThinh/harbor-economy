import { BALANCE, getBuilding, type ItemId } from '../../../src/sim/balance';
import type { ExtendedState } from '../../../src/sim/state';
import { stateHash } from '../../../src/sim/hash';
import { GOLD_SCALE } from '../../../src/sim/money';
import { resolveTrustBand } from '../adapter/trust';
import type {
  EventEntry,
  FrameViewModel,
  PriceTrend,
  PriceTier,
  ReplayMeta,
} from '../adapter/types';

function sortedInventory(raw: Record<string, number> | undefined): Record<string, number> {
  const inventory: Record<string, number> = {};
  for (const id of BALANCE.items.map((item) => item.id).sort()) inventory[id] = raw?.[id] ?? 0;
  return inventory;
}

function sortedRecord(raw: Record<string, number>): Record<string, number> {
  const record: Record<string, number> = {};
  for (const key of Object.keys(raw).sort()) record[key] = raw[key];
  return record;
}

function getTier(display: number | null, base: number): PriceTier {
  if (display === null || base <= 0) return 'na';
  if (display >= base) return 'good';
  if (display < base * 0.8) return 'low';
  return 'neutral';
}

function getTrend(display: number | null, previous: number | null): PriceTrend {
  if (display === null || previous === null) return 'na';
  const delta = display - previous;
  if (Math.abs(delta) < 1e-6) return 'flat';
  return delta > 0 ? 'up' : 'down';
}

export function buildMeta(seed: number, startTick: number): ReplayMeta {
  const meta: ReplayMeta = {
    seed,
    ticks: null,
    bot: 'manual',
    every: null,
    startTick,
    goldScale: GOLD_SCALE,
    dayTicks: BALANCE.day_ticks,
    portDistanceTicks: BALANCE.ship.port_distance_ticks,
    items: BALANCE.items.map((item) => ({
      id: item.id,
      name: item.name,
      pBaseMg: item.p_base,
      consumable: BALANCE.consumable_items.includes(item.id),
    })),
    buildings: BALANCE.buildings.map((building) => ({
      id: building.id,
      name: building.name,
      output: building.output,
      workerSlots: building.worker_slots,
    })),
    npcs: BALANCE.npcs.map((npc) => ({
      id: npc.id,
      name: npc.name,
      role: npc.role,
    })),
    trustBands: BALANCE.trust_bands.map((band) => ({
      min: band.min,
      max: band.max,
      label: band.label,
      priceModifier: band.price_modifier,
    })),
  };
  return deepFreeze(meta);
}

export function buildFrame(
  state: ExtendedState,
  meta: ReplayMeta,
  events: EventEntry[],
  previousPrices: ReadonlyMap<string, number | null>
): FrameViewModel {
  const inventory = sortedInventory(state.player.inventory);
  const orisInventory = sortedInventory(state.npcs.find((npc) => npc.id === 'oris')?.inventory);
  const prices = BALANCE.items.map((item) => {
    const price = state.prices[item.id];
    const displayMg = price?.display ?? null;
    const prevDisplayMg = previousPrices.get(item.id) ?? null;
    return {
      itemId: item.id,
      name: item.name,
      displayMg,
      prevDisplayMg,
      deltaMg: displayMg !== null && prevDisplayMg !== null ? displayMg - prevDisplayMg : null,
      pBaseMg: item.p_base,
      stock: price?.stock ?? null,
      sRef: price?.sRef ?? null,
      trend: getTrend(displayMg, prevDisplayMg),
      tier: getTier(displayMg, item.p_base),
    };
  });
  const npcs = state.npcs.map((npc) => {
    const definition = BALANCE.npcs.find((candidate) => candidate.id === npc.id);
    const trust = resolveTrustBand(npc.trust, meta.trustBands);
    return {
      id: npc.id,
      name: definition?.name ?? npc.id,
      role: definition?.role ?? null,
      trust: npc.trust,
      trustBandLabel: trust.label,
      trustTone: trust.tone,
      trustEmoji: trust.emoji,
      priceModifier: trust.priceModifier,
      nearThresholdWarning: trust.nearThresholdWarning,
      goldMg: npc.gold,
      ships: npc.ships,
      lastInteractionTick: npc.lastInteractionTick,
    };
  });

  return {
    tick: state.tick,
    hash: stateHash(state),
    playerGoldMg: state.player.gold,
    playerWorkerCount: state.player.workerCount,
    playerWorkerSlotsUsed: state.player.workerSlotsUsed,
    playerFaucetTotalMg: state.player.faucetTotal,
    playerSinkTotalMg: state.player.sinkTotal,
    cityPopulation: state.city.population,
    cityLevel: state.city.level,
    cityTreasuryGoldMg: state.city.gold,
    popSatisfiedTicks: state.city.popSatisfiedTicks ?? 0,
    popShortageTicks: state.city.popShortageTicks ?? 0,
    inventory,
    buildings: state.player.buildings.map((building) => ({
      id: building.id,
      label: getBuilding(building.id).name,
      tileX: building.tileX,
      tileY: building.tileY,
      workerCount: building.workerCount,
      progress: building.progress,
    })),
    ship: {
      id: state.player.ship.id,
      x: state.player.ship.x,
      y: state.player.ship.y,
      cargo: sortedRecord(state.player.ship.cargo),
      cargoTotal: Object.values(state.player.ship.cargo).reduce((total, qty) => total + qty, 0),
      capacity: state.player.ship.capacity,
      atHome: state.player.ship.atHome,
      atOris: state.player.ship.atOris,
      ticksToArrival: state.player.ship.ticksToArrival,
    },
    prices,
    npcs,
    oris: {
      treasuryGoldMg: state.city.gold,
      inventory: orisInventory,
      displayMg: Object.fromEntries(BALANCE.items.map(({ id }) => [
        id, state.orisPrices[id]?.display ?? null,
      ])),
    },
    events,
  };
}

export function deepCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

export function currentPriceMap(frame: FrameViewModel): Map<ItemId, number | null> {
  return new Map(frame.prices.map((price) => [price.itemId as ItemId, price.displayMg]));
}
