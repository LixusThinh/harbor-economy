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
    return v.frame.hash;
  }
  const hash = run(20,30);
  expect(run(20,5)).toBe(hash);
  expect(run(50,30)).not.toBe(hash);
}, 20000);
