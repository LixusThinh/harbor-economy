// tests/population.test.ts
// Pop: no growth if 1 tick shortage; growth after the configured satisfied streak.
import { describe, it, expect } from 'vitest';
import {
  tickPopulation,
  getConsumableDemands,
  getHouseholdConsumables,
  checkSatisfaction,
} from '@/sim/population.js';
import { BALANCE } from '@/sim/balance.js';

describe('population', () => {
  const DAY_TICKS = BALANCE.population.consecutive_ticks_for_change;

  it('pop does not grow after 3599 satisfied + 1 shortage', () => {
    let pop = 200;
    let consecSat = 0;
    let consecShort = 0;

    // 3599 satisfied
    for (let i = 0; i < 3599; i++) {
      const r = tickPopulation(pop, 1, true, consecSat, consecShort);
      pop = r.newPop;
      consecSat = r.consecutiveSatisfied;
      consecShort = r.consecutiveShortage;
    }
    expect(pop).toBe(200); // not yet grown

    // 1 shortage resets
    const r = tickPopulation(pop, 1, false, consecSat, consecShort);
    expect(r.consecutiveSatisfied).toBe(0);
    expect(r.consecutiveShortage).toBe(1);
    expect(r.newPop).toBe(200);
  });

  it('pop grows after the configured consecutive satisfied streak and records the trigger', () => {
    let pop = 200;
    let consecSat = 0;
    let consecShort = 0;

    for (let i = 0; i < DAY_TICKS; i++) {
      const r = tickPopulation(pop, 1, true, consecSat, consecShort);
      pop = r.newPop;
      consecSat = r.consecutiveSatisfied;
      consecShort = r.consecutiveShortage;
    }
    expect(pop).toBeGreaterThan(200);
    expect(pop).toBe(Math.floor(200 * BALANCE.population.growth_factor_per_day));
    expect(consecSat).toBe(0); // reset after growth
    const transition = tickPopulation(200, 1, true, DAY_TICKS - 1, 0);
    expect(transition.change).toMatchObject({
      prevPop: 200,
      newPop: pop,
      cause: 'growth',
      satisfiedStreak: DAY_TICKS,
      shortageStreak: 0,
      prevLevel: 1,
      newLevel: 2,
    });
  });

  it('pop declines after the configured consecutive shortage streak and records the trigger', () => {
    let pop = 200;
    let consecSat = 0;
    let consecShort = 0;

    for (let i = 0; i < DAY_TICKS; i++) {
      const r = tickPopulation(pop, 1, false, consecSat, consecShort);
      pop = r.newPop;
      consecSat = r.consecutiveSatisfied;
      consecShort = r.consecutiveShortage;
    }
    expect(pop).toBeLessThan(200);
    expect(pop).toBe(Math.floor(200 * (1 - BALANCE.population.decline_pct_per_day)));
    const transition = tickPopulation(200, 1, false, 0, DAY_TICKS - 1);
    expect(transition.change).toMatchObject({
      prevPop: 200,
      newPop: pop,
      cause: 'decline',
      satisfiedStreak: 0,
      shortageStreak: DAY_TICKS,
    });
  });

  it('level 1 requires bread only; locked goods do not cause shortage', () => {
    const pop = 1000;
    expect(getHouseholdConsumables(1)).toEqual(['banh_mi']);
    expect(checkSatisfaction({ banh_mi: 1 }, pop, 1)).toBe(true);
    expect(checkSatisfaction({ banh_mi: 1, ca: 0, vai: 0, rum: 0 }, pop, 1)).toBe(true);
  });

  it('level 2 requires fish as well as bread', () => {
    const pop = 1000;
    expect(getHouseholdConsumables(2)).toEqual(['banh_mi', 'ca']);
    expect(checkSatisfaction({ banh_mi: 1 }, pop, 2)).toBe(false);
    expect(checkSatisfaction({ banh_mi: 1, ca: 0 }, pop, 2)).toBe(false);
    expect(checkSatisfaction({ banh_mi: 1, ca: 0.8 }, pop, 2)).toBe(true);
  });

  it('level 3 through 5 remain limited to slice-producible bread and fish', () => {
    for (const level of [3, 4, 5]) {
      expect(getHouseholdConsumables(level)).toEqual(['banh_mi', 'ca']);
    }
  });

  it('does not grow before the configured streak and resets opposing counters', () => {
    const short = tickPopulation(200, 1, true, DAY_TICKS - 2, 0);
    expect(short.newPop).toBe(200);
    expect(short.change).toBeNull();
    expect(tickPopulation(200, 1, false, DAY_TICKS - 1, 0)).toMatchObject({
      consecutiveSatisfied: 0,
      consecutiveShortage: 1,
    });
    expect(tickPopulation(200, 1, true, 0, DAY_TICKS - 1)).toMatchObject({
      consecutiveSatisfied: 1,
      consecutiveShortage: 0,
    });
  });

  it('recomputes levels across transitions and honors min population', () => {
    const growth = tickPopulation(1000, 3, true, DAY_TICKS - 1, 0);
    expect(growth.newLevel).toBe(4);
    const multiLevelGrowth = tickPopulation(
      BALANCE.city_levels[2].pop * 2,
      3,
      true,
      DAY_TICKS - 1,
      0
    );
    expect(multiLevelGrowth.newPop).toBe(5000);
    expect(multiLevelGrowth.newLevel).toBe(5);
    const decline = tickPopulation(500, 2, false, 0, DAY_TICKS - 1);
    expect(decline.newLevel).toBe(1);
    const min = tickPopulation(
      1,
      1,
      false,
      0,
      DAY_TICKS - 1
    );
    expect(min.newPop).toBe(BALANCE.population.min_pop);
  });

  it('repeats growth and decline only after a fresh full streak and recalculates demand', () => {
    let pop = 200;
    let satisfiedTicks = 0;
    let shortageTicks = 0;
    for (let i = 0; i < DAY_TICKS * 2; i++) {
      const result = tickPopulation(pop, 1, true, satisfiedTicks, shortageTicks);
      pop = result.newPop;
      satisfiedTicks = result.consecutiveSatisfied;
      shortageTicks = result.consecutiveShortage;
      if (i === DAY_TICKS - 1) expect(result.change?.newPop).toBe(500);
    }
    expect(pop).toBe(1250);
    expect(satisfiedTicks).toBe(0);
    const newDemand = getConsumableDemands(pop).banh_mi;
    expect(newDemand).toBe((pop / 1000) * 1);
    expect(tickPopulation(pop, 3, true, 0, 0).change).toBeNull();

    pop = 200;
    satisfiedTicks = 0;
    for (let i = 0; i < DAY_TICKS * 2; i++) {
      const result = tickPopulation(pop, 1, false, satisfiedTicks, shortageTicks);
      pop = result.newPop;
      satisfiedTicks = result.consecutiveSatisfied;
      shortageTicks = result.consecutiveShortage;
    }
    const expected = Math.floor(
      Math.floor(200 * (1 - BALANCE.population.decline_pct_per_day)) *
        (1 - BALANCE.population.decline_pct_per_day)
    );
    expect(pop).toBe(expected);
    expect(shortageTicks).toBe(0);
  });

  it('getConsumableDemands returns positive for bread at pop 200', () => {
    const d = getConsumableDemands(200);
    expect(d['banh_mi']).toBe(0.2);
  });
});
