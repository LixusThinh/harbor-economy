import { BALANCE, getBuilding } from '../../src/sim/balance';
import { stateHash } from '../../src/sim/hash';
import { newExtendedState, type Action, type ExtendedState } from '../../src/sim/state';
import { step } from '../../src/sim/step';

function prepare(seed: number): { state: ExtendedState; actions: Action[]; slots: number; samples: object[] } {
  const actions: Action[] = [];
  for (let x = 0; x < 5; x++) {
    actions.push({ type: 'BUILD', buildingId: 'nong_tra_lua', tileX: x, tileY: 0 });
  }
  for (let x = 0; x < 3; x++) {
    actions.push({ type: 'BUILD', buildingId: 'coi_xay', tileX: x, tileY: 1 });
  }
  for (let x = 0; x < 4; x++) {
    actions.push({ type: 'BUILD', buildingId: 'lo_banh', tileX: x, tileY: 2 });
  }
  const slots = actions.reduce((sum, action) => sum + getBuilding(action.buildingId!).worker_slots, 0);
  for (let i = 0; i < slots; i++) actions.push({ type: 'HIRE_WORKER' });

  let state = step(newExtendedState(seed), actions).state;
  const samples: object[] = [];
  for (let tick = 0; tick < 100_000; tick++) {
    if ((state.player.inventory.banh_mi ?? 0) >= BALANCE.ship.capacity) {
      return { state, actions, slots, samples };
    }
    state = step(state, []).state;
    if (state.tick % 300 === 0) {
      samples.push({
        tick: state.tick,
        bread: state.player.inventory.banh_mi ?? 0,
        flour: state.player.inventory.bot_mi ?? 0,
        rice: state.player.inventory.lua_mi ?? 0,
      });
    }
  }
  throw new Error(
    `Warmup could not reach ship capacity: tick=${state.tick}, ` +
    `bread=${state.player.inventory.banh_mi ?? 0}, ` +
    `violations=${JSON.stringify(state.invariantViolations.slice(-3))}`
  );
}

function summary(state: ExtendedState, name: string, events: string[]) {
  const oris = state.npcs.find((npc) => npc.id === 'oris')!;
  return {
    stage: name,
    tick: state.tick,
    hash: stateHash(state),
    gold: state.player.gold,
    faucetTotal: state.player.faucetTotal,
    sinkTotal: state.player.sinkTotal,
    treasury: state.city.gold,
    breadInventory: state.player.inventory.banh_mi ?? 0,
    orisBread: oris.inventory.banh_mi ?? 0,
    ship: {
      x: state.player.ship.x,
      y: state.player.ship.y,
      cargoBread: state.player.ship.cargo.banh_mi ?? 0,
      capacity: state.player.ship.capacity,
      atHome: state.player.ship.atHome,
      atOris: state.player.ship.atOris,
      ticksToArrival: state.player.ship.ticksToArrival,
    },
    events,
  };
}

function run(seed: number, qty: number) {
  let state = prepare(seed).state;
  const stages: ReturnType<typeof summary>[] = [];
  const apply = (name: string, action?: Action) => {
    const result = step(state, action ? [action] : []);
    state = result.state;
    return summary(state, name, result.events);
  };

  stages.push(apply('load', { type: 'LOAD_SHIP', item: 'banh_mi', qty }));
  stages.push(apply('depart-oris', { type: 'SEND_SHIP_TO_ORIS' }));
  let arrival: ReturnType<typeof summary> | undefined;
  for (let tick = 1; tick < BALANCE.ship.port_distance_ticks; tick++) {
    arrival = apply('outbound-travel');
  }
  stages.push({ ...arrival!, stage: 'arrive-oris' });
  const orisBefore = state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi ?? 0;
  const goldBeforeSale = state.player.gold;
  const faucetBeforeSale = state.player.faucetTotal;
  const sinkBeforeSale = state.player.sinkTotal;
  stages.push(apply('sale', { type: 'SELL_AT_ORIS', item: 'banh_mi', qty }));
  const goldAfterSale = state.player.gold;
  const faucetAfterSale = state.player.faucetTotal;
  const sinkAfterSale = state.player.sinkTotal;
  const sale = {
    requested: qty,
    filled: qty - (state.player.ship.cargo.banh_mi ?? 0),
    proceedsMg: (goldAfterSale - goldBeforeSale) -
      ((faucetAfterSale - faucetBeforeSale) - (sinkAfterSale - sinkBeforeSale)),
    playerGoldBefore: goldBeforeSale,
    playerGoldAfter: goldAfterSale,
    orisInventoryBefore: orisBefore,
    orisInventoryAfter: state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi ?? 0,
  };
  stages.push(apply('depart-home', { type: 'SEND_SHIP_HOME' }));
  for (let tick = 1; tick < BALANCE.ship.port_distance_ticks; tick++) {
    arrival = apply('homeward-travel');
  }
  stages.push({ ...arrival!, stage: 'arrive-home' });

  return {
    requestedLoad: qty,
    sale,
    stages,
    final: summary(state, 'final', []),
  };
}

const prepared = prepare(42);
const handoff = {
  tick: prepared.state.tick,
  hash: stateHash(prepared.state),
  bread: prepared.state.player.inventory.banh_mi ?? 0,
  gold: prepared.state.player.gold,
  ship: prepared.state.player.ship,
};
const loads = [20, 40, 50].filter((qty) => handoff.bread >= qty).map((qty) => run(42, qty));
console.log(JSON.stringify({
  seed: 42,
  balance: {
    capacity: BALANCE.ship.capacity,
    portDistanceTicks: BALANCE.ship.port_distance_ticks,
    dayTicks: BALANCE.day_ticks,
  },
  warmup: {
    actions: prepared.actions,
    workerSlots: prepared.slots,
    handoff,
    productionSamples: prepared.samples,
  },
  loads,
}, null, 2));
