#!/usr/bin/env node
// tools/gate.mjs: the hard acceptance gate. Red = FAIL, no discussion.
// Agents must not edit this file (enforced in .opencode/agents/executor.md).
//
// Steps (all must pass):
//   1. npm test                       -> unit + invariant tests
//   2. npm run sweep, per bot          -> multi-seed sweep; the sim must exit
//                                         non-zero on ANY invariant violation
//   3. determinism                     -> same seed run twice, stdout must be
//                                         byte-identical and non-empty
//
// Usage: node tools/gate.mjs [--seeds 100] [--ticks 10800] [--bots builder,lazy] [--seed 42]

import { spawnSync } from 'node:child_process';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1]]);
    return acc;
  }, [])
);
const SEEDS = args.seeds ?? '100';
const TICKS = args.ticks ?? '10800';
const BOTS = (args.bots ?? 'builder,lazy').split(',');
const DET_SEED = args.seed ?? '42';

function run(label, cmd) {
  process.stdout.write(`\n=== ${label}\n$ ${cmd}\n`);
  const r = spawnSync(cmd, { shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  process.stdout.write(out.length > 4000 ? '...' + out.slice(-4000) : out);
  return { ok: r.status === 0, status: r.status, stdout: r.stdout ?? '' };
}

const results = [];

results.push(['npm test', run('unit + invariant tests', 'npm test').ok]);

for (const bot of BOTS) {
  const r = run(`sweep bot=${bot}`, `npm run --silent sweep -- --seeds ${SEEDS} --ticks ${TICKS} --bot ${bot}`);
  results.push([`sweep ${bot} x${SEEDS} seeds`, r.ok]);
}

const simCmd = `npm run --silent sim -- --seed ${DET_SEED} --ticks ${TICKS} --bot ${BOTS[0]}`;
const a = run('determinism run A', simCmd);
const b = run('determinism run B', simCmd);
const same = a.ok && b.ok && a.stdout.length > 0 && a.stdout === b.stdout;
results.push([`determinism seed=${DET_SEED}`, same]);

console.log('\n=== GATE SUMMARY');
for (const [name, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
const pass = results.every(([, ok]) => ok);
console.log(pass ? 'GATE: PASS' : 'GATE: FAIL');
process.exit(pass ? 0 : 1);
