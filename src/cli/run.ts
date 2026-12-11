// src/cli/run.ts
// CLI entry point for headless simulation.
// Usage:
//   npx ts-node src/cli/run.ts --seed 1 --ticks 10800 --bot builder
//   npx ts-node src/cli/run.ts --sweep --seeds 1000 --bot builder

import { ExtendedState, newExtendedState, Action } from '../sim/state';
import { step } from '../sim/step';
import { BALANCE } from '../sim/balance';
import { BuilderBot, LazyBot, PolicyObservation } from '../sim/policy';

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 0) {
        args[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        args[arg.slice(2)] = argv[++i];
      } else {
        args[arg.slice(2)] = 'true';
      }
    }
  }
  return args;
}

function makeBot(kind: string): any {
  if (kind === 'lazy') return new LazyBot();
  return new BuilderBot(); // default
}

function obsFromState(state: ExtendedState): PolicyObservation {
  const demands: Record<string, number> = {};
  for (const item of BALANCE.consumable_items) {
    const d = (state.city.population / 1000) *
      BALANCE.items.find((i) => i.id === item)!.demand_baseline;
    demands[item] = d;
  }
  const counts: Record<string, number> = {};
  for (const b of state.player.buildings) {
    counts[b.id] = (counts[b.id] || 0) + 1;
  }
  const buildingCounts: { id: string; count: number }[] = [];
  for (const [id, count] of Object.entries(counts)) {
    buildingCounts.push({ id, count });
  }

  return {
    tick: state.tick,
    playerGold: state.player.gold,
    playerInventory: state.player.inventory,
    playerBuildings: buildingCounts as any,
    playerWorkerCount: state.player.workerCount,
    playerWorkerSlotsUsed: state.player.workerSlotsUsed,
    playerShipCargo: state.player.ship.cargo,
    playerShipCapacity: state.player.ship.capacity,
    playerShipAtHome: state.player.ship.atHome,
    playerShipAtOris: state.player.ship.atOris,
    orisStock: state.player.inventory,
    orisDisplayPrice: {} as Record<string, number>,
    trust: 0,
    cityLevel: state.city.level,
    cityPop: state.city.population,
    demands,
  };
}

function stateHash(state: ExtendedState): string {
  const s = JSON.stringify({
    tick: state.tick,
    gold: state.player.gold,
    pop: state.city.population,
    level: state.city.level,
    inv: state.player.inventory,
    buildings: state.player.buildings.length,
  });
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function initialBuildings(): { id: string; tileX: number; tileY: number; progress: number; workerCount: number }[] {
  return [
    { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'nong_tra_lua', tileX: 1, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'coi_xay', tileX: 2, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'lo_banh', tileX: 3, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'ben_ca', tileX: 4, tileY: 0, progress: 0, workerCount: 0 },
  ];
}

function runSingle(seed: number, ticks: number, botKind: string): void {
  let state = newExtendedState(seed);
  const bot = makeBot(botKind);
  state.player.buildings = initialBuildings() as any;
  state.player.workerCount = 4;
  state.player.workerSlotsUsed = 4;

  console.log('tick,gold,pop,level,building_count,bread_stock,faucet_total,sink_total');

  let lastHash = '';
  for (let t = 0; t < ticks; t++) {
    const obs = obsFromState(state);
    const action = bot.act(obs);
    const simAction: Action = {
      type: action.type,
      item: action.item,
      qty: action.qty,
      buildingId: action.buildingId,
      tileX: action.tileX,
      tileY: action.tileY,
      npcId: action.npcId,
      amount: action.amount,
    };
    const result = step(state, [simAction]);
    state = result.state;

    if (t % 60 === 0 || t === ticks - 1) {
      const bread = state.player.inventory['banh_mi'] || 0;
      console.log(
        `${state.tick},${state.player.gold},${state.city.population},${state.city.level},${state.player.buildings.length},${bread},${state.player.faucetTotal},${state.player.sinkTotal}`
      );
    }
    const h = stateHash(state);
    if (t === ticks - 1) lastHash = h;
  }

  console.log(`\n# Final hash (seed=${seed}, ticks=${ticks}, bot=${botKind}): ${lastHash}`);
  console.log(`# Final gold: ${state.player.gold}`);
  console.log(`# Final pop: ${state.city.population} (level ${state.city.level})`);
}

function runSweep(seeds: number, ticks: number, botKind: string): void {
  let cap4Count = 0;
  let bankruptCount = 0;
  const finalGolds: number[] = [];

  for (let s = 1; s <= seeds; s++) {
    let state = newExtendedState(s);
    const bot = makeBot(botKind);
    state.player.buildings = initialBuildings() as any;
    state.player.workerCount = 4;
    state.player.workerSlotsUsed = 4;

    let reachedCap4 = false;

    for (let t = 0; t < ticks; t++) {
      const obs = obsFromState(state);
      const action = bot.act(obs);
      const simAction: Action = {
        type: action.type,
        item: action.item,
        qty: action.qty,
        buildingId: action.buildingId,
        tileX: action.tileX,
        tileY: action.tileY,
        npcId: action.npcId,
        amount: action.amount,
      };
      const result = step(state, [simAction]);
      state = result.state;

      if (state.player.gold < 0) {
        bankruptCount++;
        break;
      }

      if (!reachedCap4 && state.city.level >= 4) {
        reachedCap4 = true;
      }
    }

    if (reachedCap4) cap4Count++;
    finalGolds.push(state.player.gold);
  }

  finalGolds.sort((a, b) => a - b);
  const medianGold = finalGolds[Math.floor(finalGolds.length / 2)];

  console.log(`# Sweep results (seeds=${seeds}, ticks=${ticks}, bot=${botKind}):`);
  console.log(`# Cap 4 reached: ${cap4Count}/${seeds} (${((cap4Count / seeds) * 100).toFixed(1)}%)`);
  console.log(`# Bankrupt: ${bankruptCount}/${seeds}`);
  console.log(`# Median gold at tick ${ticks}: ${medianGold}`);
}

const args = parseArgs(process.argv);
const seed = parseInt(args.seed ?? '1', 10);
const ticks = parseInt(args.ticks ?? '10800', 10);
const bot = args.bot ?? 'builder';

if (args.sweep) {
  const sweepSeeds = parseInt(args.seeds ?? '1000', 10);
  runSweep(sweepSeeds, ticks, bot);
} else {
  runSingle(seed, ticks, bot);
}

