import { BALANCE, getCityLevel, getItem, type ItemId } from '../../../src/sim/balance';
import { getDemand } from '../../../src/sim/population';
import { sellPrice } from '../../../src/sim/trade';
import type { Action, ExtendedState } from '../../../src/sim/state';
import { step } from '../../../src/sim/step';
import type { CreateSession, DemoSession, Order } from '../demo/contract';
import type { EventEntry, FrameViewModel, ReplayMeta } from '../adapter/types';
import { EngineSessionError } from './errors';
import { prepareTradeState, SESSION_COMMODITY } from './prepare';
import { buildFrame, buildMeta, currentPriceMap, deepCopy } from './snapshot';

function fail(code: string, message: string): never {
  throw new EngineSessionError(code, message);
}

function validateTicks(ticks: number): void {
  if (typeof ticks !== 'number' || !Number.isSafeInteger(ticks) || ticks < 1) {
    fail('INVALID_TICKS', `ticks must be a safe integer >= 1; received ${String(ticks)}`);
  }
}

function isOrderType(value: unknown): value is Order['type'] {
  return value === 'LOAD_SHIP' || value === 'UNLOAD_SHIP' || value === 'SELL_AT_ORIS' ||
    value === 'SEND_SHIP_TO_ORIS' || value === 'SEND_SHIP_HOME';
}

function validateOrder(raw: Order | undefined): Order | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || typeof raw !== 'object' || !isOrderType((raw as { type?: unknown }).type)) {
    fail('INVALID_ORDER', `order must be a known order object; received ${String(raw)}`);
  }
  const order = raw as Order;
  if (order.type === 'LOAD_SHIP' || order.type === 'UNLOAD_SHIP' || order.type === 'SELL_AT_ORIS') {
    if (typeof order.item !== 'string' || !order.item ||
        !BALANCE.items.some((item) => item.id === order.item)) {
      fail('INVALID_ITEM', `order item must be a known item id; received ${String(order.item)}`);
    }
    if (typeof order.qty !== 'number' || !Number.isSafeInteger(order.qty) || order.qty <= 0) {
      fail('INVALID_QTY', `order qty must be a positive safe integer; received ${String(order.qty)}`);
    }
  }
  return order;
}

function cargoTotal(state: ExtendedState): number {
  return Object.values(state.player.ship.cargo).reduce((total, qty) => total + qty, 0);
}

function requireDockedHome(state: ExtendedState, operation: string): void {
  const ship = state.player.ship;
  if (ship.ticksToArrival > 0) fail('SHIP_IN_TRANSIT', `${operation} rejected: ship is in transit`);
  if (!ship.atHome || ship.ticksToArrival !== 0) {
    fail('SHIP_NOT_AT_HOME', `${operation} requires the ship docked at home`);
  }
}

function validateAgainstState(state: ExtendedState, order: Order | undefined): void {
  if (!order) return;
  const ship = state.player.ship;
  switch (order.type) {
    case 'LOAD_SHIP': {
      requireDockedHome(state, order.type);
      if ((state.player.inventory[order.item as ItemId] ?? 0) < order.qty) {
        fail('INSUFFICIENT_INVENTORY', `LOAD_SHIP needs ${order.qty} ${order.item}; inventory is ${state.player.inventory[order.item as ItemId] ?? 0}`);
      }
      if (ship.capacity - cargoTotal(state) < order.qty) {
        fail('EXCESS_CARGO', `LOAD_SHIP qty ${order.qty} exceeds free ship capacity ${ship.capacity - cargoTotal(state)}`);
      }
      break;
    }
    case 'UNLOAD_SHIP': {
      requireDockedHome(state, order.type);
      if (cargoTotal(state) <= 0) fail('NO_CARGO_TO_UNLOAD', 'UNLOAD_SHIP requires cargo on board');
      if (order.qty > (ship.cargo[order.item as ItemId] ?? 0)) {
        fail('INSUFFICIENT_CARGO', `UNLOAD_SHIP needs ${order.qty} ${order.item}; cargo is ${ship.cargo[order.item as ItemId] ?? 0}`);
      }
      break;
    }
    case 'SELL_AT_ORIS':
      if (!ship.atOris || ship.ticksToArrival !== 0) {
        fail('SHIP_NOT_AT_ORIS', 'SELL_AT_ORIS requires the ship docked at Oris');
      }
      if (order.qty > (ship.cargo[order.item as ItemId] ?? 0)) {
        fail('INSUFFICIENT_CARGO', `SELL_AT_ORIS needs ${order.qty} ${order.item}; cargo is ${ship.cargo[order.item as ItemId] ?? 0}`);
      }
      break;
    case 'SEND_SHIP_TO_ORIS':
      if (ship.ticksToArrival > 0) fail('SHIP_IN_TRANSIT', 'ship is already in transit');
      if (!ship.atHome || ship.ticksToArrival !== 0) {
        fail('SHIP_NOT_AT_HOME', 'SEND_SHIP_TO_ORIS requires the ship docked at home');
      }
      break;
    case 'SEND_SHIP_HOME':
      if (ship.ticksToArrival > 0) fail('SHIP_IN_TRANSIT', 'ship is already in transit');
      if (!ship.atOris || ship.ticksToArrival !== 0) {
        fail('SHIP_NOT_AT_ORIS', 'SEND_SHIP_HOME requires the ship docked at Oris');
      }
      break;
  }
}

function toAction(order: Order | undefined): Action[] {
  if (!order) return [];
  switch (order.type) {
    case 'LOAD_SHIP':
    case 'SELL_AT_ORIS':
      return [{ type: order.type, item: order.item as ItemId, qty: order.qty }];
    case 'UNLOAD_SHIP':
      return [{ type: 'UNLOAD_SHIP' }];
    case 'SEND_SHIP_TO_ORIS':
    case 'SEND_SHIP_HOME':
      return [{ type: order.type }];
  }
}

function collectEvents(
  state: ExtendedState,
  stepEvents: string[],
  previousLogLength: number,
  target: EventEntry[]
): void {
  const seen = new Set<string>();
  const append = (text: string) => {
    if (seen.has(text)) return;
    seen.add(text);
    target.push({ tick: state.tick, text });
  };
  for (const text of stepEvents) append(text);
  for (let index = previousLogLength; index < state.eventLog.length; index++) append(state.eventLog[index]);
}

export function ensureNoNewInvariants(before: ExtendedState, after: ExtendedState): void {
  const violations = after.invariantViolations.slice(before.invariantViolations.length);
  if (violations.length > 0) {
    fail(
      'INVARIANT_VIOLATION',
      violations.map((violation) =>
        `seed=${violation.seed} tick=${violation.tick} entity=${violation.entity} ` +
        `invariant=${violation.invariant}: ${violation.message}`
      ).join('; ')
    );
  }
}

function verifyOrder(
  before: ExtendedState,
  after: ExtendedState,
  order: Order | undefined,
  firstStepEvents: string[]
): void {
  if (!order) return;
  const shipBefore = before.player.ship;
  const shipAfter = after.player.ship;
  const reject = (message: string): never => {
    const eventText = firstStepEvents.length ? `; sim events: ${firstStepEvents.join(' | ')}` : '';
    return fail('ORDER_REJECTED', `${order.type} was rejected or had an unexpected effect: ${message}${eventText}`);
  };
  switch (order.type) {
    case 'LOAD_SHIP': {
      for (const item of BALANCE.items) {
        const expected = (shipBefore.cargo[item.id] ?? 0) + (item.id === order.item ? order.qty : 0);
        if ((shipAfter.cargo[item.id] ?? 0) !== expected) {
          reject(`cargo ${item.id} expected ${expected}, got ${shipAfter.cargo[item.id] ?? 0}`);
        }
      }
      return;
    }
    case 'UNLOAD_SHIP': {
      const cap = getCityLevel(before.city.level).cap_per_good;
      let totalMoved = 0;
      for (const item of BALANCE.items) {
        const cargoBefore = shipBefore.cargo[item.id] ?? 0;
        const inventoryBefore = before.player.inventory[item.id] ?? 0;
        const expectedMoved = Math.max(0, Math.min(cargoBefore, cap - inventoryBefore));
        totalMoved += expectedMoved;
        const expectedCargo = cargoBefore - expectedMoved;
        if ((shipAfter.cargo[item.id] ?? 0) !== expectedCargo) {
          reject(`cargo ${item.id} expected ${expectedCargo}, got ${shipAfter.cargo[item.id] ?? 0}`);
        }
      }
      if (totalMoved <= 0) reject('no cargo could be moved into player storage');
      return;
    }
    case 'SEND_SHIP_TO_ORIS': {
      const ticks = Math.max(0, BALANCE.ship.port_distance_ticks - 1);
      if (shipAfter.atHome !== false || shipAfter.atOris !== false ||
          shipAfter.x !== 0 || shipAfter.ticksToArrival !== ticks) {
        reject(`expected outbound sea state x=0 ticksToArrival=${ticks}`);
      }
      return;
    }
    case 'SEND_SHIP_HOME': {
      const ticks = Math.max(0, BALANCE.ship.port_distance_ticks - 1);
      if (shipAfter.atHome !== false || shipAfter.atOris !== false ||
          shipAfter.x !== BALANCE.ship.port_distance_ticks || shipAfter.ticksToArrival !== ticks) {
        reject(`expected homeward sea state x=${BALANCE.ship.port_distance_ticks} ticksToArrival=${ticks}`);
      }
      return;
    }
    case 'SELL_AT_ORIS': {
      const fill = (shipBefore.cargo[order.item as ItemId] ?? 0) -
        (shipAfter.cargo[order.item as ItemId] ?? 0);
      if (fill <= 0) reject(`sale fill was ${fill}`);
      if (fill > order.qty) reject(`sale fill ${fill} exceeded request ${order.qty}`);
      if (fill < order.qty &&
          !firstStepEvents.some((event) =>
            event.startsWith(`Partial SELL_AT_ORIS o tick ${after.tick}: ${fill}/${order.qty} ${order.item}`))) {
        reject(`partial fill ${fill}/${order.qty} had no matching sim Partial event`);
      }

      const itemDef = getItem(order.item as ItemId);
      const sRef = itemDef.demand_baseline > 0
        ? getDemand(order.item as ItemId, getCityLevel(1).pop) * BALANCE.day_ticks
        : itemDef.default_sref;
      const stock = before.npcs.find((npc) => npc.id === 'oris')?.inventory[itemDef.id] ?? 0;
      const expected = sellPrice({
        port: 'oris',
        item: itemDef.id,
        stock,
        sRef,
        display: before.orisPrices[itemDef.id]?.display ?? itemDef.p_base,
      }, fill, after.tick % BALANCE.slippage_window_ticks === 0
        ? 0
        : (before.slippageWindow[`oris:${itemDef.id}`] ?? 0)).total;
      const actual = (after.player.gold - before.player.gold) -
        ((after.player.faucetTotal - before.player.faucetTotal) -
          (after.player.sinkTotal - before.player.sinkTotal));
      if (actual !== expected) reject(`sale proceeds expected ${expected} mg, got ${actual} mg`);
      return;
    }
  }
}

export const createSession: CreateSession = (seed): DemoSession => {
  const state = prepareTradeState(seed);
  const meta: ReplayMeta = buildMeta(seed, state.tick);
  let currentState = state;
  let frame = buildFrame(currentState, meta, [], new Map());

  return {
    meta,
    commodity: SESSION_COMMODITY,
    snapshot: () => deepCopy(frame),
    advance(ticks: number, rawOrder?: Order): FrameViewModel {
      validateTicks(ticks);
      const order = validateOrder(rawOrder);
      validateAgainstState(currentState, order);

      let candidate = currentState;
      const intervalEvents: EventEntry[] = [];
      const initialState = currentState;
      for (let index = 0; index < ticks; index++) {
        const before = candidate;
        const previousLogLength = before.eventLog.length;
        const result = step(before, index === 0 ? toAction(order) : []);
        candidate = result.state;
        ensureNoNewInvariants(before, candidate);
        collectEvents(candidate, result.events, previousLogLength, intervalEvents);
        if (index === 0) verifyOrder(initialState, candidate, order, result.events);
      }

      const nextPreviousPrices = currentPriceMap(frame);
      const nextFrame = buildFrame(candidate, meta, intervalEvents, nextPreviousPrices);
      currentState = candidate;
      frame = nextFrame;
      return deepCopy(frame);
    },
  };
};
