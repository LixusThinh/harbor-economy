// Population growth/decay and household satisfaction rules.

import type { ItemId } from './balance';
import { BALANCE } from './balance';

export interface PopulationResult {
  newPop: number;
  newLevel: number;
  satisfied: boolean;
  consecutiveSatisfied: number;
  consecutiveShortage: number;
  levelChanged: boolean;
  change: {
    prevPop: number;
    newPop: number;
    cause: 'growth' | 'decline';
    satisfiedStreak: number;
    shortageStreak: number;
    prevLevel: number;
    newLevel: number;
  } | null;
}

// GDD §2.2 household consumption ladder (structural design fact; see GDD_ISSUES.md)
const HOUSEHOLD_CONSUMABLE_UNLOCK_LEVEL: Partial<Record<ItemId, number>> = {
  banh_mi: 1,
  ca: 2,
  vai: 4,
  rum: 5,
};

// DECISIONS.md §9: level-3..5 buildings are outside the vertical slice.
const SLICE_MAX_BUILDING_LEVEL = 2;

function isProducibleInSlice(itemId: ItemId): boolean {
  const producer = BALANCE.buildings.find((b) => b.output === itemId);
  return !!producer && producer.unlock_level <= SLICE_MAX_BUILDING_LEVEL;
}

export function getHouseholdConsumables(level: number): ItemId[] {
  return BALANCE.consumable_items.filter((id) => {
    const unlock = HOUSEHOLD_CONSUMABLE_UNLOCK_LEVEL[id];
    return unlock !== undefined && unlock <= level && isProducibleInSlice(id);
  });
}

export function getDemand(itemId: ItemId, pop: number): number {
  const item = BALANCE.items.find((i) => i.id === itemId);
  if (!item) return 0;
  return (pop / 1000) * item.demand_baseline;
}

/** Demand for the configured consumable items, independent of household unlocks. */
export function getConsumableDemands(pop: number): Record<ItemId, number> {
  const demands = {} as Record<ItemId, number>;
  for (const itemId of BALANCE.consumable_items) {
    demands[itemId] = getDemand(itemId, pop);
  }
  return demands;
}

export function checkSatisfaction(
  stock: Record<ItemId, number>,
  pop: number,
  level: number
): boolean {
  for (const itemId of getHouseholdConsumables(level)) {
    if ((stock[itemId] || 0) < getDemand(itemId, pop)) return false;
  }
  return true;
}

export function tickPopulation(
  pop: number,
  level: number,
  satisfied: boolean,
  consecutiveSatisfied: number,
  consecutiveShortage: number
): PopulationResult {
  const { growth_factor_per_day, decline_pct_per_day, min_pop } = BALANCE.population;
  const consecutiveTicks = BALANCE.population.consecutive_ticks_for_change;
  let newConsecutiveSatisfied = 0;
  let newConsecutiveShortage = 0;
  let newPop = pop;
  let cause: 'growth' | 'decline' | undefined;
  let satisfiedStreak = 0;
  let shortageStreak = 0;

  if (satisfied) {
    newConsecutiveSatisfied = consecutiveSatisfied + 1;
    if (newConsecutiveSatisfied >= consecutiveTicks) {
      satisfiedStreak = newConsecutiveSatisfied;
      newPop = Math.floor(pop * growth_factor_per_day);
      cause = 'growth';
      newConsecutiveSatisfied = 0;
    }
  } else {
    newConsecutiveShortage = consecutiveShortage + 1;
    if (newConsecutiveShortage >= consecutiveTicks) {
      shortageStreak = newConsecutiveShortage;
      newPop = Math.max(Math.floor(pop * (1 - decline_pct_per_day)), min_pop);
      cause = 'decline';
      newConsecutiveShortage = 0;
    }
  }

  const newLevel = getLevelForPop(newPop);
  return {
    newPop,
    newLevel,
    satisfied,
    consecutiveSatisfied: newConsecutiveSatisfied,
    consecutiveShortage: newConsecutiveShortage,
    levelChanged: newLevel !== level,
    change: newPop === pop || !cause
      ? null
      : {
          prevPop: pop,
          newPop,
          cause,
          satisfiedStreak,
          shortageStreak,
          prevLevel: level,
          newLevel,
        },
  };
}

export function getLevelForPop(pop: number): number {
  let currentLevel = 1;
  for (const lv of BALANCE.city_levels) {
    if (pop >= lv.pop) currentLevel = lv.level;
  }
  return currentLevel;
}
