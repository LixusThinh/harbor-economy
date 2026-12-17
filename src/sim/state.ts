// src/sim/state.ts
// Serializable simulation state. Pure data, no methods.

import type { ItemId, BuildingId, NPCId } from './balance';
import { BALANCE, getCityLevel } from './balance';

// Re-export the id unions so other sim modules can import them from state.
export type { ItemId, BuildingId, NPCId } from './balance';

export interface BuildingInstance {
  id: BuildingId;
  tileX: number;
  tileY: number;
  progress: number;
  workerCount: number; // workers assigned to this building instance
}

export interface Ship {
  id: string;
  x: number; // tile position (0 = home port, port_distance = Oris)
  y: number;
  cargo: Record<ItemId, number>;
  capacity: number;
  atHome: boolean;
  atOris: boolean;
  ticksToArrival: number; // >0 means in transit
}

export interface PlayerAccount {
  gold: number; // integer milli-gold (mg)
  inventory: Record<ItemId, number>;
  workerCount: number;
  workerSlotsUsed: number;
  buildings: BuildingInstance[];
  ship: Ship;
  faucetTotal: number; // integer mg
  sinkTotal: number; // integer mg
  portSaleRevenue: number; // metrics only, integer mg
  portBuySpend: number; // metrics only, integer mg
}

export interface CityAccount {
  gold: number; // Oris treasury, integer mg
  dumpCount: number;
  population: number;
  level: number;
  faucetTotal: number; // integer mg
  sinkTotal: number; // integer mg
  popSatisfiedTicks?: number;
  popShortageTicks?: number;
  populationChanges: PopulationChangeRecord[];
}

export type PopulationCause = 'growth' | 'decline';
export interface PopulationChangeRecord {
  tick: number;
  entity: string;
  prevPop: number;
  newPop: number;
  cause: PopulationCause;
  satisfiedStreak: number;
  shortageStreak: number;
  prevLevel: number;
  newLevel: number;
}

export interface NPCAccount {
  id: NPCId;
  gold: number; // integer mg (static, from balance)
  inventory: Record<ItemId, number>;
  ships: number;
  trust: number; // [-100, 100]
  lastInteractionTick: number;
}

export interface TradeTrustVolume {
  boughtQty: number;
  boughtMg: number;
  soldQty: number;
  soldMg: number;
}

export interface PriceState {
  item: ItemId;
  stock: number; // S[c][g]
  sRef: number;
  display: number; // P_display
}

// ---- Ledger / double-entry account ids and entry shapes ----

export type ItemReason =
  | 'production'
  | 'consumption'
  | 'transformation'
  | 'transfer'
  | 'loss';

export type GoldKind = 'faucet' | 'internal_transfer' | 'sink';

export type GoldAccountId = 'player' | 'oris_treasury' | 'world' | 'void';
export type ItemAccountId = 'player' | 'ship' | 'oris' | 'world' | 'void';

export interface ItemLedgerEntry {
  tick: number;
  item: ItemId;
  from: ItemAccountId;
  to: ItemAccountId;
  qty: number; // non-negative integer
  reason: ItemReason;
}

export interface GoldLedgerEntry {
  tick: number;
  from: GoldAccountId;
  to: GoldAccountId;
  amount: number; // positive integer (Number.isSafeInteger)
  reason: string;
  kind: GoldKind;
  txId: number; // monotonic, never reused
  item?: ItemId; // set for item-scoped flows (e.g. consumer_payment)
  commandId?: number;
}

export interface LedgerState {
  items: ItemLedgerEntry[];
  gold: GoldLedgerEntry[];
  nextTxId: number;
}

export interface CheckpointSnapshot {
  tick?: number; // absent on snapshots serialized before population tick validation
  gold: { player: number; oris_treasury: number };
  items: { player: Record<ItemId, number>; ship: Record<ItemId, number>; oris: Record<ItemId, number> };
  population: number;
  level: number;
  populationChangesCount: number;
}

export interface InvariantViolation {
  seed: number;
  tick: number;
  entity: string;
  invariant: string;
  message: string;
}

export interface SimState {
  tick: number;
  seed: number;
  rngState: number;
  player: PlayerAccount;
  city: CityAccount;
  npcs: NPCAccount[];
  prices: Record<ItemId, PriceState>;
  orisPrices: Record<ItemId, PriceState>;
  // Slippage windows: Q_cum per item per port (home and Oris)
  slippageWindow: Record<string, number>; // key: `${port}:${itemId}`
  // Trust change tracking per day
  trustDayChange: Record<NPCId, number>; // key: npcId -> change this day
  giftedNpcDay: Record<NPCId, number>; // key: npcId -> game day of last successful gift
  trustTradeCarry: Record<NPCId, number>; // unconverted trade-trust units below 0.01 trust
  trustTradeVolume: Partial<Record<NPCId, Partial<Record<ItemId, TradeTrustVolume>>>>;
  trustTradeDesired: Partial<Record<NPCId, number>>; // integer centi-trust
  trustTradeGranted: Partial<Record<NPCId, number>>; // actual integer centi-trust added
  lastDay: number; // last day tick boundary processed
  eventLog: string[];
  // Money streams that produce fractional mg per tick: key `${account}:${item}:${reason}`
  // -> integer tenths-of-mg remainder (R10). Conserved, hashed.
  moneyRemainder: Record<string, number>;
  // Fractional item demand per tick: player item key or `<account>:<item>` -> integer 1/10000-item remainder.
  // Conserved, hashed.
  itemDemandRemainder: Record<string, number>;
  ledger: LedgerState;
  nextCommandId: number;
  appliedCommandIds: Record<number, 1>;
  invariantPeriod: number;
  invariantCheckpoint: CheckpointSnapshot;
  invariantViolations: InvariantViolation[];
}

export interface Action {
  id?: number;
  type:
    | 'BUILD'
    | 'HIRE_WORKER'
    | 'FIRE_WORKER'
    | 'LOAD_SHIP'
    | 'UNLOAD_SHIP'
    | 'SELL_AT_ORIS'
    | 'BUY_AT_ORIS'
    | 'SEND_SHIP_TO_ORIS'
    | 'SEND_SHIP_HOME'
    | 'GIFT'
    | 'REPAY_LOAN'
    | 'TAKE_LOAN';
  item?: ItemId;
  qty?: number;
  buildingId?: BuildingId;
  tileX?: number;
  tileY?: number;
  npcId?: NPCId;
  amount?: number;
}

export interface Contract {
  id: string;
  npcId: NPCId;
  item: ItemId;
  quantity: number;
  pricePerUnit: number;
  deadlineTick: number;
  advancePct: number;
  rewardTrust: number;
  penaltyTrust: number;
  status: 'active' | 'completed' | 'failed' | 'cancelled';
  advancePaid: boolean;
}

export interface ExtendedState extends SimState {
  contracts: Contract[];
  loan: { principal: number; interestPerDay: number; lastInterestTick: number };
  commandQueue: QueuedCommands[];
}

export interface QueuedCommands {
  tick: number;
  actions: Action[];
}

/** Fill required fields missing from serialized states created by older builds. */
export function ensureStateDefaults(state: ExtendedState): ExtendedState {
  state.trustDayChange ??= {} as Record<NPCId, number>;
  state.giftedNpcDay ??= {} as Record<NPCId, number>;
  state.trustTradeCarry ??= { oris: 0 } as Record<NPCId, number>;
  state.trustTradeVolume ??= { oris: {} };
  state.trustTradeDesired ??= { oris: 0 };
  state.trustTradeGranted ??= { oris: 0 };
  state.trustTradeVolume.oris ??= {};
  state.trustTradeDesired.oris ??= 0;
  state.trustTradeGranted.oris ??= 0;
  return state;
}

export function newExtendedState(seed: number): ExtendedState {
  const level1Pop = getCityLevel(1).pop;
  const orisInventory = Object.fromEntries(BALANCE.items.map((item) => [
    item.id,
    item.id === 'banh_mi'
      ? 200
      : item.demand_baseline > 0
        ? Math.round((level1Pop / 1000) * item.demand_baseline * BALANCE.day_ticks)
        : item.default_sref,
  ])) as Record<ItemId, number>;
  return {
    tick: 0,
    seed,
    rngState: (((seed >>> 0) | 0) || 0x9e3779b9),
    player: {
      gold: BALANCE.start_gold,
      inventory: {} as Record<ItemId, number>,
      workerCount: 0,
      workerSlotsUsed: 0,
      buildings: [],
      ship: {
        id: 'ship-1',
        x: 0,
        y: 0,
        cargo: {} as Record<ItemId, number>,
        capacity: BALANCE.ship.capacity,
        atHome: true,
        atOris: false,
        ticksToArrival: 0,
      },
      faucetTotal: 0,
      sinkTotal: 0,
      portSaleRevenue: 0,
      portBuySpend: 0,
    },
    city: {
      gold: BALANCE.cash_flow.city_treasury_oris.initial_gold,
      dumpCount: 0,
      population: level1Pop,
      level: 1,
      faucetTotal: 0,
      sinkTotal: 0,
      popSatisfiedTicks: 0,
      popShortageTicks: 0,
      populationChanges: [],
    },
    npcs: [{
      id: 'oris',
      gold: 0,
      inventory: orisInventory,
      ships: 1,
      trust: BALANCE.trust.start,
      lastInteractionTick: 0,
    }],
    prices: {} as Record<ItemId, PriceState>,
    orisPrices: {} as Record<ItemId, PriceState>,
    slippageWindow: {},
    trustDayChange: {} as Record<NPCId, number>,
    giftedNpcDay: {} as Record<NPCId, number>,
    trustTradeCarry: { oris: 0 } as Record<NPCId, number>,
    trustTradeVolume: { oris: {} },
    trustTradeDesired: { oris: 0 },
    trustTradeGranted: { oris: 0 },
    lastDay: 0,
    eventLog: [],
    moneyRemainder: {},
    itemDemandRemainder: {} as Record<ItemId, number>,
    ledger: { items: [], gold: [], nextTxId: 0 },
    nextCommandId: 0,
    appliedCommandIds: {},
    invariantPeriod: 1,
    invariantCheckpoint: {
      tick: 0,
      gold: {
        player: BALANCE.start_gold,
        oris_treasury: BALANCE.cash_flow.city_treasury_oris.initial_gold,
      },
      items: {
        player: {} as Record<ItemId, number>,
        ship: {} as Record<ItemId, number>,
        oris: { ...orisInventory },
      },
      population: level1Pop,
      level: 1,
      populationChangesCount: 0,
    },
    invariantViolations: [],
    contracts: [],
    loan: { principal: 0, interestPerDay: 0, lastInterestTick: 0 },
    commandQueue: [],
  };
}

/** Enqueue a single command to run when the state reaches `tick`. */
export function enqueue(state: ExtendedState, tick: number, action: Action): void {
  const entry = state.commandQueue.find((e) => e.tick === tick);
  if (entry) {
    entry.actions.push(action);
  } else {
    state.commandQueue.push({ tick, actions: [action] });
  }
}

// ---- Readonly view for event code ----
//
// Economic conservation fields (gold, inventory, cargo, money remainders, ledger,
// faucet/sink totals) are `readonly` so step/production mechanics cannot assign
// them directly and must go through the ledger. Non-conserved fields (progress,
// workerCount, population, prices, ship position, ...) stay mutable.

export interface ReadonlyShip {
  readonly id: string;
  x: number;
  y: number;
  readonly cargo: Record<ItemId, number>;
  readonly capacity: number;
  atHome: boolean;
  atOris: boolean;
  ticksToArrival: number;
}

export interface ReadonlyNPCAccount {
  readonly id: NPCId;
  readonly gold: number;
  readonly inventory: Record<ItemId, number>;
  readonly ships: number;
  trust: number;
  lastInteractionTick: number;
}

export interface ReadonlyState {
  tick: number;
  seed: number;
  rngState: number;
  player: {
    readonly gold: number;
    readonly inventory: Record<ItemId, number>;
    workerCount: number;
    workerSlotsUsed: number;
    buildings: BuildingInstance[];
    readonly ship: ReadonlyShip;
    readonly faucetTotal: number;
    readonly sinkTotal: number;
    portSaleRevenue: number;
    portBuySpend: number;
  };
  city: {
    readonly gold: number;
    dumpCount: number;
    population: number;
    level: number;
    readonly faucetTotal: number;
    readonly sinkTotal: number;
    popSatisfiedTicks?: number;
    popShortageTicks?: number;
    populationChanges: PopulationChangeRecord[];
  };
  npcs: ReadonlyNPCAccount[];
  prices: Record<ItemId, PriceState>;
  orisPrices: Record<ItemId, PriceState>;
  slippageWindow: Record<string, number>;
  trustDayChange: Record<NPCId, number>;
  giftedNpcDay: Record<NPCId, number>;
  trustTradeCarry: Record<NPCId, number>;
  trustTradeVolume: Partial<Record<NPCId, Partial<Record<ItemId, TradeTrustVolume>>>>;
  trustTradeDesired: Partial<Record<NPCId, number>>;
  trustTradeGranted: Partial<Record<NPCId, number>>;
  lastDay: number;
  eventLog: string[];
  contracts: Contract[];
  loan: { principal: number; interestPerDay: number; lastInterestTick: number };
  commandQueue: QueuedCommands[];
  nextCommandId: number;
  appliedCommandIds: Record<number, 1>;
  readonly moneyRemainder: Record<string, number>;
  readonly itemDemandRemainder: Record<string, number>;
  // Ledger entry lists / checkpoint / violations are bookkeeping mutated by the
  // ledger store and the invariant checker (step 8), not by event mechanics.
  ledger: LedgerState;
  readonly invariantPeriod: number;
  invariantCheckpoint: CheckpointSnapshot;
  invariantViolations: InvariantViolation[];
}
