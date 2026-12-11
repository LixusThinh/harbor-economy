// tests/population.test.ts
// Pop: no growth if 1 tick shortage; growth after 3600 consecutive satisfied ticks.
import { describe, it, expect } from 'vitest';
import { tickPopulation, getConsumableDemands, checkSatisfaction } from '@/sim/population.js';

describe('population', () => {
  const DAY_TICKS = 3600;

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

  it('pop grows after 3600 consecutive satisfied', () => {
    let pop = 200;
    let consecSat = 0;
    let consecShort = 0;

    for (let i = 0; i < DAY_TICKS; i++) {
      const r = tickPopulation(pop, 1, true, consecSat, consecShort);
      pop = r.newPop;
      consecSat = r.consecutiveSatisfied;
      consecShort = r.consecutiveShortage;
    }
    // After 3600 satisfied ticks, pop should grow
    expect(pop).toBeGreaterThan(200);
    expect(consecSat).toBe(0); // reset after growth
  });

  it('pop declines after 3600 consecutive shortage', () => {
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
  });

  it('satisfaction checks all unlocked consumables', () => {
    const stock = { banh_mi: 10, ca: 0 } as any;
    const demands = { banh_mi: 5, ca: 5 };
    const satisfied = checkSatisfaction(stock, demands, 1);
    expect(satisfied).toBe(false);

    const stock2 = { banh_mi: 10, ca: 10 } as any;
    const satisfied2 = checkSatisfaction(stock2, demands, 1);
    expect(satisfied2).toBe(true);
  });

  it('getConsumableDemands returns positive for bread at pop 200', () => {
    const d = getConsumableDemands(200);
    expect(d['banh_mi']).toBe(0.2);
  });
});
