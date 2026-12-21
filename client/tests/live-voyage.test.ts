import { resolveBuildingVisualPositions } from '../src/render/iso';
import { analyzeLaneClearance, buildAllSceneObstacles, HOME_COLS, HOME_ROWS } from '../src/render/sceneGeometry';
import { expect, it } from 'vitest';
import { createSession, prepareTradeState } from '../src/engine';
import { Voyage } from '../src/demo/voyage';

it('uses the destination quote even if the home quote differs', () => {
  const state = prepareTradeState(42);
  const v = new Voyage(createSession);
  expect(v.frame.oris.displayMg?.banh_mi).toBe(state.orisPrices.banh_mi.display);
});

it('replays the live voyage through UI actions, including a split sale', () => {
  function run(load: number, speed: number) {
    const v = new Voyage(createSession);
    v.speed = speed;
    expect(() => v.trade('LOAD_SHIP',51)).toThrow();
    v.trade('LOAD_SHIP',load);
    v.depart();
    const sail = () => {
      for (let i=0; i<2000 && !v.paused; i++) v.update(.25);
    };
    sail();
    expect(v.phase).toBe('oris');
    v.trade('SELL_AT_ORIS',10);
    v.trade('SELL_AT_ORIS',load-10);
    expect(v.salesMg).toBeGreaterThan(0);
    v.depart();
    sail();
    expect(v.phase).toBe('finished');
    expect(v.sold).toBe(load);
    expect(v.cargo).toBe(0);
    expect(v.log).toHaveLength(8);
    expect(v.log.join(' ')).not.toMatch(/cmd=|Trust oris|tick=|Tau den/);
    expect(v.settlement.salesMg).toBe(v.salesMg);
    expect(v.settlement.townMg! + v.salesMg!).toBe(v.settlement.netMg);
    return v.frame.hash;
  }
  const hash = run(20,30);
  expect(run(20,5)).toBe(hash);
  expect(run(50,30)).not.toBe(hash);
}, 20000);

it('keeps both lanes clear of obstacles on the live demo map', () => {
  const { buildings } = new Voyage(createSession).frame;
  const placed = resolveBuildingVisualPositions(buildings, HOME_COLS, HOME_ROWS);
  const obstacles = buildAllSceneObstacles(placed);
  for (const outbound of [true, false]) {
    const result = analyzeLaneClearance(outbound, obstacles, 600);
    expect(result.overlaps).toBe(false);
    expect(result.minDistance).toBeGreaterThanOrEqual(8);
  }
});

it.each([
  [20, 754360, 1830080, 2584440],
  [50, 1866119, 1714080, 3580199],
])('reconciles the treasury after selling %i loaves', (qty, salesMg, townMg, netMg) => {
  const v = new Voyage(createSession);
  v.speed = 30;
  v.trade('LOAD_SHIP', qty);
  for (const leg of ['outbound', 'returning']) {
    v.depart();
    for (let i = 0; i < 200 && !v.paused; i++) v.update(.25);
    if (leg === 'outbound') v.trade('SELL_AT_ORIS', qty);
  }
  expect(v.phase).toBe('finished');
  expect(v.settlement).toEqual({ salesMg, townMg, netMg });
  expect(v.log).toHaveLength(7);
});
