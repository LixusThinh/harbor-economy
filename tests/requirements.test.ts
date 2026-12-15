import { describe, expect, it } from 'vitest';
import { computeRequiredBuildings } from '@/sim/requirements.js';

describe('derived production requirements', () => {
  it.each([
    [200, 1, { nong_tra_lua: 3, coi_xay: 2, lo_banh: 3, ben_ca: 0 }],
    [500, 2, { nong_tra_lua: 8, coi_xay: 6, lo_banh: 8, ben_ca: 12 }],
    [1250, 3, { nong_tra_lua: 19, coi_xay: 13, lo_banh: 19, ben_ca: 30 }],
    [3125, 4, { nong_tra_lua: 47, coi_xay: 32, lo_banh: 47, ben_ca: 75 }],
  ])('derives counts for population %i at level %i', (pop, level, expected) => {
    expect(computeRequiredBuildings(pop, level)).toEqual(expected);
  });
});
