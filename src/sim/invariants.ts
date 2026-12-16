// src/sim/invariants.ts
// Pure, unit-testable conservation / sanity invariants. No state mutation, no
// randomness, no wall clock. Returns a list of violations; never throws.
//
// All balances are integer (items) or integer milli-gold; comparisons are exact.

import type {
  BuildingId,
  CheckpointSnapshot,
  GoldAccountId,
  GoldLedgerEntry,
  InvariantViolation,
  ItemId,
  ItemLedgerEntry,
  NPCId,
  PopulationChangeRecord,
  PriceState,
} from './state';
import { BALANCE, getCityLevel, getBuilding } from './balance';
import { isValidPrice } from './market';
import { getLevelForPop } from './population';

export interface InvariantCheckInput {
  seed: number;
  tick: number;
  start: CheckpointSnapshot;
  end: CheckpointSnapshot;
  itemEntries: ItemLedgerEntry[];
  goldEntries: GoldLedgerEntry[];
  cityLevel: number;
  populationChanges: PopulationChangeRecord[];
  shipCapacity: number;
  buildings: { id: BuildingId; workerCount: number }[];
  playerWorkerCount: number;
  prices?: Readonly<Record<ItemId, PriceState>>;
  previousPrices?: Readonly<Record<ItemId, PriceState>>;
  orisPrices?: Readonly<Record<ItemId, PriceState>>;
  previousOrisPrices?: Readonly<Record<ItemId, PriceState>>;
}

/** Snapshot the conserved balances of a state (gold + items per account). */
export function snapshotBalances(s: {
  tick: number;
  player: { gold: number; inventory: Record<ItemId, number>; ship: { cargo: Record<ItemId, number> } };
  npcs: { id: NPCId; inventory: Record<ItemId, number> }[];
  city: {
    gold: number;
    population: number;
    level: number;
    populationChanges: PopulationChangeRecord[];
  };
}): CheckpointSnapshot {
  return {
    tick: s.tick,
    gold: { player: s.player.gold, oris_treasury: s.city.gold },
    items: {
      player: { ...s.player.inventory } as Record<ItemId, number>,
      ship: { ...s.player.ship.cargo } as Record<ItemId, number>,
      oris: { ...s.npcs.find((npc) => npc.id === 'oris')!.inventory } as Record<ItemId, number>,
    },
    population: s.city.population,
    level: s.city.level,
    populationChangesCount: s.city.populationChanges.length,
  };
}

const REAL_GOLD_ACCOUNTS: readonly GoldAccountId[] = ['player', 'oris_treasury'];

export function checkInvariants(input: InvariantCheckInput): InvariantViolation[] {
  const violations: InvariantViolation[] = [];
  const report = (invariant: string, entity: string, message: string): void => {
    violations.push({
      seed: input.seed,
      tick: input.tick,
      entity,
      invariant,
      message,
    });
  };

  checkNegativeInventory(input, report);
  checkItemConservation(input, report);
  checkTransformBalance(input, report);
  checkGoldConservation(input, report);
  checkDuplicateTransactions(input, report);
  checkCapacity(input, report);
  checkWorkerAssignment(input, report);
  checkPopulationInvariant(input, report);
  checkPrices(input.previousPrices, 'incoming', report);
  checkPrices(input.prices, 'current', report);
  checkPrices(input.previousOrisPrices, 'incoming', report, 'oris');
  checkPrices(input.orisPrices, 'current', report, 'oris');

  return violations;
}

type Reporter = (invariant: string, entity: string, message: string) => void;

function checkPrices(
  prices: InvariantCheckInput['prices'],
  phase: 'incoming' | 'current',
  report: Reporter,
  port: 'home' | 'oris' = 'home'
): void {
  if (!prices) return;
  for (const item of BALANCE.items) {
    const entry = prices[item.id];
    if (entry && !isValidPrice(entry.display)) {
      report('invalid_price', `${port}:${item.id}`, `${phase} display price ${String(entry.display)} must be finite and nonnegative`);
    } else if (
      entry &&
      (entry.display < BALANCE.m_min * item.p_base || entry.display > BALANCE.m_max * item.p_base)
    ) {
      report('price_out_of_bounds', `${port}:${item.id}`, `${phase} display price ${entry.display} is outside [m_min, m_max] x p_base`);
    }
  }
}

function checkNegativeInventory(input: InvariantCheckInput, report: Reporter): void {
  for (const [item, qty] of Object.entries(input.end.items.player) as [ItemId, number][]) {
    if (qty < 0) {
      report('negative_inventory', `player:${item}`, `player has ${qty} ${item}`);
    }
  }
  for (const [item, qty] of Object.entries(input.end.items.ship) as [ItemId, number][]) {
    if (qty < 0) {
      report('negative_inventory', `ship:${item}`, `ship has ${qty} ${item}`);
    }
  }
  for (const [item, qty] of Object.entries(input.end.items.oris ?? {}) as [ItemId, number][]) {
    if (qty < 0) {
      report('negative_inventory', `oris:${item}`, `Oris has ${qty} ${item}`);
    }
  }
}

function checkItemConservation(input: InvariantCheckInput, report: Reporter): void {
  const items = new Set<ItemId>();
  for (const key of Object.keys(input.start.items.player)) items.add(key as ItemId);
  for (const key of Object.keys(input.start.items.ship)) items.add(key as ItemId);
  for (const key of Object.keys(input.start.items.oris ?? {})) items.add(key as ItemId);
  for (const key of Object.keys(input.end.items.player)) items.add(key as ItemId);
  for (const key of Object.keys(input.end.items.ship)) items.add(key as ItemId);
  for (const key of Object.keys(input.end.items.oris ?? {})) items.add(key as ItemId);
  for (const e of input.itemEntries) items.add(e.item);

  for (const item of items) {
    const startTotal =
      (input.start.items.player[item] || 0) + (input.start.items.ship[item] || 0);
    const fullStartTotal = startTotal + (input.start.items.oris?.[item] || 0);
    const endTotal =
      (input.end.items.player[item] || 0) + (input.end.items.ship[item] || 0);
    const fullEndTotal = endTotal + (input.end.items.oris?.[item] || 0);
    let created = 0; // world -> account
    let destroyed = 0; // account -> void
    for (const e of input.itemEntries) {
      if (e.item !== item) continue;
      if (e.from === 'world') created += e.qty;
      if (e.to === 'void') destroyed += e.qty;
      // real->real transfers cancel globally; they are excluded by construction.
    }
    const expected = fullStartTotal + created - destroyed;
    if (fullEndTotal !== expected) {
      report(
        'item_conservation',
        item,
        `end ${fullEndTotal} != start ${fullStartTotal} + created ${created} - destroyed ${destroyed} (=${expected})`
      );
    }
  }
}

function checkTransformBalance(input: InvariantCheckInput, report: Reporter): void {
  const recipes = BALANCE.buildings
    .filter((b) => b.inputs.length > 0)
    .map((b) => ({
      input: b.inputs[0].item,
      inputQty: b.inputs[0].qty,
      output: b.output,
      outputQty: b.output_qty,
    }));

  for (const recipe of recipes) {
    let inputUnits = 0;
    let outputUnits = 0;
    for (const e of input.itemEntries) {
      if (e.reason !== 'transformation') continue;
      if (e.to === 'void' && e.item === recipe.input) {
        if (e.qty % recipe.inputQty !== 0) {
          report(
            'transform_balance',
            recipe.input,
            `consumed ${e.qty} ${recipe.input}, not a multiple of recipe qty ${recipe.inputQty}`
          );
          continue;
        }
        inputUnits += e.qty / recipe.inputQty;
      }
      if (e.from === 'world' && e.item === recipe.output) {
        if (e.qty % recipe.outputQty !== 0) {
          report(
            'transform_balance',
            recipe.output,
            `produced ${e.qty} ${recipe.output}, not a multiple of recipe qty ${recipe.outputQty}`
          );
          continue;
        }
        outputUnits += e.qty / recipe.outputQty;
      }
    }
    if (inputUnits !== outputUnits) {
      report(
        'transform_balance',
        `${recipe.input}->${recipe.output}`,
        `recipe consumed ${inputUnits} unit(s) but produced ${outputUnits} unit(s)`
      );
    }
  }
}

function checkGoldConservation(input: InvariantCheckInput, report: Reporter): void {
  for (const account of REAL_GOLD_ACCOUNTS) {
    const startGold =
      account === 'player' ? input.start.gold.player : input.start.gold.oris_treasury;
    const endGold =
      account === 'player' ? input.end.gold.player : input.end.gold.oris_treasury;
    let delta = 0;
    for (const e of input.goldEntries) {
      if (e.to === account) delta += e.amount;
      if (e.from === account) delta -= e.amount;
    }
    if (endGold !== startGold + delta) {
      report(
        'gold_conservation',
        account,
        `end ${endGold} != start ${startGold} + ledger ${delta} (=${startGold + delta})`
      );
    }
  }
}

function checkDuplicateTransactions(input: InvariantCheckInput, report: Reporter): void {
  const seenTxIds = new Set<number>();
  const seenCommandIds = new Set<number>();
  const seenFlows = new Set<string>();
  for (const e of input.goldEntries) {
    if (seenTxIds.has(e.txId)) {
      report('duplicate_transaction', e.reason, `txId ${e.txId} reused`);
    }
    seenTxIds.add(e.txId);

    if (e.commandId !== undefined) {
      if (seenCommandIds.has(e.commandId)) {
        report(
          'duplicate_transaction',
          `command:${e.commandId}`,
          `commandId ${e.commandId} reused`
        );
      }
      seenCommandIds.add(e.commandId);
    }

    // Internal double-booked revenue/expense: same (tick, reason, item) faucet
    // or sink without a command identity.
    if ((e.kind === 'faucet' || e.kind === 'sink') && e.commandId === undefined) {
      const flowKey = `${e.tick}:${e.reason}:${e.item ?? ''}`;
      if (seenFlows.has(flowKey)) {
        report(
          'duplicate_transaction',
          `${e.reason}${e.item ? ':' + e.item : ''}`,
          `duplicate flow ${flowKey}`
        );
      }
      seenFlows.add(flowKey);
    }
  }
}

function checkCapacity(input: InvariantCheckInput, report: Reporter): void {
  const capPerGood = getCityLevel(input.start.level).cap_per_good;
  for (const [item, qty] of Object.entries(input.end.items.player) as [ItemId, number][]) {
    // A downgrade can leave legal stock above the new cap. It may only drain.
    const limit = Math.max(capPerGood, input.start.items.player[item] ?? 0);
    if (qty > limit) {
      report(
        'capacity_exceeded',
        `player:${item}`,
        `player has ${qty} ${item} > allowed ${limit} (level cap ${capPerGood})`
      );
    }
  }
  const orisCap = getCityLevel(1).cap_per_good;
  for (const [item, qty] of Object.entries(input.end.items.oris ?? {}) as [ItemId, number][]) {
    if (qty > orisCap) {
      report('capacity_exceeded', `oris:${item}`, `Oris has ${qty} ${item} > level-1 cap ${orisCap}`);
    }
  }
  const shipTotal = Object.values(input.end.items.ship).reduce((a, b) => a + b, 0);
  if (shipTotal > input.shipCapacity) {
    report('capacity_exceeded', 'ship', `ship cargo ${shipTotal} > capacity ${input.shipCapacity}`);
  }
}

export function checkPopulationInvariant(
  input: InvariantCheckInput,
  report: Reporter
): void {
  const popConfig = BALANCE.population;
  if (!Number.isSafeInteger(input.end.population) || input.end.population < 0) {
    report('population_invalid', 'city', `population ${input.end.population} is negative or not a safe integer`);
  }
  if (getLevelForPop(input.end.population) !== input.end.level) {
    report(
      'population_level_mismatch',
      'city',
      `level ${input.end.level} does not match population ${input.end.population}`
    );
  }

  const checkpointCount = input.start.populationChangesCount;
  if (input.populationChanges.length < checkpointCount) {
    report('population_log_truncated', 'city', `population cause log has fewer than ${checkpointCount} checkpointed records`);
  }
  const records = input.populationChanges.slice(checkpointCount);
  if (input.end.population !== input.start.population && records.length === 0) {
    report('population_missing_cause', 'city', 'population changed without a cause record');
  }
  if (input.end.population === input.start.population && records.length === 1) {
    report('population_spurious_record', 'city', 'cause record exists without a population change');
  }

  if (records.length > 0) {
    if (records[0].prevPop !== input.start.population ||
        records[records.length - 1].newPop !== input.end.population) {
      report('population_chain_break', 'city', 'population cause records do not match checkpoint endpoints');
    }
    const checkpointTick = input.start.tick ?? 0;
    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      if (record.entity !== 'city') {
        report('population_wrong_entity', 'city', `cause record ${i} has entity ${record.entity}`);
      }
      if (i > 0 && record.prevPop !== records[i - 1].newPop) {
        report('population_chain_break', 'city', `record ${i} does not continue the preceding population`);
      }
      if (record.prevPop === record.newPop) {
        report('population_chain_break', 'city', `record ${i} has no population delta`);
      }
      const expectedLevel = getLevelForPop(record.prevPop);
      const expectedNewLevel = getLevelForPop(record.newPop);
      if (record.prevLevel !== expectedLevel || record.newLevel !== expectedNewLevel) {
        report(
          'population_level_mismatch',
          'city:record',
          `record levels ${record.prevLevel}->${record.newLevel} do not match populations ${record.prevPop}->${record.newPop}`
        );
      }
      const previousTick = i === 0 ? checkpointTick : records[i - 1].tick;
      if (!Number.isSafeInteger(record.tick) || record.tick <= checkpointTick ||
          record.tick <= previousTick || record.tick > input.tick) {
        report(
          'population_wrong_tick',
          'city',
          `record tick ${record.tick} must follow checkpoint ${checkpointTick} and previous tick ${previousTick}, up to ${input.tick}`
        );
      }
      if (record.cause === 'growth') {
        const expected = Math.floor(record.prevPop * popConfig.growth_factor_per_day);
        const declineExpected = Math.max(
          Math.floor(record.prevPop * (1 - popConfig.decline_pct_per_day)),
          popConfig.min_pop
        );
        if (record.newPop === declineExpected && record.newPop !== expected) {
          report('population_wrong_cause', 'city', 'record is labeled growth but matches the decline rule');
        }
        if (record.newPop !== expected) {
          report('population_wrong_amount', 'city', `growth result ${record.newPop} != ${expected}`);
        }
        if (record.satisfiedStreak < popConfig.consecutive_ticks_for_change) {
          report('population_premature', 'city', `growth streak ${record.satisfiedStreak} is too short`);
        }
        if (record.satisfiedStreak !== popConfig.consecutive_ticks_for_change) {
          report('population_wrong_streak', 'city', `growth streak ${record.satisfiedStreak} is not the configured trigger streak`);
        }
        if (record.shortageStreak !== 0) {
          report('population_wrong_streak', 'city', 'growth record has a nonzero shortage streak');
        }
      } else if (record.cause === 'decline') {
        const expected = Math.max(
          Math.floor(record.prevPop * (1 - popConfig.decline_pct_per_day)),
          popConfig.min_pop
        );
        const growthExpected = Math.floor(record.prevPop * popConfig.growth_factor_per_day);
        if (record.newPop === growthExpected && record.newPop !== expected) {
          report('population_wrong_cause', 'city', 'record is labeled decline but matches the growth rule');
        }
        if (record.newPop !== expected) {
          report('population_wrong_amount', 'city', `decline result ${record.newPop} != ${expected}`);
        }
        if (record.shortageStreak < popConfig.consecutive_ticks_for_change) {
          report('population_premature', 'city', `shortage streak ${record.shortageStreak} is too short`);
        }
        if (record.shortageStreak !== popConfig.consecutive_ticks_for_change) {
          report('population_wrong_streak', 'city', `shortage streak ${record.shortageStreak} is not the configured trigger streak`);
        }
        if (record.satisfiedStreak !== 0) {
          report('population_wrong_streak', 'city', 'decline record has a nonzero satisfied streak');
        }
      } else {
        report('population_wrong_cause', 'city', `unknown cause ${record.cause}`);
      }
    }
  }
}

function checkWorkerAssignment(input: InvariantCheckInput, report: Reporter): void {
  const total = input.buildings.reduce((a, b) => a + b.workerCount, 0);
  if (total > input.playerWorkerCount) {
    report(
      'worker_assignment',
      'player',
      `buildings have ${total} workers > player workerCount ${input.playerWorkerCount}`
    );
  }
  for (const b of input.buildings) {
    const def = getBuilding(b.id);
    if (b.workerCount > def.worker_slots) {
      report(
        'worker_assignment',
        b.id,
        `building ${b.id} has ${b.workerCount} workers > slots ${def.worker_slots}`
      );
    }
  }
}
