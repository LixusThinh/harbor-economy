import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../src/sim/balance';
import { createSession, EngineSessionError, type Order } from '../src/engine';

function expectAtomicRejection(
  session: ReturnType<typeof createSession>,
  code: string,
  operation: () => unknown
): void {
  const before = JSON.stringify(session.snapshot());
  let caught: unknown;
  try {
    operation();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(EngineSessionError);
  expect((caught as EngineSessionError).code).toBe(code);
  expect((caught as Error).message.length).toBeGreaterThan(0);
  expect(JSON.stringify(session.snapshot())).toBe(before);
}

function sendToOrisWithCargo() {
  const session = createSession(42);
  session.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
  session.advance(BALANCE.ship.port_distance_ticks, { type: 'SEND_SHIP_TO_ORIS' });
  return session;
}

describe('engine order validation and atomicity', () => {
  it('rejects invalid order shapes, item ids, and quantities atomically', () => {
    const invalidOrders = [
      null,
      'SELL_AT_ORIS',
      { type: 'UNKNOWN' },
    ] as unknown as Order[];
    for (const order of invalidOrders) {
      const session = createSession(42);
      expectAtomicRejection(session, 'INVALID_ORDER', () => session.advance(1, order));
    }

    const invalidItems = ['', 'not-a-good', 42] as unknown[];
    for (const item of invalidItems) {
      const session = createSession(42);
      expectAtomicRejection(session, 'INVALID_ITEM', () =>
        session.advance(1, { type: 'LOAD_SHIP', item: item as string, qty: 1 })
      );
    }

    const invalidQuantities = [
      0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1',
    ] as unknown[];
    for (const qty of invalidQuantities) {
      const session = createSession(42);
      expectAtomicRejection(session, 'INVALID_QTY', () =>
        session.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: qty as number })
      );
    }
  });

  it('rejects invalid tick counts, including non-number values, without advancing', () => {
    const invalidTicks = [
      0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1',
    ] as unknown[];
    for (const ticks of invalidTicks) {
      const session = createSession(42);
      expectAtomicRejection(session, 'INVALID_TICKS', () => session.advance(ticks as number));
    }
  });

  it('rejects a load at Oris, in transit, without inventory, or over free ship capacity', () => {
    const atOris = sendToOrisWithCargo();
    expectAtomicRejection(atOris, 'SHIP_NOT_AT_HOME', () =>
      atOris.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 1 })
    );

    const inTransit = createSession(42);
    inTransit.advance(1, { type: 'SEND_SHIP_TO_ORIS' });
    expectAtomicRejection(inTransit, 'SHIP_IN_TRANSIT', () =>
      inTransit.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 1 })
    );

    const noInventory = createSession(42);
    expectAtomicRejection(noInventory, 'INSUFFICIENT_INVENTORY', () =>
      noInventory.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 51 })
    );

    const fulling = createSession(42);
    fulling.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    let safety = 0;
    while ((fulling.snapshot().inventory?.banh_mi ?? 0) < 31 && safety++ < 1000) {
      fulling.advance(1);
    }
    expect(fulling.snapshot().inventory?.banh_mi).toBeGreaterThanOrEqual(31);
    expectAtomicRejection(fulling, 'EXCESS_CARGO', () =>
      fulling.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 31 })
    );
  });

  it('rejects sells at home, in transit, and beyond available cargo', () => {
    const home = createSession(42);
    expectAtomicRejection(home, 'SHIP_NOT_AT_ORIS', () =>
      home.advance(1, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 1 })
    );

    const transit = createSession(42);
    transit.advance(1, { type: 'SEND_SHIP_TO_ORIS' });
    expectAtomicRejection(transit, 'SHIP_NOT_AT_ORIS', () =>
      transit.advance(1, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 1 })
    );

    const atOris = sendToOrisWithCargo();
    expectAtomicRejection(atOris, 'INSUFFICIENT_CARGO', () =>
      atOris.advance(1, { type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 21 })
    );
  });

  it('rejects duplicate or wrong-port trips atomically', () => {
    const outbound = createSession(42);
    outbound.advance(1, { type: 'SEND_SHIP_TO_ORIS' });
    expectAtomicRejection(outbound, 'SHIP_IN_TRANSIT', () =>
      outbound.advance(1, { type: 'SEND_SHIP_TO_ORIS' })
    );

    const atOris = sendToOrisWithCargo();
    expectAtomicRejection(atOris, 'SHIP_NOT_AT_HOME', () =>
      atOris.advance(1, { type: 'SEND_SHIP_TO_ORIS' })
    );

    const atHome = createSession(42);
    expectAtomicRejection(atHome, 'SHIP_NOT_AT_ORIS', () =>
      atHome.advance(1, { type: 'SEND_SHIP_HOME' })
    );

    const inbound = sendToOrisWithCargo();
    inbound.advance(1, { type: 'SEND_SHIP_HOME' });
    expectAtomicRejection(inbound, 'SHIP_IN_TRANSIT', () =>
      inbound.advance(1, { type: 'SEND_SHIP_HOME' })
    );
  });

  it('rejects unloading at the wrong port and when cargo is empty', () => {
    const empty = createSession(42);
    expectAtomicRejection(empty, 'NO_CARGO_TO_UNLOAD', () =>
      empty.advance(1, { type: 'UNLOAD_SHIP', item: 'banh_mi', qty: 1 })
    );

    const excessQuantity = createSession(42);
    excessQuantity.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    expectAtomicRejection(excessQuantity, 'INSUFFICIENT_CARGO', () =>
      excessQuantity.advance(1, { type: 'UNLOAD_SHIP', item: 'banh_mi', qty: 21 })
    );

    const transit = createSession(42);
    transit.advance(1, { type: 'LOAD_SHIP', item: 'banh_mi', qty: 20 });
    transit.advance(1, { type: 'SEND_SHIP_TO_ORIS' });
    expectAtomicRejection(transit, 'SHIP_IN_TRANSIT', () =>
      transit.advance(1, { type: 'UNLOAD_SHIP', item: 'banh_mi', qty: 1 })
    );

    const oris = sendToOrisWithCargo();
    expectAtomicRejection(oris, 'SHIP_NOT_AT_HOME', () =>
      oris.advance(1, { type: 'UNLOAD_SHIP', item: 'banh_mi', qty: 1 })
    );
  });
});
