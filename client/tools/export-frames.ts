// client/tools/export-frames.ts
// Deterministic Node exporter: runs/replays the headless sim library and writes
// a compact, versioned frames JSON file for the read-only web client.
//
// This is the ONLY file in client/ allowed to import from ../../src/sim or ../../src/cli.
// No Math.random(), no Date.now(), no wall-clock timestamps.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInitialState } from '../../src/cli/run';
import { BALANCE, type ItemId } from '../../src/sim/balance';
import { stateHash } from '../../src/sim/hash';
import { GOLD_SCALE } from '../../src/sim/money';
import { BuilderBot, LazyBot, type Policy, type PolicyObservation } from '../../src/sim/policy';
import type { CommandLogEntry, HashMilestone } from '../../src/sim/replay';
import type { Action, ExtendedState } from '../../src/sim/state';
import { step } from '../../src/sim/step';

export const FRAMES_FORMAT_VERSION = 1 as const;

export interface CliLog {
  meta: {
    seed: number;
    ticks: number;
    bot: string;
    startTick: number;
  };
  hashes: HashMilestone[];
  commands: CommandLogEntry[];
}

export interface ExportedEvent {
  tick: number;
  text: string;
}

export interface ExportedPrice {
  stock: number;
  sRef: number;
  displayMg: number;
}

export interface ExportedBuilding {
  id: string;
  tileX: number;
  tileY: number;
  workerCount: number;
  progress: number;
}

export interface ExportedShip {
  id: string;
  x: number;
  y: number;
  cargo: Record<string, number>;
  capacity: number;
  atHome: boolean;
  atOris: boolean;
  ticksToArrival: number;
}

export interface ExportedNpc {
  id: string;
  trust: number;
  goldMg: number;
  ships: number;
  lastInteractionTick: number;
}

export interface ExportedOris {
  treasuryGoldMg: number;
  inventory?: Record<string, number>;
}

export interface ExportedFrameView {
  playerGoldMg: number;
  playerWorkerCount: number;
  playerWorkerSlotsUsed: number;
  playerFaucetTotalMg: number;
  playerSinkTotalMg: number;
  city: {
    population: number;
    level: number;
    treasuryGoldMg: number;
    popSatisfiedTicks: number;
    popShortageTicks: number;
  };
  inventory: Record<string, number>;
  buildings: ExportedBuilding[];
  ship: ExportedShip;
  prices: Record<string, ExportedPrice>;
  npcs: ExportedNpc[];
  oris: ExportedOris;
  events: ExportedEvent[];
}

export interface ExportedFrame {
  tick: number;
  hash: string;
  view: ExportedFrameView;
}

export interface ExportedMeta {
  seed: number;
  ticks: number;
  bot: string;
  every: number;
  startTick: number;
  goldScale: number;
  dayTicks: number;
  portDistanceTicks: number;
  items: {
    id: string;
    name: string;
    pBaseMg: number;
    consumable: boolean;
  }[];
  buildings: {
    id: string;
    name: string;
    output: string;
    workerSlots: number;
  }[];
  npcs: {
    id: string;
    name: string;
    role: string;
  }[];
  trustBands: {
    min: number;
    max: number;
    label: string;
    priceModifier: number;
  }[];
}

export interface ExportedFramesFile {
  formatVersion: typeof FRAMES_FORMAT_VERSION;
  meta: ExportedMeta;
  frames: ExportedFrame[];
}

export interface ExportResult {
  document: ExportedFramesFile;
  verifiedMilestones: number;
}

function sortRecord<T>(input: Record<string, T> | undefined): Record<string, T> {
  const out: Record<string, T> = {};
  if (!input) return out;
  for (const key of Object.keys(input).sort()) {
    const val = input[key];
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

function buildSortedInventory(raw: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  const keys = new Set<string>(BALANCE.items.map((it) => it.id));
  if (raw) {
    for (const k of Object.keys(raw)) keys.add(k);
  }
  for (const key of Array.from(keys).sort()) {
    out[key] = raw?.[key] ?? 0;
  }
  return out;
}

function extractOptionalOrisInventory(state: ExtendedState): Record<string, number> | undefined {
  // Forward-compatible with T5 state shapes without inventing mechanics.
  const cityAny = state.city as unknown as Record<string, unknown>;
  if (cityAny && typeof cityAny.inventory === 'object' && cityAny.inventory !== null) {
    return sortRecord(cityAny.inventory as Record<string, number>);
  }
  const stateAny = state as unknown as Record<string, unknown>;
  if (stateAny && typeof stateAny.orisInventory === 'object' && stateAny.orisInventory !== null) {
    return sortRecord(stateAny.orisInventory as Record<string, number>);
  }
  const orisNpc = state.npcs.find((n) => n.id === 'oris');
  if (orisNpc && orisNpc.inventory && Object.keys(orisNpc.inventory).length > 0) {
    return sortRecord(orisNpc.inventory);
  }
  return undefined;
}

function projectState(state: ExtendedState, intervalEvents: ExportedEvent[]): ExportedFrameView {
  const prices: Record<string, ExportedPrice> = {};
  for (const key of Object.keys(state.prices).sort()) {
    const p = state.prices[key as ItemId];
    if (p) {
      prices[key] = {
        stock: p.stock,
        sRef: p.sRef,
        displayMg: p.display,
      };
    }
  }

  const orisInventory = extractOptionalOrisInventory(state);
  const oris: ExportedOris = {
    treasuryGoldMg: state.city.gold,
    ...(orisInventory !== undefined ? { inventory: orisInventory } : {}),
  };

  return {
    playerGoldMg: state.player.gold,
    playerWorkerCount: state.player.workerCount,
    playerWorkerSlotsUsed: state.player.workerSlotsUsed,
    playerFaucetTotalMg: state.player.faucetTotal,
    playerSinkTotalMg: state.player.sinkTotal,
    city: {
      population: state.city.population,
      level: state.city.level,
      treasuryGoldMg: state.city.gold,
      popSatisfiedTicks: state.city.popSatisfiedTicks ?? 0,
      popShortageTicks: state.city.popShortageTicks ?? 0,
    },
    inventory: buildSortedInventory(state.player.inventory),
    buildings: state.player.buildings.map((b) => ({
      id: b.id,
      tileX: b.tileX,
      tileY: b.tileY,
      workerCount: b.workerCount,
      progress: b.progress,
    })),
    ship: {
      id: state.player.ship.id,
      x: state.player.ship.x,
      y: state.player.ship.y,
      cargo: sortRecord(state.player.ship.cargo),
      capacity: state.player.ship.capacity,
      atHome: state.player.ship.atHome,
      atOris: state.player.ship.atOris,
      ticksToArrival: state.player.ship.ticksToArrival,
    },
    prices,
    npcs: state.npcs.map((n) => ({
      id: n.id,
      trust: n.trust,
      goldMg: n.gold,
      ships: n.ships,
      lastInteractionTick: n.lastInteractionTick,
    })),
    oris,
    events: intervalEvents,
  };
}

function buildMeta(seed: number, ticks: number, bot: string, every: number, startTick: number): ExportedMeta {
  const consumableSet = new Set<string>(BALANCE.consumable_items);
  return {
    seed,
    ticks,
    bot,
    every,
    startTick,
    goldScale: GOLD_SCALE,
    dayTicks: BALANCE.day_ticks,
    portDistanceTicks: BALANCE.ship.port_distance_ticks,
    items: BALANCE.items.map((item) => ({
      id: item.id,
      name: item.name,
      pBaseMg: item.p_base,
      consumable: consumableSet.has(item.id),
    })),
    buildings: BALANCE.buildings.map((b) => ({
      id: b.id,
      name: b.name,
      output: b.output,
      workerSlots: b.worker_slots,
    })),
    npcs: BALANCE.npcs.map((n) => ({
      id: n.id,
      name: n.name,
      role: n.role,
    })),
    trustBands: BALANCE.trust_bands.map((tb) => ({
      min: tb.min,
      max: tb.max,
      label: tb.label,
      priceModifier: tb.price_modifier,
    })),
  };
}

function collectTickEvents(
  tick: number,
  stepEvents: string[],
  prevEventLogLen: number,
  stateEventLog: string[],
  bucket: ExportedEvent[]
): void {
  const seen = new Set<string>();
  for (const text of stepEvents) {
    if (!seen.has(text)) {
      seen.add(text);
      bucket.push({ tick, text });
    }
  }
  for (let i = prevEventLogLen; i < stateEventLog.length; i++) {
    const text = stateEventLog[i];
    if (!seen.has(text)) {
      seen.add(text);
      bucket.push({ tick, text });
    }
  }
}

/**
 * Replays a CLI log produced by `npm run sim -- --log <file>`, verifies every
 * hash milestone in the log, and produces a deterministic ExportedFramesFile.
 * Throws if the log is malformed or any hash milestone mismatches.
 */
export function exportFramesFromLog(recorded: CliLog, every: number): ExportResult {
  if (!Number.isInteger(every) || every < 1) {
    throw new Error(`--every must be a positive integer, got ${String(every)}`);
  }
  if (!recorded || typeof recorded !== 'object' || !recorded.meta || !Array.isArray(recorded.commands)) {
    throw new Error('export: invalid CLI log structure (missing meta or commands)');
  }
  const { seed, ticks, bot, startTick } = recorded.meta;
  if (!Array.isArray(recorded.hashes) || recorded.hashes.length === 0) {
    throw new Error('export: command log contains no hash milestones; cannot verify');
  }
  if (recorded.commands.length !== ticks) {
    throw new Error(`export: expected ${ticks} command entries, got ${recorded.commands.length}`);
  }

  let state = buildInitialState(seed);
  if (state.tick !== startTick) {
    throw new Error(`export: start tick ${startTick} does not match initial tick ${state.tick}`);
  }

  const expectedByTick = new Map<number, string>();
  for (const milestone of recorded.hashes) {
    expectedByTick.set(milestone.tick, milestone.hash);
  }

  const frames: ExportedFrame[] = [];
  const verifiedTicks = new Set<number>();

  // Record initial tick frame.
  frames.push({
    tick: state.tick,
    hash: stateHash(state),
    view: projectState(state, []),
  });

  if (expectedByTick.has(state.tick)) {
    const expected = expectedByTick.get(state.tick)!;
    const got = frames[0].hash;
    if (got !== expected) {
      throw new Error(`export: HASH MISMATCH at tick=${state.tick} expected=${expected} got=${got}`);
    }
    verifiedTicks.add(state.tick);
  }

  let pendingEvents: ExportedEvent[] = [];

  for (let i = 0; i < recorded.commands.length; i++) {
    const entry = recorded.commands[i];
    if (entry.tick !== state.tick) {
      throw new Error(`export: log entry tick ${entry.tick} does not match state tick ${state.tick}`);
    }
    const prevLogLen = state.eventLog.length;
    const result = step(state, entry.actions);
    state = result.state;
    collectTickEvents(state.tick, result.events, prevLogLen, state.eventLog, pendingEvents);

    const isMilestone = expectedByTick.has(state.tick);
    const isLastTick = i === recorded.commands.length - 1;
    const isFrameBoundary = state.tick % every === 0 || isLastTick;

    let computedHash: string | undefined;
    if (isMilestone || isFrameBoundary) {
      computedHash = stateHash(state);
    }

    if (isMilestone) {
      const expected = expectedByTick.get(state.tick)!;
      if (computedHash !== expected) {
        throw new Error(
          `export: HASH MISMATCH at tick=${state.tick} expected=${expected} got=${computedHash}`
        );
      }
      verifiedTicks.add(state.tick);
    }

    if (isFrameBoundary) {
      frames.push({
        tick: state.tick,
        hash: computedHash!,
        view: projectState(state, pendingEvents),
      });
      pendingEvents = [];
    }
  }

  for (const milestone of recorded.hashes) {
    if (!verifiedTicks.has(milestone.tick)) {
      throw new Error(
        `export: HASH MISMATCH at tick=${milestone.tick} expected=${milestone.hash} got=missing`
      );
    }
  }

  return {
    document: {
      formatVersion: FRAMES_FORMAT_VERSION,
      meta: buildMeta(seed, ticks, bot, every, startTick),
      frames,
    },
    verifiedMilestones: recorded.hashes.length,
  };
}

function makeBot(kind: string): Policy {
  if (kind === 'lazy') return new LazyBot();
  if (kind === 'builder') return new BuilderBot();
  throw new Error(`export: unknown bot "${kind}" (expected "builder" or "lazy")`);
}

function obsFromState(state: ExtendedState): PolicyObservation {
  const demands: Record<string, number> = {};
  for (const item of BALANCE.consumable_items) {
    const itemDef = BALANCE.items.find((i) => i.id === item)!;
    demands[item] = (state.city.population / 1000) * itemDef.demand_baseline;
  }
  const counts: Record<string, number> = {};
  for (const b of state.player.buildings) {
    counts[b.id] = (counts[b.id] || 0) + 1;
  }
  const buildingCounts = Object.entries(counts).map(([id, count]) => ({ id, count }));

  return {
    tick: state.tick,
    playerGold: state.player.gold,
    playerInventory: state.player.inventory,
    playerBuildings: buildingCounts as PolicyObservation['playerBuildings'],
    playerWorkerCount: state.player.workerCount,
    playerWorkerSlotsUsed: state.player.workerSlotsUsed,
    playerShipCargo: state.player.ship.cargo,
    playerShipCapacity: state.player.ship.capacity,
    playerShipAtHome: state.player.ship.atHome,
    playerShipAtOris: state.player.ship.atOris,
    orisStock: state.player.inventory,
    orisDisplayPrice: {} as Record<ItemId, number>,
    trust: 0,
    cityLevel: state.city.level,
    cityPop: state.city.population,
    demands: demands as Record<ItemId, number>,
  };
}

/**
 * Runs a fresh simulation identically to src/cli/run.ts and exports frames every `every` ticks.
 */
export function exportFramesFromRun(
  seed: number,
  ticks: number,
  botKind: string,
  every: number
): ExportResult {
  if (!Number.isInteger(seed)) {
    throw new Error(`--seed must be an integer, got ${String(seed)}`);
  }
  if (!Number.isInteger(ticks) || ticks < 0) {
    throw new Error(`--ticks must be a non-negative integer, got ${String(ticks)}`);
  }
  if (!Number.isInteger(every) || every < 1) {
    throw new Error(`--every must be a positive integer, got ${String(every)}`);
  }

  let state = buildInitialState(seed);
  const startTick = state.tick;
  const bot = makeBot(botKind);

  const frames: ExportedFrame[] = [
    {
      tick: state.tick,
      hash: stateHash(state),
      view: projectState(state, []),
    },
  ];

  let pendingEvents: ExportedEvent[] = [];

  for (let i = 0; i < ticks; i++) {
    const rawAction = bot.act(obsFromState(state));
    const action: Action = {
      type: rawAction.type,
      item: rawAction.item,
      qty: rawAction.qty,
      buildingId: rawAction.buildingId,
      tileX: rawAction.tileX,
      tileY: rawAction.tileY,
      npcId: rawAction.npcId,
      amount: rawAction.amount,
    };
    const prevLogLen = state.eventLog.length;
    const result = step(state, [action]);
    state = result.state;
    collectTickEvents(state.tick, result.events, prevLogLen, state.eventLog, pendingEvents);

    const isLastTick = i === ticks - 1;
    if (state.tick % every === 0 || isLastTick) {
      frames.push({
        tick: state.tick,
        hash: stateHash(state),
        view: projectState(state, pendingEvents),
      });
      pendingEvents = [];
    }
  }

  return {
    document: {
      formatVersion: FRAMES_FORMAT_VERSION,
      meta: buildMeta(seed, ticks, botKind, every, startTick),
      frames,
    },
    verifiedMilestones: 0,
  };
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

export function serializeFramesDocument(doc: ExportedFramesFile): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

export function runCli(argv: string[] = process.argv): number {
  const args = parseArgs(argv);
  const every = args.every !== undefined ? parseInt(args.every, 10) : 60;
  const outPath = args.out;

  let result: ExportResult;

  if (args.log) {
    const raw = readFileSync(args.log, 'utf8');
    const recorded = JSON.parse(raw) as CliLog;
    result = exportFramesFromLog(recorded, every);
  } else if (args.seed !== undefined || args.ticks !== undefined || args.bot !== undefined) {
    const seed = parseInt(args.seed ?? '1', 10);
    const ticks = parseInt(args.ticks ?? '3600', 10);
    const bot = args.bot ?? 'builder';
    result = exportFramesFromRun(seed, ticks, bot, every);
  } else {
    console.error(
      'Usage:\n' +
        '  npm run export -- --log <cli-log.json> [--every 60] --out <frames.json>\n' +
        '  npm run export -- --seed <N> --ticks <T> --bot <builder|lazy> [--every 60] --out <frames.json>'
    );
    return 1;
  }

  const json = serializeFramesDocument(result.document);
  if (outPath) {
    mkdirSync(dirname(resolve(outPath)), { recursive: true });
    writeFileSync(outPath, json, 'utf8');
  } else {
    process.stdout.write(json);
  }

  const { meta, frames } = result.document;
  if (outPath) {
    console.log(
      `EXPORT OK: frames=${frames.length} seed=${meta.seed} ticks=${meta.ticks} bot=${meta.bot} every=${meta.every} out=${outPath}`
    );
    if (args.log) {
      console.log(`HASHES VERIFIED: ${result.verifiedMilestones}/${result.verifiedMilestones} MATCH`);
    }
  }
  return 0;
}

function isDirectEntry(): boolean {
  if (!process.argv[1]) return false;
  return resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
}

if (isDirectEntry()) {
  try {
    process.exitCode = runCli(process.argv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`EXPORT FAIL: ${message}`);
    process.exitCode = 1;
  }
}
