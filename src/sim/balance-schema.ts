// src/sim/balance-schema.ts
// Structural validation for data/balance.json.
//
// This is deliberately NOT a balance checker: it only verifies that the file has the
// required fields with the right types and that every id cross-reference points at a
// known item / building / NPC. Concrete balance values (S_ref caps, m(ratio_max) ==
// m_min, ...) are checked by tools/verify_balance.js, never here.
//
// Extra fields are tolerated on purpose so the file can grow before this schema does.

import type { BuildingId, ItemId, NPCId } from './balance';

// Runtime counterparts of the union types declared in balance.ts.
// Declaring them as Record<Id, true> makes the compiler fail if a union member is
// added or removed without updating this list, so the validator cannot silently drift.
const ITEM_ID_FLAGS: Record<ItemId, true> = {
  lua_mi: true,
  bot_mi: true,
  banh_mi: true,
  go: true,
  van_go: true,
  ca: true,
  bong: true,
  vai: true,
  mia: true,
  rum: true,
};

const BUILDING_ID_FLAGS: Record<BuildingId, true> = {
  nong_tra_lua: true,
  coi_xay: true,
  lo_banh: true,
  lam_truong: true,
  xuong_cua: true,
  ben_ca: true,
  don_dien_bong: true,
  xuong_det: true,
  don_dien_mia: true,
  xuong_rum: true,
};

const NPC_ID_FLAGS: Record<NPCId, true> = {
  vela: true,
  roka: true,
  maren: true,
  oris: true,
};

const ITEM_IDS = Object.keys(ITEM_ID_FLAGS) as readonly ItemId[];
const BUILDING_IDS = Object.keys(BUILDING_ID_FLAGS) as readonly BuildingId[];
const NPC_IDS = Object.keys(NPC_ID_FLAGS) as readonly NPCId[];

const MISSING = Symbol('missing');

type FieldMap = Record<string, unknown>;
type ObjectCheck = (obj: FieldMap, path: string) => void;

function isRecord(value: unknown): value is FieldMap {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class BalanceValidator {
  readonly errors: string[] = [];

  validate(data: unknown): void {
    const root = this.asObject(data, 'balance');
    if (root === null) return;

    this.numberFields(root, 'balance', [
      'tick_seconds',
      'day_ticks',
      'start_gold',
      'spread',
      'wage_per_worker_per_tick',
      'm_min',
      'm_max',
      'price_smooth_alpha',
      'ratio_max',
      'slippage_window_ticks',
      'slippage_sell_min_factor',
      'slippage_buy_max_factor',
    ]);

    const ship = this.objectField(root, 'ship', 'balance');
    if (ship !== null) {
      this.numberFields(ship, 'balance.ship', [
        'capacity',
        'speed_tiles_per_tick',
        'port_distance_ticks',
        'round_trip_ticks',
        'upkeep_per_tick',
        'buy_cost',
      ]);
    }

    this.objectArray(root, 'price_table', 'balance', (entry, path) => {
      this.numberFields(entry, path, ['ratio', 'm']);
    });

    this.objectArray(root, 'items', 'balance', (item, path) => {
      this.enumField(item, 'id', path, ITEM_IDS, 'item id');
      this.stringField(item, 'name', path);
      this.numberFields(item, path, ['p_base', 'demand_baseline', 'decay', 'default_sref']);
    });

    this.enumArray(root, 'consumable_items', 'balance', ITEM_IDS, 'item id');

    this.objectArray(root, 'buildings', 'balance', (building, path) => {
      this.enumField(building, 'id', path, BUILDING_IDS, 'building id');
      this.stringField(building, 'name', path);
      this.objectArray(building, 'inputs', path, (input, inputPath) => {
        this.enumField(input, 'item', inputPath, ITEM_IDS, 'item id');
        this.numberFields(input, inputPath, ['qty']);
      });
      this.enumField(building, 'output', path, ITEM_IDS, 'item id');
      this.numberFields(building, path, [
        'output_qty',
        'cycle_ticks',
        'worker_slots',
        'storage',
        'build_cost',
        'unlock_level',
      ]);
    });

    this.objectArray(root, 'city_levels', 'balance', (level, path) => {
      this.numberFields(level, path, ['level', 'pop', 'cap_per_good']);
      this.enumArray(level, 'unlock', path, BUILDING_IDS, 'building id');
    });

    const population = this.objectField(root, 'population', 'balance');
    if (population !== null) {
      this.numberFields(population, 'balance.population', [
        'growth_factor_per_day',
        'decline_pct_per_day',
        'consecutive_ticks_for_change',
        'min_pop',
      ]);
    }

    this.objectArray(root, 'population_growth_requirements', 'balance', (req, path) => {
      this.numberFields(req, path, [
        'level',
        'pop',
        'build_cost',
        'worker_count',
        'daily_wage',
        'faucet_income_per_day',
      ]);
      this.stringArray(req, 'buildings', path);
    });

    this.objectArray(root, 'npcs', 'balance', (npc, path) => {
      this.enumField(npc, 'id', path, NPC_IDS, 'npc id');
      this.stringFields(npc, path, ['name', 'role', 'goal']);
      this.numberFields(npc, path, ['ambition', 'patience', 'risk', 'gold', 'ships']);
    });

    const trust = this.objectField(root, 'trust', 'balance');
    if (trust !== null) {
      this.numberFields(trust, 'balance.trust', [
        'min',
        'max',
        'start',
        'decay_factor_per_day',
        'decay_if_no_interaction_days',
        'cap_per_event',
        'cap_per_day_per_npc',
        'trade_gain_per_100_gold',
        'contract_complete',
        'gift',
        'repay_loan',
        'sell_dump_penalty_per_event',
        'sell_dump_penalty_per_500_gold',
        'tax_evade',
        'break_contract',
        'block_route',
        'attack_ship',
        'rumor_spread_per_npc',
      ]);
    }

    this.objectArray(root, 'trust_bands', 'balance', (band, path) => {
      this.numberFields(band, path, ['min', 'max', 'price_modifier']);
      this.stringField(band, 'label', path);
      this.optionalBooleanFields(band, path, [
        'no_sell_any_port',
        'no_sell_main_port',
        'block_route',
        'attack_if_gt_3_ships',
        'tax_5pct',
        'shared_vision',
        'exclusive_contract',
        'new_contract_if_ge_zero',
        'no_new_contract',
        'no_new_contract_if_lt_0',
      ]);
    });

    const win = this.objectField(root, 'win_conditions', 'balance');
    if (win !== null) {
      this.numberFields(win, 'balance.win_conditions', [
        'gold',
        'allied_npcs',
        'allied_threshold',
        'city_level',
        'max_play_hours',
      ]);
    }

    const lose = this.objectField(root, 'lose_conditions', 'balance');
    if (lose !== null) {
      this.numberFields(lose, 'balance.lose_conditions', [
        'bankrupt_ticks',
        'embargo_npc_count',
        'embargo_threshold',
        'city_pop_ticks',
        'city_pop_min',
      ]);
    }

    const marketMaker = this.objectField(root, 'market_maker', 'balance');
    if (marketMaker !== null) {
      this.numberFields(marketMaker, 'balance.market_maker', [
        'buy_trigger_ratio',
        'sell_trigger_ratio',
      ]);
    }

    const tax = this.objectField(root, 'tax', 'balance');
    if (tax !== null) {
      this.numberFields(tax, 'balance.tax', [
        'resident_per_day_per_pop',
        'route_rate',
        'route_reduced_rate',
      ]);
    }

    const loan = this.objectField(root, 'loan', 'balance');
    if (loan !== null) {
      this.numberFields(loan, 'balance.loan', ['max', 'interest_per_day', 'trigger_gold']);
    }

    const contract = this.objectField(root, 'contract_schema', 'balance');
    if (contract !== null) {
      this.stringArray(contract, 'fields', 'balance.contract_schema');
    }

    this.validateCashFlow(root);
  }

  private validateCashFlow(root: FieldMap): void {
    const cashFlow = this.objectField(root, 'cash_flow', 'balance');
    if (cashFlow === null) return;

    const faucet = this.objectField(cashFlow, 'faucet', 'balance.cash_flow');
    if (faucet !== null) {
      const consumerPayment = this.objectField(
        faucet,
        'consumer_payment',
        'balance.cash_flow.faucet'
      );
      if (consumerPayment !== null) {
        const path = 'balance.cash_flow.faucet.consumer_payment';
        this.stringFields(consumerPayment, path, ['formula', 'description']);
        this.numberFields(consumerPayment, path, ['k']);
      }
    }

    const sink = this.objectField(cashFlow, 'sink', 'balance.cash_flow');
    if (sink !== null) {
      this.stringFields(sink, 'balance.cash_flow.sink', [
        'build_cost',
        'wage',
        'ship_upkeep',
        'route_tax',
      ]);
    }

    this.objectArray(
      cashFlow,
      'gold_flow_per_day_by_level',
      'balance.cash_flow',
      (flow, path) => {
        this.numberFields(flow, path, [
          'level',
          'pop',
          'faucet_gold_per_day',
          'sink_gold_per_day',
          'net_gold_per_day',
        ]);
      }
    );

    const treasury = this.objectField(cashFlow, 'city_treasury_oris', 'balance.cash_flow');
    if (treasury !== null) {
      const path = 'balance.cash_flow.city_treasury_oris';
      this.numberFields(treasury, path, ['initial_gold']);
      this.stringField(treasury, 'refill_source', path);
      this.stringArray(treasury, 'uses', path);
    }
  }

  private describe(value: unknown): string {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value;
  }

  private asObject(value: unknown, path: string): FieldMap | null {
    if (!isRecord(value)) {
      this.errors.push(`${path}: expected object, got ${this.describe(value)}`);
      return null;
    }
    return value;
  }

  private required(obj: FieldMap, key: string, path: string): unknown {
    if (!(key in obj) || obj[key] === undefined) {
      this.errors.push(`${path}: missing required field "${key}"`);
      return MISSING;
    }
    return obj[key];
  }

  private numberField(obj: FieldMap, key: string, path: string): void {
    const value = this.required(obj, key, path);
    if (value === MISSING) return;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      this.errors.push(`${path}.${key}: expected number, got ${this.describe(value)}`);
    }
  }

  private numberFields(obj: FieldMap, path: string, keys: readonly string[]): void {
    for (const key of keys) this.numberField(obj, key, path);
  }

  private stringField(obj: FieldMap, key: string, path: string): void {
    const value = this.required(obj, key, path);
    if (value === MISSING) return;
    if (typeof value !== 'string') {
      this.errors.push(`${path}.${key}: expected string, got ${this.describe(value)}`);
    }
  }

  private stringFields(obj: FieldMap, path: string, keys: readonly string[]): void {
    for (const key of keys) this.stringField(obj, key, path);
  }

  private optionalBooleanFields(obj: FieldMap, path: string, keys: readonly string[]): void {
    for (const key of keys) {
      if (!(key in obj) || obj[key] === undefined) continue;
      if (typeof obj[key] !== 'boolean') {
        this.errors.push(`${path}.${key}: expected boolean, got ${this.describe(obj[key])}`);
      }
    }
  }

  private objectField(obj: FieldMap, key: string, path: string): FieldMap | null {
    const value = this.required(obj, key, path);
    if (value === MISSING) return null;
    return this.asObject(value, `${path}.${key}`);
  }

  private arrayField(obj: FieldMap, key: string, path: string): unknown[] | null {
    const value = this.required(obj, key, path);
    if (value === MISSING) return null;
    if (!Array.isArray(value)) {
      this.errors.push(`${path}.${key}: expected array, got ${this.describe(value)}`);
      return null;
    }
    return value;
  }

  private objectArray(
    obj: FieldMap,
    key: string,
    path: string,
    check: ObjectCheck
  ): void {
    const items = this.arrayField(obj, key, path);
    if (items === null) return;
    items.forEach((item, index) => {
      const itemPath = `${path}.${key}[${index}]`;
      const record = this.asObject(item, itemPath);
      if (record !== null) check(record, itemPath);
    });
  }

  private stringArray(obj: FieldMap, key: string, path: string): void {
    const items = this.arrayField(obj, key, path);
    if (items === null) return;
    items.forEach((item, index) => {
      if (typeof item !== 'string') {
        this.errors.push(
          `${path}.${key}[${index}]: expected string, got ${this.describe(item)}`
        );
      }
    });
  }

  private enumField(
    obj: FieldMap,
    key: string,
    path: string,
    allowed: readonly string[],
    kind: string
  ): void {
    const value = this.required(obj, key, path);
    if (value === MISSING) return;
    if (typeof value !== 'string') {
      this.errors.push(`${path}.${key}: expected string, got ${this.describe(value)}`);
      return;
    }
    if (!allowed.includes(value)) {
      this.errors.push(`${path}.${key}: unknown ${kind} "${value}"`);
    }
  }

  private enumArray(
    obj: FieldMap,
    key: string,
    path: string,
    allowed: readonly string[],
    kind: string
  ): void {
    const items = this.arrayField(obj, key, path);
    if (items === null) return;
    items.forEach((item, index) => {
      const itemPath = `${path}.${key}[${index}]`;
      if (typeof item !== 'string') {
        this.errors.push(`${itemPath}: expected string, got ${this.describe(item)}`);
        return;
      }
      if (!allowed.includes(item)) {
        this.errors.push(`${itemPath}: unknown ${kind} "${item}"`);
      }
    });
  }
}

/**
 * Structural validation of parsed balance data.
 *
 * Returns a list of human-readable errors, each prefixed with the JSON field path
 * (e.g. `balance.items[3].p_base: expected number, got string`). An empty array means
 * the data is structurally valid. Extra fields are intentionally ignored.
 */
export function validateBalance(data: unknown): string[] {
  const validator = new BalanceValidator();
  validator.validate(data);
  return validator.errors;
}
