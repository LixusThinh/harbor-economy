// client/src/adapter/index.ts
// Single versioned adapter boundary between raw exported frames JSON and
// the client's typed ViewModel. Tolerates missing/changed fields by returning
// null (rendered as "n/a") instead of crashing.

import { DEFAULT_GOLD_SCALE } from './money';
import { resolveTrustBand } from './trust';
import {
  NA_LABEL,
  SUPPORTED_FORMAT_VERSION,
  type BuildingMeta,
  type BuildingView,
  type EventEntry,
  type FrameViewModel,
  type ItemMeta,
  type NpcMeta,
  type NpcView,
  type OrisView,
  type PriceTier,
  type PriceTrend,
  type PriceView,
  type ReplayDocument,
  type ReplayMeta,
  type ShipView,
  type TrustBandDef,
} from './types';

export * from './types';
export * from './money';
export * from './trust';

export type AdapterErrorCode =
  | 'INVALID_JSON'
  | 'CORRUPT_FILE'
  | 'MISSING_VERSION'
  | 'UNSUPPORTED_VERSION'
  | 'MISSING_FRAMES';

export class AdapterError extends Error {
  readonly code: AdapterErrorCode;

  constructor(code: AdapterErrorCode, message: string) {
    super(message);
    this.name = 'AdapterError';
    this.code = code;
  }
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as UnknownRecord;
  }
  return null;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNumberRecord(value: unknown): Record<string, number> | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const out: Record<string, number> = {};
  for (const key of Object.keys(rec).sort()) {
    const num = asFiniteNumber(rec[key]);
    if (num !== null) {
      out[key] = num;
    }
  }
  return out;
}

function adaptTrustBands(raw: unknown): TrustBandDef[] {
  if (!Array.isArray(raw)) return [];
  const bands: TrustBandDef[] = [];
  for (const entry of raw) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const min = asFiniteNumber(rec.min);
    const max = asFiniteNumber(rec.max);
    const label = asNonEmptyString(rec.label);
    if (min === null || max === null || label === null) continue;
    const priceModifier =
      asFiniteNumber(rec.priceModifier) ?? asFiniteNumber(rec.price_modifier);
    bands.push({ min, max, label, priceModifier });
  }
  return bands.sort((a, b) => a.min - b.min);
}

function adaptItemsMeta(raw: unknown): ItemMeta[] {
  if (!Array.isArray(raw)) return [];
  const items: ItemMeta[] = [];
  for (const entry of raw) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const id = asNonEmptyString(rec.id);
    if (!id) continue;
    items.push({
      id,
      name: asNonEmptyString(rec.name) ?? id,
      pBaseMg: asFiniteNumber(rec.pBaseMg) ?? asFiniteNumber(rec.p_base),
      consumable: rec.consumable === true,
    });
  }
  return items;
}

function adaptBuildingsMeta(raw: unknown): BuildingMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: BuildingMeta[] = [];
  for (const entry of raw) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const id = asNonEmptyString(rec.id);
    if (!id) continue;
    out.push({
      id,
      name: asNonEmptyString(rec.name) ?? id,
      output: asNonEmptyString(rec.output),
      workerSlots: asFiniteNumber(rec.workerSlots) ?? asFiniteNumber(rec.worker_slots),
    });
  }
  return out;
}

function adaptNpcsMeta(raw: unknown): NpcMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: NpcMeta[] = [];
  for (const entry of raw) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const id = asNonEmptyString(rec.id);
    if (!id) continue;
    out.push({
      id,
      name: asNonEmptyString(rec.name) ?? id,
      role: asNonEmptyString(rec.role),
    });
  }
  return out;
}

function adaptMeta(rawMeta: unknown): ReplayMeta {
  const rec = asRecord(rawMeta);
  const goldScale = asFiniteNumber(rec?.goldScale);
  const dayTicks = asFiniteNumber(rec?.dayTicks);
  const portDistanceTicks = asFiniteNumber(rec?.portDistanceTicks);
  return {
    seed: asFiniteNumber(rec?.seed),
    ticks: asFiniteNumber(rec?.ticks),
    bot: asNonEmptyString(rec?.bot) ?? NA_LABEL,
    every: asFiniteNumber(rec?.every),
    startTick: asFiniteNumber(rec?.startTick) ?? 0,
    goldScale: goldScale !== null && goldScale > 0 ? goldScale : DEFAULT_GOLD_SCALE,
    dayTicks: dayTicks !== null && dayTicks > 0 ? dayTicks : 3600,
    portDistanceTicks:
      portDistanceTicks !== null && portDistanceTicks > 0 ? portDistanceTicks : 300,
    items: adaptItemsMeta(rec?.items),
    buildings: adaptBuildingsMeta(rec?.buildings),
    npcs: adaptNpcsMeta(rec?.npcs),
    trustBands: adaptTrustBands(rec?.trustBands),
  };
}

function adaptBuildings(
  rawBuildings: unknown,
  buildingNameById: ReadonlyMap<string, string>
): BuildingView[] {
  if (!Array.isArray(rawBuildings)) return [];
  const out: BuildingView[] = [];
  for (const entry of rawBuildings) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const id = asNonEmptyString(rec.id) ?? 'unknown';
    const tileX = asFiniteNumber(rec.tileX) ?? 0;
    const tileY = asFiniteNumber(rec.tileY) ?? 0;
    out.push({
      id,
      label: buildingNameById.get(id) ?? id,
      tileX,
      tileY,
      workerCount: asFiniteNumber(rec.workerCount),
      progress: asFiniteNumber(rec.progress),
    });
  }
  return out;
}

function adaptShip(rawShip: unknown): ShipView | null {
  const rec = asRecord(rawShip);
  if (!rec) return null;
  const cargo = asNumberRecord(rec.cargo) ?? {};
  const cargoTotal = Object.values(cargo).reduce((sum, n) => sum + n, 0);
  return {
    id: asNonEmptyString(rec.id) ?? 'ship',
    x: asFiniteNumber(rec.x),
    y: asFiniteNumber(rec.y),
    cargo,
    cargoTotal,
    capacity: asFiniteNumber(rec.capacity),
    atHome: asBoolean(rec.atHome),
    atOris: asBoolean(rec.atOris),
    ticksToArrival: asFiniteNumber(rec.ticksToArrival),
  };
}

function computePriceTier(displayMg: number | null, pBaseMg: number | null): PriceTier {
  if (displayMg === null || pBaseMg === null || pBaseMg <= 0) return 'na';
  // GDD §12.1: green >= P_base, red < P_base * 0.8, yellow neutral
  if (displayMg >= pBaseMg) return 'good';
  if (displayMg < pBaseMg * 0.8) return 'low';
  return 'neutral';
}

function computePriceTrend(displayMg: number | null, prevDisplayMg: number | null): PriceTrend {
  if (displayMg === null || prevDisplayMg === null) return 'na';
  const diff = displayMg - prevDisplayMg;
  if (Math.abs(diff) < 1e-6) return 'flat';
  return diff > 0 ? 'up' : 'down';
}

function adaptPrices(
  rawPrices: unknown,
  inventory: Record<string, number> | null,
  metaItems: readonly ItemMeta[],
  prevPriceMap: ReadonlyMap<string, number | null>
): PriceView[] {
  const rec = asRecord(rawPrices);
  const itemMetaById = new Map(metaItems.map((m) => [m.id, m]));

  // Preserve meta item order first, then append any extra item keys sorted.
  const orderedIds: string[] = metaItems.map((m) => m.id);
  const seen = new Set(orderedIds);
  const extraIds = new Set<string>();
  if (rec) {
    for (const k of Object.keys(rec)) {
      if (!seen.has(k)) extraIds.add(k);
    }
  }
  if (inventory) {
    for (const k of Object.keys(inventory)) {
      if (!seen.has(k)) extraIds.add(k);
    }
  }
  for (const k of Array.from(extraIds).sort()) {
    orderedIds.push(k);
  }

  return orderedIds.map((itemId) => {
    const metaItem = itemMetaById.get(itemId);
    const pRec = rec ? asRecord(rec[itemId]) : null;
    const displayMg = asFiniteNumber(pRec?.displayMg) ?? asFiniteNumber(pRec?.display);
    const prevDisplayMg = prevPriceMap.get(itemId) ?? null;
    const deltaMg =
      displayMg !== null && prevDisplayMg !== null ? displayMg - prevDisplayMg : null;
    const pBaseMg = metaItem?.pBaseMg ?? null;

    return {
      itemId,
      name: metaItem?.name ?? itemId,
      displayMg,
      prevDisplayMg,
      deltaMg,
      pBaseMg,
      stock: asFiniteNumber(pRec?.stock),
      sRef: asFiniteNumber(pRec?.sRef),
      trend: computePriceTrend(displayMg, prevDisplayMg),
      tier: computePriceTier(displayMg, pBaseMg),
    };
  });
}

function adaptNpcs(
  rawNpcs: unknown,
  npcMetaById: ReadonlyMap<string, NpcMeta>,
  trustBands: readonly TrustBandDef[]
): NpcView[] {
  if (!Array.isArray(rawNpcs)) return [];
  const out: NpcView[] = [];
  for (const entry of rawNpcs) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const id = asNonEmptyString(rec.id) ?? 'unknown';
    const meta = npcMetaById.get(id);
    const trust = asFiniteNumber(rec.trust);
    const band = resolveTrustBand(trust, trustBands);
    out.push({
      id,
      name: meta?.name ?? id,
      role: meta?.role ?? null,
      trust,
      trustBandLabel: band.label,
      trustTone: band.tone,
      trustEmoji: band.emoji,
      priceModifier: band.priceModifier,
      nearThresholdWarning: band.nearThresholdWarning,
      goldMg: asFiniteNumber(rec.goldMg) ?? asFiniteNumber(rec.gold),
      ships: asFiniteNumber(rec.ships),
      lastInteractionTick: asFiniteNumber(rec.lastInteractionTick),
    });
  }
  return out;
}

function adaptOris(rawOris: unknown, cityTreasuryFallback: number | null): OrisView {
  const rec = asRecord(rawOris);
  if (!rec) {
    return {
      treasuryGoldMg: cityTreasuryFallback,
      inventory: null,
    };
  }
  const treasuryGoldMg =
    asFiniteNumber(rec.treasuryGoldMg) ??
    asFiniteNumber(rec.goldMg) ??
    asFiniteNumber(rec.gold) ??
    cityTreasuryFallback;
  const inventory = asNumberRecord(rec.inventory);
  return {
    treasuryGoldMg,
    inventory,
  };
}

function adaptEvents(rawEvents: unknown, fallbackTick: number): EventEntry[] {
  if (!Array.isArray(rawEvents)) return [];
  const out: EventEntry[] = [];
  for (const entry of rawEvents) {
    if (typeof entry === 'string' && entry.length > 0) {
      out.push({ tick: fallbackTick, text: entry });
      continue;
    }
    const rec = asRecord(entry);
    if (!rec) continue;
    const text = asNonEmptyString(rec.text);
    if (!text) continue;
    const tick = asFiniteNumber(rec.tick) ?? fallbackTick;
    out.push({ tick, text });
  }
  return out;
}

/**
 * Validates and adapts a parsed JSON object into a ReplayDocument ViewModel.
 * Throws AdapterError on unsupported formatVersion or structurally corrupt input.
 * Missing fields inside frame views are safely mapped to null ("n/a" in UI).
 */
export function adaptReplayDocument(raw: unknown): ReplayDocument {
  const root = asRecord(raw);
  if (!root) {
    throw new AdapterError(
      'CORRUPT_FILE',
      'File frames không hợp lệ: dữ liệu gốc phải là một JSON object.'
    );
  }

  if (root.formatVersion === undefined || root.formatVersion === null) {
    throw new AdapterError(
      'MISSING_VERSION',
      `File frames thiếu trường "formatVersion" (client yêu cầu formatVersion = ${SUPPORTED_FORMAT_VERSION}).`
    );
  }

  if (root.formatVersion !== SUPPORTED_FORMAT_VERSION) {
    throw new AdapterError(
      'UNSUPPORTED_VERSION',
      `Không hỗ trợ formatVersion=${String(root.formatVersion)}. Client hiện hỗ trợ formatVersion=${SUPPORTED_FORMAT_VERSION}.`
    );
  }

  if (!Array.isArray(root.frames) || root.frames.length === 0) {
    throw new AdapterError(
      'MISSING_FRAMES',
      'File frames không có mảng "frames" hợp lệ hoặc không chứa frame nào.'
    );
  }

  const meta = adaptMeta(root.meta);
  const buildingNameById = new Map(meta.buildings.map((b) => [b.id, b.name]));
  const npcMetaById = new Map(meta.npcs.map((n) => [n.id, n.name ? n : { ...n, name: n.id }]));

  // Sort raw frames by tick defensively without mutating input.
  const rawFramesWithTick: { tick: number; rec: UnknownRecord }[] = [];
  for (let i = 0; i < root.frames.length; i++) {
    const frameRec = asRecord(root.frames[i]);
    if (!frameRec) {
      throw new AdapterError(
        'CORRUPT_FILE',
        `Frame tại vị trí ${i} bị hỏng (không phải object).`
      );
    }
    const tick = asFiniteNumber(frameRec.tick);
    if (tick === null) {
      throw new AdapterError(
        'CORRUPT_FILE',
        `Frame tại vị trí ${i} thiếu trường số "tick".`
      );
    }
    rawFramesWithTick.push({ tick, rec: frameRec });
  }
  rawFramesWithTick.sort((a, b) => a.tick - b.tick);

  const frames: FrameViewModel[] = [];
  const allEvents: EventEntry[] = [];
  let prevPriceMap = new Map<string, number | null>();

  for (const { tick, rec } of rawFramesWithTick) {
    const view = asRecord(rec.view);
    const city = asRecord(view?.city);

    const inventory = asNumberRecord(view?.inventory);
    const cityTreasuryGoldMg = asFiniteNumber(city?.treasuryGoldMg);
    const prices = adaptPrices(view?.prices, inventory, meta.items, prevPriceMap);
    const events = adaptEvents(view?.events, tick);

    for (const ev of events) {
      allEvents.push(ev);
    }

    const adaptedFrame: FrameViewModel = {
      tick,
      hash: asNonEmptyString(rec.hash) ?? NA_LABEL,
      playerGoldMg: asFiniteNumber(view?.playerGoldMg),
      playerWorkerCount: asFiniteNumber(view?.playerWorkerCount),
      playerWorkerSlotsUsed: asFiniteNumber(view?.playerWorkerSlotsUsed),
      playerFaucetTotalMg: asFiniteNumber(view?.playerFaucetTotalMg),
      playerSinkTotalMg: asFiniteNumber(view?.playerSinkTotalMg),
      cityPopulation: asFiniteNumber(city?.population),
      cityLevel: asFiniteNumber(city?.level),
      cityTreasuryGoldMg,
      popSatisfiedTicks: asFiniteNumber(city?.popSatisfiedTicks),
      popShortageTicks: asFiniteNumber(city?.popShortageTicks),
      inventory,
      buildings: adaptBuildings(view?.buildings, buildingNameById),
      ship: adaptShip(view?.ship),
      prices,
      npcs: adaptNpcs(view?.npcs, npcMetaById, meta.trustBands),
      oris: adaptOris(view?.oris, cityTreasuryGoldMg),
      events,
    };

    frames.push(adaptedFrame);

    const nextPriceMap = new Map<string, number | null>();
    for (const p of prices) {
      nextPriceMap.set(p.itemId, p.displayMg);
    }
    prevPriceMap = nextPriceMap;
  }

  return {
    formatVersion: SUPPORTED_FORMAT_VERSION,
    meta,
    frames,
    allEvents,
  };
}

export function parseAndAdaptReplay(jsonText: string): ReplayDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new AdapterError('INVALID_JSON', `Không thể đọc JSON: ${detail}`);
  }
  return adaptReplayDocument(parsed);
}
