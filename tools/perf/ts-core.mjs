import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { Buffer } from 'node:buffer';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { buildInitialState, obsFromState } = require('../../src/cli/run.ts');
const { newExtendedState } = require('../../src/sim/state.ts');
const { BuilderBot, LazyBot } = require('../../src/sim/policy.ts');
const { step } = require('../../src/sim/step.ts');
const { stateHash } = require('../../src/sim/hash.ts');

const denseActions = [
  { type: 'BUILD', buildingId: 'nong_tra_lua' },
  { type: 'HIRE_WORKER' },
  { type: 'FIRE_WORKER' },
  { type: 'LOAD_SHIP', item: 'banh_mi', qty: 1 },
  { type: 'UNLOAD_SHIP' },
  { type: 'SEND_SHIP_TO_ORIS' },
  { type: 'SEND_SHIP_HOME' },
  { type: 'GIFT', npcId: 'missing_npc' },
  { type: 'TAKE_LOAN', amount: 1 },
  { type: 'REPAY_LOAN', amount: 1 },
];

function args() {
  const out = {};
  for (let i = 2; i < process.argv.length; i++) {
    if (!process.argv[i].startsWith('--')) continue;
    const [key, inline] = process.argv[i].slice(2).split('=', 2);
    out[key] = inline ?? (process.argv[i + 1]?.startsWith('--') ? 'true' : process.argv[++i]);
  }
  return out;
}
const options = args();
const mode = options.mode ?? 'bench';
const seed = Number(options.seed ?? 42);
const ticks = Number(options.ticks ?? 10800);
const botKind = options.bot ?? 'builder';
let activeBotKind = botKind;
const rounds = Number(options.rounds ?? 5);
const warmups = Number(options.warmups ?? 1);
const scenario = options.scenario ?? 'bot';

function createRunState(runSeed) {
  return scenario === 'dense' ? newExtendedState(runSeed) : buildInitialState(runSeed);
}
function oneAction(bot, state) {
  const action = bot.act(obsFromState(state));
  return [{
    type: action.type, item: action.item, qty: action.qty,
    buildingId: action.buildingId, tileX: action.tileX, tileY: action.tileY,
    npcId: action.npcId, amount: action.amount,
  }];
}
function runTicks(runSeed, count, { onTick } = {}) {
  let state = createRunState(runSeed);
  const startTick = state.tick;
  const bot = scenario === 'dense' ? undefined : (activeBotKind === 'lazy' ? new LazyBot() : new BuilderBot());
  onTick?.(state, 0);
  for (let i = 0; i < count; i++) {
    const actions = bot ? oneAction(bot, state) : [denseActions[i % denseActions.length]];
    state = step(state, actions).state;
    onTick?.(state, state.tick - startTick);
  }
  return { state, executedTicks: state.tick - startTick };
}
function percentileMedian(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function resultRecord(label, runSeed, requestedTicks, elapsedMs, result) {
  const { state, executedTicks } = result;
  if (state.invariantViolations.length) {
    throw new Error(`Invariant violations: seed=${runSeed} tick=${state.tick} count=${state.invariantViolations.length}`);
  }
  return {
    type: 'run', label, seed: runSeed, requestedTicks, executedTicks,
    wallMs: Number(elapsedMs.toFixed(3)),
    ticksPerSecond: Number((executedTicks / (elapsedMs / 1000)).toFixed(3)),
    finalTick: state.tick, finalHash: stateHash(state), invariantViolations: state.invariantViolations.length,
  };
}
function measuredRun(label, runSeed, requestedTicks) {
  const started = performance.now();
  const result = runTicks(runSeed, requestedTicks);
  const elapsed = performance.now() - started;
  return resultRecord(label, runSeed, requestedTicks, elapsed, result);
}
function print(value) { process.stdout.write(`${JSON.stringify(value)}\n`); }

if (mode === 'bench') {
  const cases = options.cases?.split(',') ?? [
    botKind + '-42', botKind + '-7',
  ];
  for (const label of cases) {
    const [kind, seedText] = label.split('-');
    const runSeed = Number(seedText);
    const runScenario = kind === 'dense' ? 'dense' : 'bot';
    activeBotKind = kind === 'dense' ? botKind : kind;
    const priorScenario = scenario;
    // Scenario is fixed per process; dense and bot cases are run by separate invocations.
    if ((runScenario === 'dense') !== (priorScenario === 'dense')) {
      throw new Error(`Run ${label} with --scenario=${runScenario}`);
    }
    for (let i = 0; i < warmups; i++) {
      const started = performance.now();
      const result = runTicks(runSeed, ticks);
      const elapsed = performance.now() - started;
      const warmup = resultRecord(label, runSeed, ticks, elapsed, result);
      warmup.type = 'warmup'; warmup.index = i + 1;
      print(warmup);
    }
    const records = [];
    for (let i = 0; i < rounds; i++) {
      const record = measuredRun(label, runSeed, ticks);
      record.index = i + 1;
      records.push(record);
      print(record);
    }
    const times = records.map((r) => r.wallMs);
    print({ type: 'summary', label, runs: records.length, medianWallMs: Number(percentileMedian(times).toFixed(3)), minWallMs: Math.min(...times), maxWallMs: Math.max(...times), medianTicksPerSecond: Number((ticks / (percentileMedian(times) / 1000)).toFixed(3)) });
  }
} else if (mode === 'run') {
  const started = performance.now();
  const result = runTicks(seed, ticks);
  const elapsed = performance.now() - started;
  print(resultRecord(`${scenario}-${botKind}-${seed}`, seed, ticks, elapsed, result));

} else if (mode === 'scale') {
  const horizons = (options.horizons ?? '1000,5000,10800,21600').split(',').map(Number);
  for (const horizon of horizons) {
    for (let i = 0; i < warmups; i++) {
      const started = performance.now();
      const result = runTicks(seed, horizon);
      const elapsed = performance.now() - started;
      const record = resultRecord(`${botKind}-${seed}-${horizon}`, seed, horizon, elapsed, result);
      record.type = 'warmup'; record.index = i + 1;
      print(record);
    }
    for (let i = 0; i < rounds; i++) {
      const record = measuredRun(`${botKind}-${seed}-${horizon}`, seed, horizon);
      record.index = i + 1;
      print(record);
    }
  }
} else if (mode === 'growth') {
  if (scenario !== 'bot') throw new Error('growth mode requires --scenario=bot');
  const horizons = new Set((options.horizons ?? '0,100,1000,3000,5000,10000,10800,21600').split(',').map(Number));
  const snapshots = [];
  function cloneMicrobench(state) {
    const times = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const cloned = JSON.parse(JSON.stringify(state));
      times.push((performance.now() - start) * 1000);
      void cloned.tick;
    }
    return Number(percentileMedian(times).toFixed(3));
  }
  const result = runTicks(seed, ticks, { onTick(state, executed) {
    if (!horizons.has(executed)) return;
    const json = JSON.stringify(state);
    const checkpointJson = JSON.stringify(state.invariantCheckpoint);
    snapshots.push({
      tick: state.tick,
      serializedJsonBytes: Buffer.byteLength(json),
      appliedCommandIdKeys: Object.keys(state.appliedCommandIds).length,
      commandQueueEntries: state.commandQueue.length,
      commandQueueActions: state.commandQueue.reduce((sum, entry) => sum + entry.actions.length, 0),
      ledgerItemEntries: state.ledger.items.length,
      ledgerGoldEntries: state.ledger.gold.length,
      eventLogEntries: state.eventLog.length,
      eventLogJsonBytes: Buffer.byteLength(JSON.stringify(state.eventLog)),
      populationHistoryCount: state.city.populationChanges.length,
      buildingCount: state.player.buildings.length,
      invariantCheckpointBytes: Buffer.byteLength(checkpointJson),
      invariantCheckpointShape: Object.keys(state.invariantCheckpoint),
      cloneJsonRoundtripMedianUs3: cloneMicrobench(state),
    });
  } });
  if (result.state.invariantViolations.length) throw new Error(`Invariant violations: ${result.state.invariantViolations.length}`);
  print({ type: 'growth', seed, bot: botKind, requestedTicks: ticks, executedTicks: result.executedTicks, finalHash: stateHash(result.state), snapshots });
} else if (mode === 'memory') {
  const interval = Number(options.interval ?? 1000);
  const samples = [];
  const result = runTicks(seed, ticks, { onTick(_state, executed) {
    if (executed === 0 || executed % interval === 0) {
      const usage = process.memoryUsage();
      samples.push({ tick: executed, heapUsed: usage.heapUsed, heapTotal: usage.heapTotal, rss: usage.rss, external: usage.external });
    }
  } });
  if (samples.at(-1)?.tick !== result.executedTicks) {
    const usage = process.memoryUsage();
    samples.push({ tick: result.executedTicks, heapUsed: usage.heapUsed, heapTotal: usage.heapTotal, rss: usage.rss, external: usage.external });
  }
  if (result.state.invariantViolations.length) throw new Error(`Invariant violations: ${result.state.invariantViolations.length}`);
  const max = (field) => Math.max(...samples.map((sample) => sample[field]));
  print({ type: 'memory', seed, bot: botKind, ticks, executedTicks: result.executedTicks, finalHash: stateHash(result.state), sampleInterval: interval, final: samples.at(-1), sampledPeakHeapUsed: max('heapUsed'), sampledPeakRss: max('rss'), samples });
} else {
  throw new Error(`Unknown mode=${mode}`);
}








