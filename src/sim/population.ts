// src/sim/population.ts
// Population growth/decay.
// If 3600 consecutive satisfied ticks -> pop = floor(pop * growth_factor_per_day), reset counter.
// If 3600 consecutive shortage ticks -> pop = floor(pop * 0.9), reset counter.
// A single tick that breaks the chain resets the counter.

import type { ItemId } from './balance';
import { BALANCE, isConsumable } from './balance';

export interface PopulationResult {
  newPop: number;
  newLevel: number;
  satisfied: boolean;
  consecutiveSatisfied: number;
  consecutiveShortage: number;
  levelChanged: boolean;
}

export function getDemand(itemId: ItemId, pop: number): number {
  const item = BALANCE.items.find((i) => i.id === itemId);
  if (!item) return 0;
  return (pop / 1000) * item.demand_baseline;
}

export function getConsumableDemands(pop: number): Record<ItemId, number> {
  const demands: Record<ItemId, number> = {};
  for (const itemId of BALANCE.consumable_items) {
    demands[itemId] = getDemand(itemId, pop);
  }
  return demands;
}

export function checkSatisfaction(
  stock: Record<ItemId, number>,
  demands: Record<ItemId, number>,
  cityLevel: number
): boolean {
  // Only check consumables that are unlocked at current city level.
  // In the vertical slice (levels 1-2), only bread and fish are relevant.
  // Bread and fish are always available in slice.
  for (const itemId of BALANCE.consumable_items) {
    const d = demands[itemId];
    if (d <= 0) continue;
    if ((stock[itemId] || 0) < d) return false;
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
  let levelChanged = false;

  if (satisfied) {
    newConsecutiveSatisfied = consecutiveSatisfied + 1;
    newConsecutiveShortage = 0;
    if (newConsecutiveSatisfied >= consecutiveTicks) {
      newPop = Math.floor(pop * growth_factor_per_day);
      newConsecutiveSatisfied = 0;
      // Check level up
      const nextLevel = level + 1;
      const nextDef = BALANCE.city_levels.find((l) => l.level === nextLevel);
      if (nextDef && newPop >= nextDef.pop) {
        levelChanged = true;
      }
    }
  } else {
    newConsecutiveShortage = consecutiveShortage + 1;
    newConsecutiveSatisfied = 0;
    if (newConsecutiveShortage >= consecutiveTicks) {
      newPop = Math.floor(pop * (1 - decline_pct_per_day));
      newConsecutiveShortage = 0;
      if (newPop < min_pop) newPop = min_pop;
    }
  }

  return {
    newPop,
    newLevel: levelChanged ? level + 1 : level,
    satisfied,
    consecutiveSatisfied: newConsecutiveSatisfied,
    consecutiveShortage: newConsecutiveShortage,
    levelChanged,
  };
}

export function getLevelForPop(pop: number): number {
  let currentLevel = 1;
  for (const lv of BALANCE.city_levels) {
    if (pop >= lv.pop) currentLevel = lv.level;
  }
  return currentLevel;
}

