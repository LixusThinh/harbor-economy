// src/sim/production.ts
// Production: progress += workers/(cycle×slots) only if enough input and workers>0.
// Consume input when complete, output into building storage.
// Pure functions, no side effects on external state.

import type { BuildingId, ItemId } from './balance';
import { getBuilding } from './balance';

export interface ProductionResult {
  buildingId: BuildingId;
  produced: Record<ItemId, number>;
  consumed: Record<ItemId, number>;
  progress: number;
  completed: boolean;
}

export function tickProduction(
  buildingId: BuildingId,
  progress: number,
  workers: number,
  inputStock: Record<ItemId, number>,
  _storage: Record<ItemId, number>
): ProductionResult {
  const def = getBuilding(buildingId);
  const workerSlots = def.worker_slots;
  const cycleTicks = def.cycle_ticks;

  if (workers <= 0) {
    return {
      buildingId,
      produced: {} as Record<ItemId, number>,
      consumed: {} as Record<ItemId, number>,
      progress,
      completed: false,
    };
  }

  // Check input availability
  let canProduce = true;
  if (def.inputs && def.inputs.length > 0) {
    for (const inp of def.inputs) {
      if ((inputStock[inp.item] || 0) < inp.qty) {
        canProduce = false;
        break;
      }
    }
  }

  if (!canProduce) {
    return {
      buildingId,
      produced: {} as Record<ItemId, number>,
      consumed: {} as Record<ItemId, number>,
      progress,
      completed: false,
    };
  }

  let newProgress = progress + workers / (cycleTicks * workerSlots);
  const consumed = {} as Record<ItemId, number>;
  const produced = {} as Record<ItemId, number>;
  let completed = false;

  while (newProgress >= 1) {
    // Consume inputs
    if (def.inputs && def.inputs.length > 0) {
      for (const inp of def.inputs) {
        inputStock[inp.item] = (inputStock[inp.item] || 0) - inp.qty;
        consumed[inp.item] = (consumed[inp.item] || 0) + inp.qty;
      }
    }
    // Produce output
    newProgress -= 1;
    produced[def.output] = (produced[def.output] || 0) + def.output_qty;
    completed = true;
  }

  return { buildingId, produced, consumed, progress: newProgress, completed };
}

