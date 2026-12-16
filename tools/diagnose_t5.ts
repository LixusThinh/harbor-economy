import { BALANCE, type ItemId } from '../src/sim/balance';
import { buildInitialState } from '../src/cli/run';
import { getDemand } from '../src/sim/population';
import { BuilderBot, type PolicyObservation } from '../src/sim/policy';
import { DEFAULT_STEPS, step } from '../src/sim/step';
import { newExtendedState, type Action } from '../src/sim/state';
import { toGold } from '../src/sim/money';

let state = buildInitialState(1);
const bot = new BuilderBot();
const sampleTicks = new Set([3600, 7200, 10800, 14400]);

function observation(): PolicyObservation {
  const counts: Record<string, number> = {};
  for (const building of state.player.buildings) {
    counts[building.id] = (counts[building.id] || 0) + 1;
  }
  const demands = {} as Record<ItemId, number>;
  for (const item of BALANCE.consumable_items) demands[item] = getDemand(item, state.city.population);
  return {
    tick: state.tick,
    playerGold: state.player.gold,
    playerInventory: state.player.inventory,
    playerBuildings: Object.entries(counts).map(([id, count]) => ({ id, count })) as PolicyObservation['playerBuildings'],
    playerWorkerCount: state.player.workerCount,
    playerWorkerSlotsUsed: state.player.workerSlotsUsed,
    playerShipCargo: state.player.ship.cargo,
    playerShipCapacity: state.player.ship.capacity,
    playerShipAtHome: state.player.ship.atHome,
    playerShipAtOris: state.player.ship.atOris,
    orisStock: state.npcs.find((npc) => npc.id === 'oris')!.inventory,
    orisDisplayPrice: Object.fromEntries(
      Object.entries(state.orisPrices).map(([item, price]) => [item, price.display])
    ) as Record<ItemId, number>,
    trust: state.npcs.find((npc) => npc.id === 'oris')?.trust ?? 0,
    cityLevel: state.city.level,
    cityPop: state.city.population,
    demands,
  };
}

console.log('day,tick,pop,level,gold,port_sale_revenue');
for (let i = 0; i < 14400; i++) {
  const action = bot.act(observation());
  state = step(state, [{
    type: action.type,
    item: action.item,
    qty: action.qty,
    buildingId: action.buildingId,
    tileX: action.tileX,
    tileY: action.tileY,
    npcId: action.npcId,
    amount: action.amount,
  } as Action]).state;
  if (sampleTicks.has(state.tick)) {
    console.log([
      Math.floor(state.tick / BALANCE.day_ticks),
      state.tick,
      state.city.population,
      state.city.level,
      toGold(state.player.gold),
      toGold(state.player.portSaleRevenue),
    ].join(','));
  }
}

function runControlledTradeDemo(): void {
  let state = newExtendedState(1);
  state.player.ship.atHome = false;
  state.player.ship.atOris = true;
  state.player.ship.ticksToArrival = 0;
  state.player.ship.cargo.banh_mi = 20;

  const sale = step(state, [{
    id: 7001,
    type: 'SELL_AT_ORIS',
    item: 'banh_mi',
    qty: 20,
  }], [DEFAULT_STEPS[0]]);
  state = sale.state;
  const saleEntry = state.ledger.gold.find((entry) => entry.reason === 'port_sale');
  const saleTrustEvent = sale.events.find((event) => event.startsWith('Trust oris:'));
  console.log('\ncontrolled trade demo');
  console.log(`SELL_AT_ORIS revenue=${toGold(state.player.portSaleRevenue)} gold, Oris bread=${state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi}`);
  console.log(`port_sale ledger=${JSON.stringify(saleEntry)}`);
  console.log(`sell trust event=${saleTrustEvent}`);

  const buy = step(state, [{
    id: 7002,
    type: 'BUY_AT_ORIS',
    item: 'banh_mi',
    qty: 1,
  }], [DEFAULT_STEPS[0]]);
  state = buy.state;
  const buyEntry = state.ledger.gold.find((entry) => entry.reason === 'port_buy');
  console.log(`BUY_AT_ORIS cost=${toGold(buyEntry?.amount ?? 0)} gold, ship bread=${state.player.ship.cargo.banh_mi}`);
  console.log(`port_buy ledger=${JSON.stringify(buyEntry)}`);

  const sRef = getDemand('banh_mi', 200) * BALANCE.day_ticks;
  state.slippageWindow['oris:banh_mi'] = sRef;
  const dumping = step(state, [{
    id: 7003,
    type: 'SELL_AT_ORIS',
    item: 'banh_mi',
    qty: 1,
  }], [DEFAULT_STEPS[0]]);
  state = dumping.state;
  const dumpingEvent = dumping.events.find((event) => event.includes('(dumping)'));
  console.log(`dump sell Q_after/S_ref=${(sRef + 1)}/${sRef}, dumpCount=${state.city.dumpCount}, trust=${state.npcs.find((npc) => npc.id === 'oris')!.trust}`);
  console.log(`dump trust event=${dumpingEvent}`);
}

runControlledTradeDemo();
