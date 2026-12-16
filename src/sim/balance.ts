// src/sim/balance.ts
// Loads data/balance.json and provides typed accessors.
// No business logic here — just data access.

import * as fs from 'fs';
import * as path from 'path';
import { validateBalance } from './balance-schema';
import { toMg } from './money';

export type ItemId =
  | 'lua_mi'
  | 'bot_mi'
  | 'banh_mi'
  | 'go'
  | 'van_go'
  | 'ca'
  | 'bong'
  | 'vai'
  | 'mia'
  | 'rum';

export type BuildingId =
  | 'nong_tra_lua'
  | 'coi_xay'
  | 'lo_banh'
  | 'lam_truong'
  | 'xuong_cua'
  | 'ben_ca'
  | 'don_dien_bong'
  | 'xuong_det'
  | 'don_dien_mia'
  | 'xuong_rum';

export type NPCId = 'vela' | 'roka' | 'maren' | 'oris';

export interface ItemDef {
  id: ItemId;
  name: string;
  p_base: number;
  demand_baseline: number;
  decay: number;
  default_sref: number;
}

export interface InputDef {
  item: ItemId;
  qty: number;
}

export interface BuildingDef {
  id: BuildingId;
  name: string;
  inputs: InputDef[];
  output: ItemId;
  output_qty: number;
  cycle_ticks: number;
  worker_slots: number;
  storage: number;
  build_cost: number;
  unlock_level: number;
}

export interface CityLevelDef {
  level: number;
  pop: number;
  cap_per_good: number;
  unlock: BuildingId[];
}

export interface PopulationGrowthRequirement {
  level: number;
  pop: number;
  buildings: string[];
  build_cost: number;
  worker_count: number;
  daily_wage: number;
  faucet_income_per_day: number;
}

export interface NPCDef {
  id: NPCId;
  name: string;
  role: string;
  ambition: number;
  patience: number;
  risk: number;
  gold: number;
  ships: number;
  goal: string;
}

export interface TrustBand {
  min: number;
  max: number;
  label: string;
  price_modifier: number;
  no_sell_any_port?: boolean;
  no_sell_main_port?: boolean;
  block_route?: boolean;
  attack_if_gt_3_ships?: boolean;
  tax_5pct?: boolean;
  shared_vision?: boolean;
  exclusive_contract?: boolean;
  new_contract_if_ge_zero?: boolean;
  no_new_contract?: boolean;
  no_new_contract_if_lt_0?: boolean;
}

export interface WinConditions {
  gold: number;
  allied_npcs: number;
  allied_threshold: number;
  city_level: number;
  max_play_hours: number;
}

export interface LoseConditions {
  bankrupt_ticks: number;
  embargo_npc_count: number;
  embargo_threshold: number;
  city_pop_ticks: number;
  city_pop_min: number;
}

export interface MarketMakerDef {
  buy_trigger_ratio: number;
  sell_trigger_ratio: number;
}

export interface TaxDef {
  resident_per_day_per_pop: number;
  route_rate: number;
  route_reduced_rate: number;
}

export interface LoanDef {
  max: number;
  interest_per_day: number;
  trigger_gold: number;
}

export interface ContractSchema {
  fields: string[];
}

export interface CashFlowFaucet {
  consumer_payment: {
    formula: string;
    k: number;
    description: string;
  };
}

export interface CashFlowSink {
  build_cost: string;
  wage: string;
  ship_upkeep: string;
  route_tax: string;
}

export interface GoldFlowPerDay {
  level: number;
  pop: number;
  faucet_gold_per_day: number;
  sink_gold_per_day: number;
  net_gold_per_day: number;
}

export interface CityTreasuryOris {
  initial_gold: number;
  refill_source: string;
  uses: string[];
}

export interface CashFlowDef {
  faucet: CashFlowFaucet;
  sink: CashFlowSink;
  gold_flow_per_day_by_level: GoldFlowPerDay[];
  city_treasury_oris: CityTreasuryOris;
}

export interface Balance {
  tick_seconds: number;
  day_ticks: number;
  start_gold: number;
  ship: {
    capacity: number;
    speed_tiles_per_tick: number;
    port_distance_ticks: number;
    round_trip_ticks: number;
    upkeep_per_tick: number;
    buy_cost: number;
  };
  spread: number;
  wage_per_worker_per_tick: number;
  price_table: { ratio: number; m: number }[];
  m_min: number;
  m_max: number;
  price_smooth_alpha: number;
  ratio_max: number;
  slippage_window_ticks: number;
  slippage_sell_min_factor: number;
  slippage_buy_max_factor: number;
  items: ItemDef[];
  consumable_items: ItemId[];
  buildings: BuildingDef[];
  city_levels: CityLevelDef[];
  population: {
    growth_factor_per_day: number;
    decline_pct_per_day: number;
    consecutive_ticks_for_change: number;
    min_pop: number;
  };
  population_growth_requirements: PopulationGrowthRequirement[];
  npcs: NPCDef[];
  trust: {
    min: number;
    max: number;
    start: number;
    decay_factor_per_day: number;
    decay_if_no_interaction_days: number;
    cap_per_event: number;
    cap_per_day_per_npc: number;
    trade_gain_per_100_gold: number;
    contract_complete: number;
    gift: number;
    repay_loan: number;
    sell_dump_penalty_per_event: number;
    sell_dump_penalty_per_500_gold: number;
    tax_evade: number;
    break_contract: number;
    block_route: number;
    attack_ship: number;
    rumor_spread_per_npc: number;
  };
  trust_bands: TrustBand[];
  win_conditions: WinConditions;
  lose_conditions: LoseConditions;
  market_maker: MarketMakerDef;
  tax: TaxDef;
  loan: LoanDef;
  contract_schema: ContractSchema;
  cash_flow: CashFlowDef;
}

export const DEFAULT_BALANCE_PATH = path.join(__dirname, '..', '..', 'data', 'balance.json');

export function loadBalance(balancePath: string = DEFAULT_BALANCE_PATH): Balance {
  const raw = fs.readFileSync(balancePath, 'utf8');
  const data = JSON.parse(raw) as Balance;
  const errors = validateBalance(data);
  if (errors.length > 0) {
    throw new Error('balance.json is invalid:\n' + errors.join('\n'));
  }
  return convertGoldToMg(data);
}

/**
 * Convert every GOLD-denominated field to integer milli-gold (owner ruling R10).
 * Ratios / multipliers (spread, m, demand_baseline, decay, trust modifiers,
 * price_table m, interest_per_day, route rates) are NOT money and stay as-is.
 */
function convertGoldToMg(data: Balance): Balance {
  data.start_gold = toMg(data.start_gold);
  data.ship.upkeep_per_tick = toMg(data.ship.upkeep_per_tick);
  data.ship.buy_cost = toMg(data.ship.buy_cost);
  data.wage_per_worker_per_tick = toMg(data.wage_per_worker_per_tick);

  for (const item of data.items) {
    item.p_base = toMg(item.p_base);
  }
  for (const building of data.buildings) {
    building.build_cost = toMg(building.build_cost);
  }
  for (const npc of data.npcs) {
    npc.gold = toMg(npc.gold);
  }
  data.cash_flow.city_treasury_oris.initial_gold = toMg(
    data.cash_flow.city_treasury_oris.initial_gold
  );
  for (const req of data.population_growth_requirements) {
    req.build_cost = toMg(req.build_cost);
    req.daily_wage = toMg(req.daily_wage);
    req.faucet_income_per_day = toMg(req.faucet_income_per_day);
  }
  for (const flow of data.cash_flow.gold_flow_per_day_by_level) {
    flow.faucet_gold_per_day = toMg(flow.faucet_gold_per_day);
    flow.sink_gold_per_day = toMg(flow.sink_gold_per_day);
    flow.net_gold_per_day = toMg(flow.net_gold_per_day);
  }
  data.win_conditions.gold = toMg(data.win_conditions.gold);
  data.loan.max = toMg(data.loan.max);
  data.loan.trigger_gold = toMg(data.loan.trigger_gold);
  data.tax.resident_per_day_per_pop = toMg(data.tax.resident_per_day_per_pop);

  return data;
}

export const BALANCE: Balance = loadBalance();

export function getItem(id: ItemId): ItemDef {
  const it = BALANCE.items.find((i) => i.id === id);
  if (!it) throw new Error(`Unknown item: ${id}`);
  return it;
}

export function getBuilding(id: BuildingId): BuildingDef {
  const b = BALANCE.buildings.find((b) => b.id === id);
  if (!b) throw new Error(`Unknown building: ${id}`);
  return b;
}

export function getNPC(id: NPCId): NPCDef {
  const n = BALANCE.npcs.find((n) => n.id === id);
  if (!n) throw new Error(`Unknown NPC: ${id}`);
  return n;
}

export function getCityLevel(level: number): CityLevelDef {
  const lv = BALANCE.city_levels.find((l) => l.level === level);
  if (!lv) throw new Error(`Unknown city level: ${level}`);
  return lv;
}

export function getPopulationRequirement(level: number): PopulationGrowthRequirement {
  const req = BALANCE.population_growth_requirements.find((r) => r.level === level);
  if (!req) throw new Error(`Unknown population requirement level: ${level}`);
  return req;
}

export function getTrustBand(trust: number): TrustBand | undefined {
  return BALANCE.trust_bands.find((b) => trust >= b.min && trust < b.max);
}

export function getPriceTable() {
  return [...BALANCE.price_table].sort((a, b) => a.ratio - b.ratio);
}

export function isConsumable(itemId: ItemId): boolean {
  return BALANCE.consumable_items.includes(itemId);
}
