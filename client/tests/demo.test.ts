import { describe, expect, it } from 'vitest';
import { Voyage } from '../src/demo/voyage';
import { fixture } from './demoFixture';

describe('first voyage UI with a test session', () => {
  it('validates quantities, port and cargo before advancing', () => {
    const v = new Voyage(fixture);
    expect(() => v.depart()).toThrow();
    for (const q of [-1, 0, 1.5, NaN, Infinity, 41]) expect(() => v.trade('LOAD_SHIP', q)).toThrow();
    expect(() => v.trade('SELL_AT_ORIS', 1)).toThrow();
    expect(v.frame.tick).toBe(0);
    v.trade('LOAD_SHIP', 35);
    v.trade('UNLOAD_SHIP', 10);
    expect(v.cargo).toBe(25);
    expect(v.stock).toBe(15);
    expect(v.start.inventory?.banh_mi).toBe(40);
    v.depart();
    expect(() => v.depart()).toThrow();
    expect(() => v.trade('UNLOAD_SHIP', 5)).toThrow();
  });
  it('retains tick backlog, pauses at both ports and counts partial sales', () => {
    const v = new Voyage(fixture);
    v.trade('LOAD_SHIP', 20);
    v.depart();
    v.update(8);
    expect(v.frame.tick).toBe(14);
    v.paused = true;
    v.update(3);
    expect(v.frame.tick).toBe(14);
    v.paused = false;
    for (let i = 0; i < 10; i++) v.update(0);
    expect(v.phase).toBe('oris');
    expect(v.frame.tick).toBe(61);
    expect(v.paused).toBe(true);
    v.trade('SELL_AT_ORIS', 8);
    v.depart();
    for (let i = 0; i < 200; i++) v.update(0.1);
    expect(v.phase).toBe('finished');
    expect(v.sold).toBe(8);
    expect(v.cargo).toBe(12);
    expect(v.frame.tick).toBe(122);
    expect(new Voyage(fixture, v.seed).frame).toEqual(v.start);
  });
  it('does not advance on adapter rejection', () => {
    const v = new Voyage(fixture);
    v.session.advance = () => {
      throw new Error('rejected');
    };
    expect(() => v.trade('LOAD_SHIP', 2)).toThrow('rejected');
    expect(v.frame).toEqual(v.start);
  });
});
