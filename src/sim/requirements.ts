import type { BuildingId } from './balance';
import { getBuilding } from './balance';
import { getDemand, getHouseholdConsumables } from './population';

/**
 * Estimate slice building counts from per-tick rates in balance.json.
 * The farm count intentionally follows R3's simplification (farms = bakeries),
 * rather than the exact upstream chain ceil(mills × mill_wheat_rate/farm_wheat_rate).
 */
export function computeRequiredBuildings(pop: number, level: number): Record<BuildingId, number> {
  const counts: Partial<Record<BuildingId, number>> = {
    nong_tra_lua: 0,
    coi_xay: 0,
    lo_banh: 0,
    ben_ca: 0,
  };

  const bakery = getBuilding('lo_banh');
  const mill = getBuilding('coi_xay');
  const bakeryRate = bakery.output_qty / bakery.cycle_ticks;
  const bakeries = Math.ceil(getDemand('banh_mi', pop) / bakeryRate);
  const bakeryFlourRate = bakery.inputs[0].qty / bakery.cycle_ticks;
  const millRate = mill.output_qty / mill.cycle_ticks;
  const mills = Math.ceil((bakeries * bakeryFlourRate) / millRate);

  counts.lo_banh = bakeries;
  counts.coi_xay = mills;
  counts.nong_tra_lua = bakeries;

  if (getHouseholdConsumables(level).includes('ca')) {
    const dock = getBuilding('ben_ca');
    const fishRate = dock.output_qty / dock.cycle_ticks;
    counts.ben_ca = Math.ceil(getDemand('ca', pop) / fishRate);
  }
  return counts as Record<BuildingId, number>;
}
