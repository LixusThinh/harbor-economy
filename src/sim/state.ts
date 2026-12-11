// src/sim/state.ts
// Serializable simulation state. Pure data, no methods.

import type { ItemId, BuildingId, NPCId } from './balance';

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
  gold: number;
  inventory: Record<ItemId, number>;
  workerCount: number;
  workerSlotsUsed: number;
  buildings: BuildingInstance[];
  ship: Ship;
  faucetTotal: number;
  sinkTotal: number;
}

export interface CityAccount {
  gold: number; // Oris treasury
  population: number;
  level: number;
  faucetTotal: number;
  sinkTotal: number;
  popSatisfiedTicks?: number;
  popShortageTicks?: number;
}

export interface NPCAccount {
  id: NPCId;
  gold: number;
  inventory: Record<ItemId, number>;
  ships: number;
  trust: number; // [-100, 100]
  lastInteractionTick: number;
}

export interface PriceState {
  item: ItemId;
  stock: number; // S[c][g]
  sRef: number;
  display: number; // P_display
}

export interface SimState {
  tick: number;
  seed: number;
  rngState: number;
  player: PlayerAccount;
  city: CityAccount;
  npcs: NPCAccount[];
  prices: Record<ItemId, PriceState>;
  // Slippage windows: Q_cum per item per port (home and Oris)
  slippageWindow: Record<string, number>; // key: `${port}:${itemId}`
  // Trust change tracking per day
  trustDayChange: Record<NPCId, number>; // key: npcId -> change this day
  lastDay: number; // last day tick boundary processed
  eventLog: string[];
}

export interface Action {
  type:
    | 'BUILD'
    | 'HIRE_WORKER'
    | 'FIRE_WORKER'
    | 'LOAD_SHIP'
    | 'UNLOAD_SHIP'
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

export function newExtendedState(seed: number): ExtendedState {
  return {
    tick: 0,
    seed,
    rngState: (((seed >>> 0) | 0) || 0x9e3779b9),
    player: {
      gold: 5000,
      inventory: {} as Record<ItemId, number>,
      workerCount: 0,
      workerSlotsUsed: 0,
      buildings: [],
      ship: {
        id: 'ship-1',
        x: 0,
        y: 0,
        cargo: {} as Record<ItemId, number>,
        capacity: 50,
        atHome: true,
        atOris: false,
        ticksToArrival: 0,
      },
      faucetTotal: 0,
      sinkTotal: 0,
    },
    city: {
      gold: 100000,
      population: 200,
      level: 1,
      faucetTotal: 0,
      sinkTotal: 0,
      popSatisfiedTicks: 0,
      popShortageTicks: 0,
    },
    npcs: [],
    prices: {} as Record<ItemId, PriceState>,
    slippageWindow: {},
    trustDayChange: {} as Record<NPCId, number>,
    lastDay: 0,
    eventLog: [],
    contracts: [],
    loan: { principal: 0, interestPerDay: 0, lastInterestTick: 0 },
    commandQueue: [],
  };
}

