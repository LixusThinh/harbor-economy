import { createRequire } from 'node:module';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { basename, join } from 'node:path';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { newExtendedState, enqueue } = require('../../src/sim/state.ts');
const { BALANCE, getItem } = require('../../src/sim/balance.ts');
const { snapshotBalances } = require('../../src/sim/invariants.ts');
const { DEFAULT_STEPS, step } = require('../../src/sim/step.ts');
const { BuilderBot, LazyBot } = require('../../src/sim/policy.ts');
const { buildInitialState, obsFromState } = require('../../src/cli/run.ts');
const { stateHash } = require('../../src/sim/hash.ts');

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const [key, inline] = argv[i].slice(2).split('=', 2);
    out[key] = inline ?? (argv[i + 1]?.startsWith('--') ? 'true' : argv[++i]);
  }
  return out;
}

const options = parseArgs(process.argv);
const root = options.dir;
const mode = options.mode;
if (!root || !['record-bots', 'record-scenarios', 'compare'].includes(mode)) {
  throw new Error('Usage: node tools/perf/clone-differential.mjs --mode=record-bots|record-scenarios|compare --dir=<external-dir>');
}

function policyFor(bot) {
  return bot === 'lazy' ? new LazyBot() : new BuilderBot();
}

function actionFor(bot, state) {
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
  }];
}

function captureStep(state, actions) {
  let items = [];
  let gold = [];
  const capture = (ctx) => {
    items = ctx.ledger.getItems();
    gold = ctx.ledger.getGold();
  };
  const result = step(state, actions, [...DEFAULT_STEPS.slice(0, 7), capture, DEFAULT_STEPS[7]]);
  return { ...result, capturedItems: items, capturedGold: gold };
}

function lineFor(result, actions) {
  return {
    tick: result.state.tick,
    actions: JSON.parse(JSON.stringify(actions)),
    hash: stateHash(result.state),
    events: result.events,
    itemLedger: result.capturedItems,
    goldLedger: result.capturedGold,
    invariantViolations: result.state.invariantViolations,
  };
}

function atOris(seed) {
  const state = newExtendedState(seed);
  state.player.ship.atHome = false;
  state.player.ship.atOris = true;
  state.player.ship.ticksToArrival = 0;
  state.player.gold = 10_000_000;
  state.city.gold = 10_000_000;
  return state;
}

function* scenarios() {
  {
    const state = atOris(805);
    state.player.ship.cargo.rum = state.player.ship.capacity;
    state.orisPrices.rum = {
      item: 'rum',
      stock: state.npcs.find((npc) => npc.id === 'oris').inventory.rum,
      sRef: getItem('rum').default_sref,
      display: BALANCE.m_max * getItem('rum').p_base,
    };
    state.tick = BALANCE.day_ticks - 1;
    state.trustDayChange.oris = BALANCE.trust.cap_per_day_per_npc;
    state.npcs.find((npc) => npc.id === 'oris').trust = BALANCE.trust.cap_per_event;
    enqueue(state, state.tick, {
      id: 301,
      type: 'SELL_AT_ORIS',
      item: 'rum',
      qty: state.player.ship.capacity,
    });
    state.invariantCheckpoint = snapshotBalances(state);
    yield { name: 'queued-day-boundary-trade', state, ticks: 1, actions: () => [] };
  }
  {
    const state = atOris(806);
    state.player.ship.cargo.banh_mi = 50;
    const oris = state.npcs.find((npc) => npc.id === 'oris');
    oris.trust = BALANCE.trust.max - BALANCE.trust.gift;
    oris.inventory.banh_mi = 100;
    state.orisPrices.banh_mi = {
      item: 'banh_mi',
      stock: 100,
      sRef: 720,
      display: BALANCE.m_max * getItem('banh_mi').p_base,
    };
    state.invariantCheckpoint = snapshotBalances(state);
    yield {
      name: 'trust-clamp-buy-sell-order',
      state,
      ticks: 1,
      actions: () => [
        { id: 302, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 50 },
        { id: 303, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 50 },
      ],
    };
  }
  {
    const state = atOris(807);
    const oris = state.npcs.find((npc) => npc.id === 'oris');
    state.player.ship.cargo.banh_mi = 0;
    oris.trust = -80;
    oris.inventory.banh_mi = 100;
    state.invariantCheckpoint = snapshotBalances(state);
    yield {
      name: 'no-sell-any-port-embargo',
      state,
      ticks: 1,
      actions: () => [{ id: 304, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 1 }],
    };
  }
  {
    const state = atOris(808);
    state.player.inventory.go = 5;
    state.invariantCheckpoint = snapshotBalances(state);
    yield {
      name: 'gift-valid-and-same-day-reject',
      state,
      ticks: 1,
      actions: () => [
        { id: 305, type: 'GIFT', npcId: 'oris', item: 'go', qty: 3 },
        { id: 306, type: 'GIFT', npcId: 'oris', item: 'go', qty: 1 },
      ],
    };
  }
  {
    const state = atOris(809);
    state.player.ship.cargo.rum = state.player.ship.capacity;
    state.orisPrices.rum = {
      item: 'rum',
      stock: state.npcs.find((npc) => npc.id === 'oris').inventory.rum,
      sRef: getItem('rum').default_sref,
      display: BALANCE.m_max * getItem('rum').p_base,
    };
    state.invariantCheckpoint = snapshotBalances(state);
    yield {
      name: 'saturated-rum-sale',
      state,
      ticks: 1,
      actions: () => [{
        id: 310,
        type: 'SELL_AT_ORIS',
        item: 'rum',
        qty: state.player.ship.capacity,
      }],
    };
  }
  {
    const state = atOris(810);
    state.player.ship.cargo.banh_mi = 1;
    state.npcs.find((npc) => npc.id === 'oris').inventory.banh_mi = 200;
    state.player.gold = 100_000_000;
    state.city.gold = 100_000_000;
    state.invariantCheckpoint = snapshotBalances(state);
    yield {
      name: 'sustained-successful-trade-ledger',
      state,
      ticks: 400,
      actions: (_state, elapsed) => [{
        id: 1000 + elapsed,
        type: elapsed % 2 === 0 ? 'SELL_AT_ORIS' : 'BUY_AT_ORIS',
        item: 'banh_mi',
        qty: 1,
      }],
    };
  }
}

function writeTrace(path, header, state, ticks, actionsFor, botKind) {
  writeFileSync(path, `${JSON.stringify({ ...header, initialState: state })}\n`);
  const fd = openSync(path, 'a');
  const bot = botKind ? policyFor(botKind) : undefined;
  let active = state;
  let successfulItemEntries = 0;
  let successfulGoldEntries = 0;
  for (let elapsed = 0; elapsed < ticks; elapsed++) {
    const actions = bot ? actionFor(bot, active) : actionsFor(active, elapsed);
    const result = captureStep(active, actions);
    const line = lineFor(result, actions);
    successfulItemEntries += line.itemLedger.length;
    successfulGoldEntries += line.goldLedger.length;
    writeSync(fd, `${JSON.stringify(line)}\n`);
    active = result.state;
  }
  closeSync(fd);
  return {
    path,
    ticks: active.tick - state.tick,
    finalHash: stateHash(active),
    successfulItemEntries,
    successfulGoldEntries,
    invariantViolations: active.invariantViolations.length,
  };
}

function recordBots() {
  const summaries = [];
  for (const botKind of ['builder', 'lazy']) {
    for (const seed of [0, 1, 7, 42, 12345, 2147483648, 4294967295]) {
      const state = buildInitialState(seed);
      const file = join(root, `p1c-ec047-base-${botKind}-${seed}.jsonl`);
      summaries.push(writeTrace(file, {
        type: 'bot',
        bot: botKind,
        seed,
        requestedTicks: 10_800,
      }, state, 10_800, undefined, botKind));
    }
  }
  updateManifest(summaries);
  return summaries;
}

function recordScenarios() {
  const summaries = [];
  for (const scenario of scenarios()) {
    const file = join(root, `p1c-ec047-base-${scenario.name}.jsonl`);
    summaries.push(writeTrace(file, {
      type: 'scenario',
      name: scenario.name,
      seed: scenario.state.seed,
      requestedTicks: scenario.ticks,
    }, scenario.state, scenario.ticks, scenario.actions));
  }
  updateManifest(summaries);
  return summaries;
}

const MANIFEST_NAME = 'p1c-ec047-manifest.json';

function readManifest() {
  const path = join(root, MANIFEST_NAME);
  if (!existsSync(path)) return { traces: {} };
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  if (!manifest || typeof manifest !== 'object' ||
      !manifest.traces || typeof manifest.traces !== 'object') {
    throw new Error(`${MANIFEST_NAME}: invalid manifest structure`);
  }
  return manifest;
}

function updateManifest(summaries) {
  const manifest = readManifest();
  for (const summary of summaries) {
    manifest.traces[basename(summary.path)] = { requestedTicks: summary.ticks };
  }
  writeFileSync(join(root, MANIFEST_NAME), `${JSON.stringify(manifest, null, 2)}\n`);
}

function readTrace(path, name, reasons) {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  const values = [];
  for (let index = 0; index < lines.length; index++) {
    try {
      values.push(JSON.parse(lines[index]));
    } catch (error) {
      reasons.push(`${name}: invalid JSON on line ${index + 1}: ${error.message}`);
      return undefined;
    }
  }
  if (values.length === 0) {
    reasons.push(`${name}: missing JSON header`);
    return undefined;
  }
  return { header: values[0], entries: values.slice(1) };
}

function mismatch(expected, actual) {
  for (const field of ['tick', 'actions', 'hash', 'events', 'itemLedger', 'goldLedger', 'invariantViolations']) {
    if (JSON.stringify(expected[field]) !== JSON.stringify(actual[field])) {
      return { tick: expected.tick, field, expected: expected[field], actual: actual[field] };
    }
  }
}

function replayTrace(header, expectedEntries, botMode) {
  let state = header.initialState;
  const mismatches = [];
  let bothPassesMatchedReference = true;
  for (let pass = 0; pass < 2; pass++) {
    state = JSON.parse(JSON.stringify(header.initialState));
    const bot = botMode ? policyFor(header.bot) : undefined;
    for (const expected of expectedEntries) {
      const actions = bot ? actionFor(bot, state) : expected.actions;
      const result = captureStep(state, actions);
      const actual = lineFor(result, actions);
      const found = mismatch(expected, actual);
      if (found) {
        bothPassesMatchedReference = false;
        if (mismatches.length < 20) mismatches.push({ ...found, pass: pass + 1 });
      }
      state = result.state;
    }
  }
  return {
    mismatches,
    replayedTwiceMatched: bothPassesMatchedReference,
    finalHash: stateHash(state),
    ticks: expectedEntries.length,
    invariantViolations: state.invariantViolations.length,
  };
}

function compareAll() {
  const files = readdirSync(root).filter((name) =>
    name.startsWith('p1c-ec047-base-') && name.endsWith('.jsonl')
  ).sort();
  const summaries = [];
  const globalReasons = [];
  let manifest;
  try {
    if (!existsSync(join(root, MANIFEST_NAME))) {
      globalReasons.push(`${MANIFEST_NAME}: missing manifest`);
    } else {
      manifest = readManifest();
    }
  } catch (error) {
    globalReasons.push(`${MANIFEST_NAME}: ${error.message}`);
  }
  if (files.length === 0) globalReasons.push('No trace files match prefix p1c-ec047-base-');
  if (manifest) {
    const expectedFiles = Object.keys(manifest.traces).sort();
    for (const name of expectedFiles) {
      if (!files.includes(name)) globalReasons.push(`${name}: manifest trace file is missing`);
    }
    for (const name of files) {
      if (!Object.hasOwn(manifest.traces, name)) {
        globalReasons.push(`${name}: trace file is missing from manifest`);
      }
    }
  }

  for (const name of files) {
    const path = join(root, name);
    const reasons = [];
    const trace = readTrace(path, name, reasons);
    if (!trace) {
      summaries.push({ file: name, reason: reasons.join('; ') });
      continue;
    }
    const { header, entries } = trace;
    if (!Number.isInteger(header.requestedTicks) || header.requestedTicks <= 0) {
      reasons.push(`${name}: header.requestedTicks must be a positive integer`);
    }
    const manifestEntry = manifest?.traces?.[name];
    if (manifestEntry && manifestEntry.requestedTicks !== header.requestedTicks) {
      reasons.push(`${name}: header.requestedTicks does not match manifest`);
    }
    if (entries.length !== header.requestedTicks) {
      reasons.push(`${name}: requestedTicks=${header.requestedTicks}, entry count=${entries.length}`);
    }
    let previousTick = header.initialState?.tick;
    for (const entry of entries) {
      if (!Number.isInteger(entry.tick) ||
          (previousTick !== undefined && entry.tick !== previousTick + 1)) {
        reasons.push(`${name}: tick sequence is not continuous at tick ${entry.tick}`);
        break;
      }
      previousTick = entry.tick;
    }

    if (reasons.length > 0) {
      summaries.push({ file: name, reason: reasons.join('; ') });
      continue;
    }

    try {
      const replay = replayTrace(header, entries, false);
      const botRun = header.type === 'bot' ? replayTrace(header, entries, true) : undefined;
      const firstMismatch = replay.mismatches[0] ?? botRun?.mismatches[0];
      const reason = firstMismatch
        ? `replay mismatch at tick ${firstMismatch.tick}, field ${firstMismatch.field}`
        : null;
      summaries.push({
        file: name,
        replay,
        ...(botRun ? { independentBot: botRun } : {}),
        reason,
      });
    } catch (error) {
      summaries.push({ file: name, reason: `replay failed: ${error.message}` });
    }
  }
  if (globalReasons.length > 0) {
    summaries.push({ file: null, reason: globalReasons.join('; ') });
  }
  return summaries;
}

mkdirSync(root, { recursive: true });
const result = mode === 'record-bots'
  ? recordBots()
  : mode === 'record-scenarios'
    ? recordScenarios()
    : compareAll();
writeFileSync(join(root, `p1c-ec047-${mode}-summary.json`), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(result)}\n`);
if (mode === 'compare') {
  for (const entry of result) {
    if (entry.reason) console.error(`COMPARE ERROR: ${entry.file ?? '<directory>'}: ${entry.reason}`);
  }
  if (result.some((entry) => entry.reason !== null)) process.exitCode = 1;
}
