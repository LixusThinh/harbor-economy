import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
require('ts-node/register');
const { buildInitialState, obsFromState } = require('../../src/cli/run.ts');
const { BuilderBot } = require('../../src/sim/policy.ts');
const { step } = require('../../src/sim/step.ts');
const { stateHash } = require('../../src/sim/hash.ts');

const root = process.argv.find((arg) => arg.startsWith('--dir='))?.slice(6);
if (!root) throw new Error('Usage: node tools/perf/clone-microbench.mjs --dir=<external-dir>');
const horizons = [1_000, 5_000, 10_800, 21_600];
const captured = new Map();
let state = buildInitialState(42);
const bot = new BuilderBot();
for (let tick = 1; tick <= horizons.at(-1); tick++) {
  const action = bot.act(obsFromState(state));
  state = step(state, [action]).state;
  if (horizons.includes(tick)) captured.set(tick, state);
}

const omitted = Symbol('omitted');
function manualJsonClone(value, ancestors = new Set(), arrayEntry = false, key = '') {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? (Object.is(value, -0) ? 0 : value) : null;
  if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol') {
    return arrayEntry ? null : omitted;
  }
  if (typeof value === 'bigint') throw new TypeError('Do not know how to serialize a BigInt');
  if (typeof value !== 'object') return omitted;

  const toJSON = Reflect.get(value, 'toJSON');
  if (typeof toJSON === 'function') {
    const normalized = Reflect.apply(toJSON, value, [key]);
    if (normalized !== value) return manualJsonClone(normalized, ancestors, arrayEntry, key);
  }
  if (ancestors.has(value)) throw new TypeError('Converting circular structure to JSON');
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const output = new Array(value.length);
      for (let i = 0; i < value.length; i++) {
        const cloned = manualJsonClone(value[i], ancestors, true, String(i));
        output[i] = cloned === omitted ? null : cloned;
      }
      return output;
    }
    const output = {};
    for (const key of Object.keys(value)) {
      const cloned = manualJsonClone(value[key], ancestors, false, key);
      if (cloned === omitted) continue;
      if (key === '__proto__') {
        Object.defineProperty(output, key, {
          value: cloned, enumerable: true, writable: true, configurable: true,
        });
      } else {
        output[key] = cloned;
      }
    }
    return output;
  } finally {
    ancestors.delete(value);
  }
}

const schemaFields = [
  'tick', 'seed', 'rngState', 'player', 'city', 'npcs', 'prices', 'orisPrices',
  'slippageWindow', 'trustDayChange', 'giftedNpcDay', 'lastDay', 'eventLog',
  'moneyRemainder', 'itemDemandRemainder', 'ledger', 'nextCommandId',
  'appliedCommandIds', 'invariantPeriod', 'invariantCheckpoint',
  'invariantViolations', 'contracts', 'loan', 'commandQueue',
];
const schemaFieldSet = new Set(schemaFields);
function candidateClone(source) {
  const output = { ...source };
  const enumerableKeys = new Set(Object.keys(source));
  const ancestors = new Set();
  const copyProperty = (key) => {
    const cloned = manualJsonClone(Reflect.get(source, key), ancestors, false, key);
    if (cloned === omitted) Reflect.deleteProperty(output, key);
    else Reflect.set(output, key, cloned);
  };
  for (const key of schemaFields) {
    if (enumerableKeys.has(key)) copyProperty(key);
  }
  for (const key of enumerableKeys) {
    if (!schemaFieldSet.has(key)) copyProperty(key);
  }
  for (const symbol of Object.getOwnPropertySymbols(source)) {
    if (Object.prototype.propertyIsEnumerable.call(source, symbol)) {
      Reflect.deleteProperty(output, symbol);
    }
  }
  return output;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function measure(state, clone, rounds = 7) {
  for (let i = 0; i < 2; i++) clone(state);
  const samples = [];
  for (let i = 0; i < rounds; i++) {
    const start = performance.now();
    const output = clone(state);
    samples.push((performance.now() - start) * 1000);
    void output.tick;
  }
  return {
    medianUs: Number(median(samples).toFixed(3)),
    minUs: Number(Math.min(...samples).toFixed(3)),
    maxUs: Number(Math.max(...samples).toFixed(3)),
  };
}

const results = [];
for (const tick of horizons) {
  const snapshot = captured.get(tick);
  const json = (value) => JSON.parse(JSON.stringify(value));
  const jsonClone = measure(snapshot, json);
  const structured = measure(snapshot, structuredClone);
  const manual = measure(snapshot, candidateClone);
  const expected = JSON.stringify(json(snapshot));
  const manualValue = candidateClone(snapshot);
  const structuredValue = structuredClone(snapshot);
  results.push({
    tick,
    jsonBytes: Buffer.byteLength(JSON.stringify(snapshot)),
    stateHash: stateHash(snapshot),
    jsonClone,
    structuredClone: structured,
    manualJsonSemantics: manual,
    manualMatchesJson: JSON.stringify(manualValue) === expected,
    structuredMatchesJson: JSON.stringify(structuredValue) === expected,
  });
}
const semanticsProbe = {
  object: { absentAfterJson: undefined },
  array: [, undefined, Number.NaN, -0],
};
const jsonProbe = JSON.parse(JSON.stringify(semanticsProbe));
const structuredProbe = structuredClone(semanticsProbe);
const manualProbe = manualJsonClone(semanticsProbe);
const result = {
  runtime: process.version,
  benchmark: 'same captured Builder seed-42 snapshots; timing only the clone call',
  rounds: 7,
  results,
  semanticsProbe: {
    jsonOmitsUndefinedObjectField: !Object.hasOwn(jsonProbe.object, 'absentAfterJson'),
    structuredClonePreservesUndefinedObjectField: Object.hasOwn(structuredProbe.object, 'absentAfterJson'),
    jsonConvertsArrayHoleToPresentNull: 0 in jsonProbe.array && jsonProbe.array[0] === null,
    structuredClonePreservesArrayHole: !(0 in structuredProbe.array),
    jsonConvertsNaNAndNegativeZero: jsonProbe.array[2] === null && Object.is(jsonProbe.array[3], 0),
    structuredClonePreservesNaNAndNegativeZero:
      Number.isNaN(structuredProbe.array[2]) && Object.is(structuredProbe.array[3], -0),
    manualMatchesJsonSemantics: JSON.stringify(manualProbe) === JSON.stringify(jsonProbe) &&
      Object.hasOwn(manualProbe.array, 0) && manualProbe.array[0] === null &&
      !Object.hasOwn(manualProbe.object, 'absentAfterJson') && Object.is(manualProbe.array[3], 0),
  },
};
writeFileSync(join(root, 'p1c-ec047-clone-microbench.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(result)}\n`);
