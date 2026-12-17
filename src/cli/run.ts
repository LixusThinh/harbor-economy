// src/cli/run.ts
// CLI entry point for headless simulation.
// Usage:
//   npx ts-node src/cli/run.ts --seed 1 --ticks 10800 --bot builder
//   npx ts-node src/cli/run.ts --sweep --seeds 1000 --bot builder

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Action, ExtendedState, ItemId, newExtendedState } from '../sim/state';
import { step } from '../sim/step';
import { stateHash } from '../sim/hash';
import { BALANCE } from '../sim/balance';
import { toGold } from '../sim/money';
import { isBankrupt, nextBrokeTicks } from '../sim/bankruptcy';
import { BuilderBot, LazyBot, Policy, PolicyObservation } from '../sim/policy';
import { CommandLogEntry, HashMilestone } from '../sim/replay';

interface CliLog {
  meta: { seed: number; ticks: number; bot: string; startTick: number };
  hashes: HashMilestone[];
  commands: CommandLogEntry[];
}

interface ExecutedRun {
  finalState: ExtendedState;
  log: CommandLogEntry[];
  hashes: HashMilestone[];
  rows: string[];
}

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

function makeBot(kind: string): Policy {
  if (kind === 'lazy') return new LazyBot();
  return new BuilderBot();
}

export function obsFromState(state: ExtendedState): PolicyObservation {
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

/** Shared initial setup used by live simulation, sweeps, and replay. */
export function buildInitialState(seed: number): ExtendedState {
  const state = newExtendedState(seed);
  state.player.buildings = [
    { id: 'nong_tra_lua', tileX: 0, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'nong_tra_lua', tileX: 1, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'coi_xay', tileX: 2, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'lo_banh', tileX: 3, tileY: 0, progress: 0, workerCount: 0 },
    { id: 'ben_ca', tileX: 4, tileY: 0, progress: 0, workerCount: 0 },
  ];
  state.player.workerCount = 4;
  state.player.workerSlotsUsed = 4;
  return state;
}

function csvRow(state: ExtendedState): string {
  const bread = state.player.inventory['banh_mi'] || 0;
  return `${state.tick},${toGold(state.player.gold)},${state.city.population},${state.city.level},${state.player.buildings.length},${bread},${toGold(state.player.faucetTotal)},${toGold(state.player.sinkTotal)}`;
}

function executeCommands(
  initialState: ExtendedState,
  ticks: number,
  actionsFor: (state: ExtendedState) => Action[],
  hashEvery: number
): ExecutedRun {
  let state = initialState;
  const log: CommandLogEntry[] = [];
  const hashes: HashMilestone[] = [];
  const rows: string[] = [];
  for (let i = 0; i < ticks; i++) {
    const actions = actionsFor(state);
    log.push({ tick: state.tick, actions });
    state = step(state, actions).state;
    if (i % 60 === 0 || i === ticks - 1) rows.push(csvRow(state));
    if (hashEvery > 0 && state.tick % hashEvery === 0) {
      hashes.push({ tick: state.tick, hash: stateHash(state) });
    }
  }
  return { finalState: state, log, hashes, rows };
}

function printRun(seed: number, ticks: number, botKind: string, run: ExecutedRun): void {
  console.log('tick,gold,pop,level,building_count,bread_stock,faucet_total,sink_total');
  for (const row of run.rows) console.log(row);
  for (const milestone of run.hashes) {
    console.log(`# HASH tick=${milestone.tick} ${milestone.hash}`);
  }

  const lastHash = stateHash(run.finalState);
  console.log(`\n# Final hash (seed=${seed}, ticks=${ticks}, bot=${botKind}): ${lastHash}`);
  console.log(`# Final gold: ${toGold(run.finalState.player.gold)}`);
  console.log(`# Final pop: ${run.finalState.city.population} (level ${run.finalState.city.level})`);

  printViolations(run.finalState);
}

function printViolations(state: ExtendedState): void {
  if (state.invariantViolations.length === 0) return;
  console.log(`# INVARIANT VIOLATIONS: ${state.invariantViolations.length}`);
  for (const v of state.invariantViolations) {
    console.log(
      `#   seed=${v.seed} tick=${v.tick} entity=${v.entity} invariant=${v.invariant}: ${v.message}`
    );
  }
}

export function runSingle(
  seed: number,
  ticks: number,
  botKind: string,
  options: { hashEvery?: number; logPath?: string } = {}
): ExtendedState {
  const initialState = buildInitialState(seed);
  const startTick = initialState.tick;
  const bot = makeBot(botKind);
  const hashEvery = options.hashEvery ?? (options.logPath ? 1000 : 0);
  const run = executeCommands(
    initialState,
    ticks,
    (state) => {
      const action = bot.act(obsFromState(state));
      return [{
        type: action.type,
        item: action.item,
        qty: action.qty,
        buildingId: action.buildingId,
        tileX: action.tileX,
        tileY: action.tileY,
        npcId: action.npcId,
        amount: action.amount,
      } as Action];
    },
    hashEvery
  );
  printRun(seed, ticks, botKind, run);

  if (options.logPath) {
    const output: CliLog = {
      meta: { seed, ticks, bot: botKind, startTick },
      hashes: run.hashes,
      commands: run.log,
    };
    mkdirSync(dirname(options.logPath), { recursive: true });
    writeFileSync(options.logPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  }
  return run.finalState;
}

export function runReplay(logPath: string, hashEvery = 1000): number {
  const recorded = JSON.parse(readFileSync(logPath, 'utf8')) as CliLog;
  const { seed, ticks, bot, startTick } = recorded.meta;
  if (recorded.hashes.length === 0) {
    throw new Error('replay: command log contains no hash milestones; cannot verify');
  }
  if (recorded.commands.length !== ticks) {
    throw new Error(`replay: expected ${ticks} command entries, got ${recorded.commands.length}`);
  }
  const initialState = buildInitialState(seed);
  if (initialState.tick !== startTick) {
    throw new Error(`replay: start tick ${startTick} does not match initial tick ${initialState.tick}`);
  }
  const recordedHashes = new Map(recorded.hashes.map((milestone) => [milestone.tick, milestone.hash]));
  let state = initialState;
  const rows: string[] = [];
  const hashes: HashMilestone[] = [];
  for (let i = 0; i < recorded.commands.length; i++) {
    const entry = recorded.commands[i];
    if (entry.tick !== state.tick) {
      throw new Error(`replay: log entry tick ${entry.tick} does not match state tick ${state.tick}`);
    }
    state = step(state, entry.actions).state;
    if (i % 60 === 0 || i === ticks - 1) rows.push(csvRow(state));
    if (recordedHashes.has(state.tick) ||
      (recorded.hashes.length === 0 && hashEvery > 0 && state.tick % hashEvery === 0)) {
      hashes.push({ tick: state.tick, hash: stateHash(state) });
    }
  }

  const run: ExecutedRun = { finalState: state, log: recorded.commands, hashes, rows };
  printRun(seed, ticks, bot, run);
  for (let i = 0; i < recorded.hashes.length; i++) {
    const expected = recorded.hashes[i];
    const got = hashes[i];
    if (!got || expected.tick !== got.tick || expected.hash !== got.hash) {
      console.log(`# REPLAY MISMATCH tick=${expected.tick} expected=${expected.hash} got=${got?.hash ?? 'missing'}`);
      return 1;
    }
  }
  if (recorded.hashes.length > 0 && hashes.length !== recorded.hashes.length) {
    const got = hashes[recorded.hashes.length];
    console.log(`# REPLAY MISMATCH tick=${got.tick} expected=missing got=${got.hash}`);
    return 1;
  }
  console.log(`# REPLAY OK (${ticks} ticks, ${recorded.hashes.length} milestones)`);
  return 0;
}

export function runSweep(seeds: number, ticks: number, botKind: string): number {
  let cap4Count = 0;
  let grewCount = 0;
  const peakLevels = BALANCE.city_levels.map(() => 0);
  const finalPops: number[] = [];
  let bankruptCount = 0;
  const finalGolds: number[] = [];
  const faucetTotals: number[] = [];
  const sinkTotals: number[] = [];
  const portSales: number[] = [];
  const finalTrusts: number[] = [];
  let totalDumpCount = 0;
  let minOrisTreasury = Number.POSITIVE_INFINITY;
  let maxOrisTreasury = Number.NEGATIVE_INFINITY;
  let minOrisBread = Number.POSITIVE_INFINITY;
  let maxOrisBread = Number.NEGATIVE_INFINITY;
  let totalPortSale = 0;
  let totalConsumerPayment = 0;
  let hadViolations = false;

  for (let s = 1; s <= seeds; s++) {
    let state = buildInitialState(s);
    const bot = makeBot(botKind);
    let reachedCap4 = false;
    let peakLevel = state.city.level;
    const startPop = state.city.population;
    let brokeTicks = 0;
    minOrisTreasury = Math.min(minOrisTreasury, state.city.gold);
    maxOrisTreasury = Math.max(maxOrisTreasury, state.city.gold);
    minOrisBread = Math.min(minOrisBread, state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi || 0);
    maxOrisBread = Math.max(maxOrisBread, state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi || 0);

    for (let t = 0; t < ticks; t++) {
      const action = bot.act(obsFromState(state));
      const result = step(state, [{
        type: action.type,
        item: action.item,
        qty: action.qty,
        buildingId: action.buildingId,
        tileX: action.tileX,
        tileY: action.tileY,
        npcId: action.npcId,
        amount: action.amount,
      } as Action]);
      state = result.state;
      minOrisTreasury = Math.min(minOrisTreasury, state.city.gold);
      maxOrisTreasury = Math.max(maxOrisTreasury, state.city.gold);
      minOrisBread = Math.min(minOrisBread, state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi || 0);
      maxOrisBread = Math.max(maxOrisBread, state.npcs.find((npc) => npc.id === 'oris')!.inventory.banh_mi || 0);

      brokeTicks = nextBrokeTicks(brokeTicks, state.player.gold);
      if (isBankrupt(brokeTicks)) {
        bankruptCount++;
        break;
      }
      if (!reachedCap4 && state.city.level >= 4) reachedCap4 = true;
      peakLevel = Math.max(peakLevel, state.city.level);
    }

    if (state.invariantViolations.length > 0) {
      hadViolations = true;
      for (const v of state.invariantViolations) {
        console.log(
          `# INVARIANT VIOLATION seed=${v.seed} tick=${v.tick} entity=${v.entity} invariant=${v.invariant}: ${v.message}`
        );
      }
    }

    if (reachedCap4) cap4Count++;
    if (state.city.population > startPop) grewCount++;
    peakLevels[peakLevel - 1]++;
    finalPops.push(state.city.population);
    finalGolds.push(state.player.gold);
    faucetTotals.push(state.player.faucetTotal);
    sinkTotals.push(state.player.sinkTotal);
    portSales.push(state.player.portSaleRevenue);
    finalTrusts.push(state.npcs.find((npc) => npc.id === 'oris')?.trust ?? 0);
    totalDumpCount += state.city.dumpCount;
    totalPortSale += state.player.portSaleRevenue;
    totalConsumerPayment += state.player.faucetTotal;
  }

  const median = (values: number[]): number => {
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)] ?? 0;
  };
  const medianGold = median(finalGolds);
  const medianPop = median(finalPops);
  const medianFaucet = median(faucetTotals);
  const medianSink = median(sinkTotals);
  const medianPortSale = median(portSales);
  const medianTrust = median(finalTrusts);
  console.log(`# Sweep results (seeds=${seeds}, ticks=${ticks}, bot=${botKind}):`);
  console.log(`# Cap 4 reached: ${cap4Count}/${seeds} (${((cap4Count / seeds) * 100).toFixed(1)}%)`);
  console.log(`# Grew: ${grewCount}/${seeds}`);
  console.log(`# Highest level reached: ${peakLevels.map((n, i) => `L${i + 1}=${n}`).join(' ')}`);
  console.log(`# Reached level 2/3/4: ${[2, 3, 4].map((level) => {
    const count = peakLevels.slice(level - 1).reduce((sum, n) => sum + n, 0);
    return `L${level}=${count}/${seeds} (${((count / seeds) * 100).toFixed(1)}%)`;
  }).join(' ')}`);
  console.log(`# Median final pop: ${medianPop}`);
  console.log(`# Bankrupt: ${bankruptCount}/${seeds}`);
  console.log(`# Bankrupt rate: ${((bankruptCount / seeds) * 100).toFixed(1)}%`);
  console.log(`# Median gold at tick ${ticks}: ${toGold(medianGold)}`);
  console.log(`# Median faucet/sink totals: ${toGold(medianFaucet)}/${toGold(medianSink)} gold`);
  console.log(`# Median Oris port_sale revenue: ${toGold(medianPortSale)} gold`);
  console.log(`# port_sale share of consumer_payment: ${totalConsumerPayment > 0
    ? ((totalPortSale / totalConsumerPayment) * 100).toFixed(2)
    : '0.00'}%`);
  console.log(`# Dumping events: ${totalDumpCount}`);
  console.log(`# Median final Oris trust: ${medianTrust}`);
  console.log(`# Oris treasury range: ${toGold(minOrisTreasury)}..${toGold(maxOrisTreasury)} gold`);
  console.log(`# Oris bread stock range: ${minOrisBread}..${maxOrisBread}`);
  return hadViolations ? 1 : 0;
}

export function main(argv: string[] = process.argv): number {
  const args = parseArgs(argv);
  const seed = parseInt(args.seed ?? '1', 10);
  const ticks = parseInt(args.ticks ?? '10800', 10);
  const bot = args.bot ?? 'builder';

  const hashEvery = args['hash-every'] !== undefined
    ? parseInt(args['hash-every'], 10)
    : args.log || args.replay ? 1000 : 0;
  if (args['hash-every'] !== undefined && (!Number.isInteger(hashEvery) || hashEvery < 1)) {
    throw new Error('--hash-every must be a positive integer');
  }
  if (args.replay) return runReplay(args.replay, hashEvery || 1000);
  if (args.sweep) {
    return runSweep(parseInt(args.seeds ?? '1000', 10), ticks, bot);
  }
  runSingle(seed, ticks, bot, { hashEvery, logPath: args.log });
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}
