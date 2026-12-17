import { describe, expect, it } from 'vitest';
import { newExtendedState, type ExtendedState } from '@/sim/state.js';
import { stateHash } from '@/sim/hash.js';
import { step, type StepFn } from '@/sim/step.js';
import { snapshotBalances } from '@/sim/invariants.js';

function assertCloneMatches(source: ExtendedState, clone: ExtendedState): void {
  expect(clone).not.toBe(source);
  expect(clone.player).not.toBe(source.player);
  expect(clone.player.inventory).not.toBe(source.player.inventory);
  expect(clone.player.ship.cargo).not.toBe(source.player.ship.cargo);
  expect(clone.city.populationChanges).not.toBe(source.city.populationChanges);
  expect(clone.ledger.items).not.toBe(source.ledger.items);
  expect(clone.commandQueue).not.toBe(source.commandQueue);
  expect(clone).toEqual(JSON.parse(JSON.stringify(source)));
}

describe('step state cloning and immutability', () => {
  it('E1 leaves the input state unchanged while applying default steps', () => {
    const state = newExtendedState(21);
    state.player.inventory.go = 4;
    state.player.ship.cargo.ca = 2;
    state.invariantCheckpoint = snapshotBalances(state);
    const before = JSON.stringify(state);

    const result = step(state, [{ type: 'LOAD_SHIP', item: 'go', qty: 2 }]);

    expect(JSON.stringify(state)).toBe(before);
    expect(result.state.player.inventory.go).toBe(2);
    expect(result.state.player.ship.cargo.go).toBe(2);
    expect(result.state.invariantViolations).toEqual([]);
  });

  it('E2 produces identical states, events, and ledgers for repeated steps', () => {
    const state = newExtendedState(22);
    state.player.gold = 10_000_000;
    state.invariantCheckpoint = snapshotBalances(state);
    const actions = [{ type: 'BUILD' as const, buildingId: 'nong_tra_lua' as const }];

    const first = step(state, actions);
    const second = step(state, actions);

    expect(stateHash(first.state)).toBe(stateHash(second.state));
    expect(first.events).toEqual(second.events);
    expect(first.state.ledger).toEqual(second.state.ledger);
  });

  it('E3 isolates nested mutations in both directions', () => {
    const state = newExtendedState(23);
    state.player.inventory.go = 3;
    const clone = step(state, [], [() => {}]).state;

    clone.player.inventory.go = 1;
    expect(state.player.inventory.go).toBe(3);
    state.player.inventory.go = 8;
    expect(clone.player.inventory.go).toBe(1);
  });

  it('E4 keeps retained history independent across later ticks', () => {
    const initial = newExtendedState(24);
    initial.player.inventory.ca = 7;
    initial.invariantCheckpoint = snapshotBalances(initial);
    const first = step(initial, []).state;
    const second = step(first, []).state;
    const firstSnapshot = JSON.stringify(first);

    second.player.inventory.ca = 0;
    second.player.ship.cargo.ca = 6;

    expect(JSON.stringify(first)).toBe(firstSnapshot);
    expect(initial.player.ship.cargo.ca).toBeUndefined();
  });

  it('E5 isolates sibling branches that share the same source state', () => {
    const state = newExtendedState(25);
    state.player.gold = 10_000_000;
    state.invariantCheckpoint = snapshotBalances(state);
    const left = step(state, [{ type: 'BUILD', buildingId: 'nong_tra_lua' }]).state;
    const right = step(state, [{ type: 'BUILD', buildingId: 'coi_xay' }]).state;

    expect(left.player.buildings.map((building) => building.id)).toEqual(['nong_tra_lua']);
    expect(right.player.buildings.map((building) => building.id)).toEqual(['coi_xay']);
    expect(state.player.buildings).toEqual([]);
    left.player.buildings[0].tileX = 77;
    expect(right.player.buildings[0].tileX).toBe(0);
  });

  it('E6 independently clones ledgers, accounts, prices, NPCs, and queued commands', () => {
    const state = newExtendedState(26);
    state.player.inventory.go = 10;
    state.player.ship.cargo.ca = 5;
    state.ledger.items.push({
      tick: 0, item: 'go', from: 'world', to: 'player', qty: 10, reason: 'production',
    });
    state.ledger.gold.push({
      tick: 0, from: 'world', to: 'player', amount: 25, reason: 'gift',
      kind: 'faucet', txId: 0,
    });
    state.prices.go = { item: 'go', stock: 10, sRef: 20, display: 1 };
    state.npcs[0].inventory.ca = 8;
    state.commandQueue.push({ tick: 5, actions: [{ type: 'GIFT', npcId: 'oris' }] });
    const clone = step(state, [], [() => {}]).state;

    clone.ledger.items[0].qty = 1;
    clone.ledger.gold[0].amount = 1;
    clone.player.inventory.go = 1;
    clone.player.ship.cargo.ca = 1;
    clone.prices.go.display = 9;
    clone.npcs[0].inventory.ca = 1;
    clone.commandQueue[0].actions[0].type = 'FIRE_WORKER';

    expect(state.ledger.items[0].qty).toBe(10);
    expect(state.ledger.gold[0].amount).toBe(25);
    expect(state.player.inventory.go).toBe(10);
    expect(state.player.ship.cargo.ca).toBe(5);
    expect(state.prices.go.display).toBe(1);
    expect(state.npcs[0].inventory.ca).toBe(8);
    expect(state.commandQueue[0].actions[0].type).toBe('GIFT');
  });

  it('E7 runs a custom StepFn against isolated nested state', () => {
    const state = newExtendedState(27);
    state.player.inventory.go = 4;
    const mutate: StepFn = ({ state: working }) => {
      working.player.inventory.go = 2;
      working.player.ship.cargo.go = 2;
    };

    const result = step(state, [], [mutate]);

    expect(state.player.inventory.go).toBe(4);
    expect(state.player.ship.cargo.go).toBeUndefined();
    expect(result.state.player.inventory.go).toBe(2);
    expect(result.state.player.ship.cargo.go).toBe(2);
  });

  it('E8 accepts old serialized state without optional population counters', () => {
    const parsed: ExtendedState = JSON.parse(JSON.stringify(newExtendedState(28)));
    delete parsed.city.popSatisfiedTicks;
    delete parsed.city.popShortageTicks;

    const oldState: ExtendedState = JSON.parse(JSON.stringify(parsed));
    const result = step(oldState, [], [() => {}]).state;

    expect(oldState.city).not.toHaveProperty('popSatisfiedTicks');
    expect(oldState.city).not.toHaveProperty('popShortageTicks');
    expect(result.city).not.toHaveProperty('popSatisfiedTicks');
    expect(result.city).not.toHaveProperty('popShortageTicks');
    expect(() => step(oldState, [])).not.toThrow();
  });

  it('E9 preserves future fields with JSON round-trip value semantics', () => {
    const base = newExtendedState(29);
    const state = Object.assign(base, {
      futureField: {
        z: undefined,
        nested: { 10: 'ten', 2: 'two', optional: undefined },
        values: [, undefined, Number.NaN, -0],
      },
    });
    const before = JSON.stringify(state);
    const observe: StepFn = ({ state: working }) => {
      const field = working as ExtendedState & {
        futureField: {
          nested: Record<string, unknown>;
          values: unknown[];
        };
      };
      field.futureField.nested['2'] = 'updated';
      field.futureField.values[0] = 'updated';
    };

    const result = step(state, [], [observe]);
    const clone = result.state as ExtendedState & {
      futureField: {
        nested: Record<string, unknown>;
        values: unknown[];
      };
    };

    expect(clone.futureField.nested).toEqual({ 2: 'updated', 10: 'ten' });
    expect(clone.futureField.values).toEqual(['updated', null, null, 0]);
    expect(Object.keys(clone.futureField.nested)).toEqual(['2', '10']);
    expect(Object.keys(clone.futureField)).toEqual(['nested', 'values']);
    expect(Object.keys(clone)).toEqual(Object.keys(JSON.parse(before)));
    expect(state.futureField.nested['2']).toBe('two');
    expect(state.futureField.values[0]).toBeUndefined();
    expect(JSON.stringify(state)).toBe(before);
    expect(clone.futureField).not.toBe(state.futureField);
  });

  it('E10 preserves JSON clone failure for cyclic input', () => {
    const state = newExtendedState(30);
    const circular = state as ExtendedState & { futureField: { self?: unknown } };
    circular.futureField = {};
    circular.futureField.self = circular.futureField;

    expect(() => step(circular, [])).toThrow(TypeError);
  });

  it('E10 preserves JSON clone failure for BigInt in extra state data', () => {
    const state = Object.assign(newExtendedState(33), { futureField: 1n });

    expect(() => step(state, [])).toThrow(TypeError);
  });

  it('preserves an extra own __proto__ key without changing the state prototype', () => {
    const state = newExtendedState(34);
    const extraValue = { marker: 'json-own-property' };
    Object.defineProperty(state, '__proto__', {
      value: extraValue,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    const before = JSON.stringify(state);

    const result = step(state, [], [() => {}]);
    const sourceProperty = Object.getOwnPropertyDescriptor(state, '__proto__');
    const resultProperty = Object.getOwnPropertyDescriptor(result.state, '__proto__');

    expect(resultProperty?.value).toEqual({ marker: 'json-own-property' });
    expect(resultProperty?.value).not.toBe(sourceProperty?.value);
    expect(Object.getPrototypeOf(result.state)).toBe(Object.prototype);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('clones and hashes the per-NPC fractional trust carry', () => {
    type CarryState = ExtendedState & { trustTradeCarry?: Record<string, number> };
    const state = newExtendedState(35) as CarryState;
    expect(state.trustTradeCarry).toEqual({ oris: 0 });
    const originalHash = stateHash(state);
    state.trustTradeCarry!.oris = 123;
    expect(stateHash(state)).not.toBe(originalHash);

    const clone = step(state, [], [() => {}]).state as CarryState;
    expect(clone.trustTradeCarry).toEqual({ oris: 123 });
    expect(clone.trustTradeCarry).not.toBe(state.trustTradeCarry);
    clone.trustTradeCarry!.oris = 456;
    expect(state.trustTradeCarry!.oris).toBe(123);
  });

  it('defaults the trust carry when stepping a state serialized before the field existed', () => {
    const legacy = JSON.parse(JSON.stringify(newExtendedState(36))) as ExtendedState;
    delete (legacy as unknown as Record<string, unknown>).trustTradeCarry;

    const result = step(legacy, [], [() => {}]).state;

    expect(legacy).not.toHaveProperty('trustTradeCarry');
    expect(result.trustTradeCarry).toEqual({ oris: 0 });
  });

  it('clones and hashes the daily per-item trade trust ledger and its centi-trust tracking', () => {
    const state = newExtendedState(37);
    state.trustTradeVolume.oris!.banh_mi = {
      boughtQty: 40,
      boughtMg: 800_000,
      soldQty: 10,
      soldMg: 190_000,
    };
    state.trustTradeDesired.oris = 600;
    state.trustTradeGranted.oris = 600;
    const initialHash = stateHash(state);
    state.trustTradeDesired.oris = 601;
    expect(stateHash(state)).not.toBe(initialHash);
    state.trustTradeDesired.oris = 600;
    state.trustTradeGranted.oris = 601;
    expect(stateHash(state)).not.toBe(initialHash);
    state.trustTradeGranted.oris = 600;
    state.trustTradeVolume.oris!.banh_mi!.soldMg++;
    expect(stateHash(state)).not.toBe(initialHash);
    state.trustTradeVolume.oris!.banh_mi!.soldMg--;
    const clone = step(state, [], [() => {}]).state;

    expect(clone.trustTradeVolume).toEqual(state.trustTradeVolume);
    expect(clone.trustTradeVolume).not.toBe(state.trustTradeVolume);
    expect(clone.trustTradeVolume.oris).not.toBe(state.trustTradeVolume.oris);
    expect(clone.trustTradeVolume.oris!.banh_mi).not.toBe(state.trustTradeVolume.oris!.banh_mi);
    expect(clone.trustTradeDesired).not.toBe(state.trustTradeDesired);
    expect(clone.trustTradeGranted).not.toBe(state.trustTradeGranted);

    clone.trustTradeVolume.oris!.banh_mi!.soldQty = 11;
    clone.trustTradeDesired.oris = 601;
    clone.trustTradeGranted.oris = 599;
    expect(state.trustTradeVolume.oris!.banh_mi!.soldQty).toBe(10);
    expect(state.trustTradeDesired.oris).toBe(600);
    expect(state.trustTradeGranted.oris).toBe(600);

    state.trustTradeVolume.oris!.banh_mi!.soldQty++;
    expect(stateHash(state)).not.toBe(initialHash);
  });

  it('negative control: the aliasing assertion rejects an intentionally shallow clone', () => {
    const source = newExtendedState(31);
    const shallow = { ...source };

    expect(() => assertCloneMatches(source, shallow)).toThrow();
  });

  it('negative control: the field-presence assertion rejects an intentionally omitted field', () => {
    const source = newExtendedState(32);
    const missing = JSON.parse(JSON.stringify(source)) as ExtendedState;
    delete (missing as Partial<ExtendedState>).loan;

    expect(() => assertCloneMatches(source, missing)).toThrow();
  });
});
