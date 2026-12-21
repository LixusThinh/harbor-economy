// client/src/adapter/types.ts
// Strongly-typed ViewModel interfaces consumed by renderer, playback, and UI.
// No module outside client/src/adapter/ reads raw exported JSON directly.

export const SUPPORTED_FORMAT_VERSION = 1 as const;
export const NA_LABEL = 'n/a';

export interface TrustBandDef {
  min: number;
  max: number;
  label: string;
  priceModifier: number | null;
}

export interface ItemMeta {
  id: string;
  name: string;
  pBaseMg: number | null;
  consumable: boolean;
}

export interface BuildingMeta {
  id: string;
  name: string;
  output: string | null;
  workerSlots: number | null;
}

export interface NpcMeta {
  id: string;
  name: string;
  role: string | null;
}

export interface ReplayMeta {
  seed: number | null;
  ticks: number | null;
  bot: string;
  every: number | null;
  startTick: number;
  goldScale: number;
  dayTicks: number;
  portDistanceTicks: number;
  items: ItemMeta[];
  buildings: BuildingMeta[];
  npcs: NpcMeta[];
  trustBands: TrustBandDef[];
}

export interface BuildingView {
  id: string;
  label: string;
  tileX: number;
  tileY: number;
  workerCount: number | null;
  progress: number | null;
}

export interface ShipView {
  id: string;
  x: number | null;
  y: number | null;
  cargo: Record<string, number>;
  cargoTotal: number;
  capacity: number | null;
  atHome: boolean | null;
  atOris: boolean | null;
  ticksToArrival: number | null;
}

export type PriceTrend = 'up' | 'down' | 'flat' | 'na';
export type PriceTier = 'good' | 'neutral' | 'low' | 'na';

export interface PriceView {
  itemId: string;
  name: string;
  displayMg: number | null;
  prevDisplayMg: number | null;
  deltaMg: number | null;
  pBaseMg: number | null;
  stock: number | null;
  sRef: number | null;
  trend: PriceTrend;
  tier: PriceTier;
}

export type TrustTone = 'danger' | 'warn' | 'neutral' | 'good' | 'ally' | 'na';

export interface NpcView {
  id: string;
  name: string;
  role: string | null;
  trust: number | null;
  trustBandLabel: string;
  trustTone: TrustTone;
  trustEmoji: string;
  priceModifier: number | null;
  nearThresholdWarning: boolean;
  goldMg: number | null;
  ships: number | null;
  lastInteractionTick: number | null;
}

export interface OrisView {
  /** Destination quotes are absent in legacy replay files. */
  displayMg?: Record<string, number | null>;
  treasuryGoldMg: number | null;
  inventory: Record<string, number> | null;
}

export interface EventEntry {
  tick: number;
  text: string;
}

export interface FrameViewModel {
  tick: number;
  hash: string;
  playerGoldMg: number | null;
  playerWorkerCount: number | null;
  playerWorkerSlotsUsed: number | null;
  playerFaucetTotalMg: number | null;
  playerSinkTotalMg: number | null;
  cityPopulation: number | null;
  cityLevel: number | null;
  cityTreasuryGoldMg: number | null;
  popSatisfiedTicks: number | null;
  popShortageTicks: number | null;
  inventory: Record<string, number> | null;
  buildings: BuildingView[];
  ship: ShipView | null;
  prices: PriceView[];
  npcs: NpcView[];
  oris: OrisView;
  events: EventEntry[];
}

export interface ReplayDocument {
  formatVersion: number;
  meta: ReplayMeta;
  frames: FrameViewModel[];
  allEvents: EventEntry[];
}
