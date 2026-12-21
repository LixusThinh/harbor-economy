import { parseAndAdaptReplay } from '../src/adapter';
import type { CreateSession } from '../src/demo/contract';
import sample from './fixtures/sample-frames.json';

// UI test double only. No economic or price calculations.
export const fixture: CreateSession = (seed) => {
  const replay = parseAndAdaptReplay(JSON.stringify(sample));
  const frame = replay.frames[0];
  const ship = frame.ship!;
  const commodity = 'banh_mi';
  frame.inventory = { [commodity]: 40 };
  let returning = false;
  const meta = { ...replay.meta, seed, every: 1, portDistanceTicks: 60 };
  return {
    commodity,
    meta,
    snapshot: () => structuredClone(frame),
    advance(ticks, order) {
      if (ticks !== 1) throw new Error('Expected single tick');
      if (order && 'qty' in order) {
        const delta = order.type === 'LOAD_SHIP' ? order.qty : -order.qty;
        ship.cargoTotal += delta;
        ship.cargo[commodity] = ship.cargoTotal;
        if (order.type !== 'SELL_AT_ORIS') frame.inventory![commodity] -= delta;
      } else if (order) {
        returning = order.type === 'SEND_SHIP_HOME';
        ship.atHome = ship.atOris = false;
        ship.x = returning ? 60 : 0;
        ship.ticksToArrival = 60;
      }
      if (ship.ticksToArrival && --ship.ticksToArrival === 0) {
        ship.atHome = returning;
        ship.atOris = !returning;
        ship.x = returning ? 0 : 60;
      }
      frame.tick++;
      return structuredClone(frame);
    },
  };
};
