# TypeScript core performance baseline (P1 Stage B)

## Identity and environment

- **BASE:** `ec047378bc70bb3c0940da520e2395368754bf64` (reviewed T5 SHA)
- **Worktree:** `D:\Projects\Playground\harbor-economy-p1`, branch `perf/ts-core-after-t5`
- **Runtime:** Node `v24.22.1`, npm `12.2.3`; Windows 10 `10.0.26300`; Intel Core i5-11400H (11th Gen, 2.70 GHz)
- `npm ci` exited 0; `package-lock.json` remained byte-identical (SHA-1 `ec2ffbb409922a9fabe24a0cc9c6622398684fdc`).
- Benchmark/profile scripts: `tools/perf/ts-core.mjs` and `tools/perf/summarize-cpu.mjs`. The performance script directly calls `buildInitialState` / `newExtendedState`, bot policy, and `step`; no CLI process, logs, file writes, hash or output work occurs in timed intervals. Timing starts immediately before `runTicks`, so it includes initial state construction (`createRunState`), bot construction, and, for bot workloads, the per-tick observation/policy work in `oneAction` as well as `step`. The Builder CPU profile estimates `oneAction` at about 1.22% inclusive CPU; this is small but means the measurement is not a pure `step()` timing. The final state hash and invariant-violation count are checked after timing. Default invariant cadence is unchanged (every tick).
- **Harness Git-format tree SHA-1 (uncommitted `tools/perf/` contents):** `364a88ab2940325bff3d1f0e850e71d5501a5e5f`.

## Repeatable workloads and measured runs

Commands (run sequentially; one warm-up and five measured runs per case):

```powershell
node tools/perf/ts-core.mjs --mode=bench --bot=builder --ticks=10800 --warmups=1 --rounds=5 --cases=builder-42,builder-7
node tools/perf/ts-core.mjs --mode=bench --bot=lazy --ticks=10800 --warmups=1 --rounds=5 --cases=lazy-42,lazy-7
node tools/perf/ts-core.mjs --mode=bench --scenario=dense --ticks=2000 --warmups=1 --rounds=5 --cases=dense-42
```

The dense case reuses the 2,000-tick action sequence from `tests/dense-commands.test.ts` with seed 42; its logging/hash/replay work is intentionally excluded from core timing. That test's `newExtendedState` starts with empty inventories and has no NPC matching the `GIFT` target. Consequently, its repeated `LOAD_SHIP`/`UNLOAD_SHIP` actions often fail and its `GIFT` action targets a missing NPC. This is mainly a command-dispatch/validation workload, not successful Oris trade or commercial flow; do not cite the dense profile's clone share as evidence about trade-heavy behavior. All bot cases executed all 10,800 requested ticks. Each case had zero invariant violations, and each set of repeated runs produced the same final hash.

| Workload | Executed ticks | Median ms | Min–max ms | Median ticks/s | Final hash |
|---|---:|---:|---:|---:|---|
| Builder, seed 42 | 10,800 | 5,151.881 | 5,116.719–5,200.129 | 2,096.322 | `208a11eb` |
| Lazy, seed 42 | 10,800 | 4,869.849 | 4,833.249–4,932.112 | 2,217.728 | `f37dfa2a` |
| Builder, seed 7 | 10,800 | 5,271.724 | 5,193.253–5,330.909 | 2,048.666 | `5981cb5f` |
| Lazy, seed 7 | 10,800 | 4,797.613 | 4,716.841–4,926.583 | 2,251.119 | `3b44dbb2` |
| Dense commands, seed 42 | 2,000 | 362.114 | 324.504–405.038 | 5,523.123 | `405b5b18` |

The existing T5 correctness tests are short targeted fixtures, not a sustained dense-command trace. No new T5 action sequence was invented; the existing dense-command regression scenario above is the sustained dense workload used here.

## CPU profile

The raw Node CPU profiles were captured in separate, instrumented processes (not used as benchmark timings). The summary script restricts samples to the window from the first through last `runTicks` stack, retaining GC samples occurring in that simulation interval while excluding process startup/transpilation. Sample times are statistical estimates, not exact wall accounting. Repeat commands (write outputs under the external temp directory):

```powershell
node --cpu-prof --cpu-prof-dir=$env:LOCALAPPDATA\Temp\opencode\harbor-20261217 --cpu-prof-name=p1b-ec047-builder42.cpuprofile tools/perf/ts-core.mjs --mode=run --seed=42 --bot=builder --ticks=10800
node tools/perf/summarize-cpu.mjs $env:LOCALAPPDATA\Temp\opencode\harbor-20261217\p1b-ec047-builder42.cpuprofile 50
```

| Profile | `cloneState` self | `step` inclusive | GC self |
|---|---:|---:|---:|
| Builder seed 42, 10,800 ticks | 4,894.40 ms (90.25%) | 5,295.36 ms (97.64%) | 48.69 ms (0.90%) |
| Lazy seed 42, 10,800 ticks | 4,579.32 ms (92.05%) | 4,882.14 ms (98.13%) | 43.95 ms (0.88%) |
| Dense seed 42, 2,000 ticks | 332.54 ms (84.07%) | 375.58 ms (94.95%) | 15.37 ms (3.89%) |

The dense profile has only 253 samples in its run window, so its 84.07% `cloneState` share has high sampling variance and is low-confidence/indicative only. Do not use that result alone to claim clone dominance.

Other Builder profile samples: `applyCommands` self 114.20 ms (2.11%); market/pricing inclusive 96.89 ms (1.79%); invariant work (`runMetricsAndInvariants`) inclusive 78.94 ms (1.46%); `obsFromState` inclusive 23.88 ms (0.44%), Oris observation inclusive 24.05 ms (0.44%), policy `act` inclusive 29.69 ms (0.55%); `faucetStream` self/inclusive 12.01/18.66 ms (0.22/0.34%); `shipAction` inclusive 7.81 ms (0.14%). These other costs are small beside cloning.

## State growth and scaling

A separate Builder seed-42 growth pass sampled the listed ticks through 21,600. Serialized bytes are UTF-8 `JSON.stringify(state)` size. The JSON round-trip clone timing is a three-sample median microbenchmark at each snapshot; it is **not** a speedup claim and is separate from the end-to-end timings.

| Tick | State JSON bytes | Applied command IDs | Item/gold ledger entries | Event log entries | Population history | Buildings | Checkpoint bytes | JSON-clone median µs |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 1,686 | 0 | 0 / 0 | 0 | 0 | 5 | 272 | 16.5 |
| 100 | 4,389 | 100 | 0 / 0 | 0 | 0 | 9 | 314 | 48.2 |
| 1,000 | 11,596 | 1,000 | 0 / 0 | 0 | 0 | 9 | 314 | 120.0 |
| 3,000 | 29,599 | 3,000 | 0 / 0 | 0 | 0 | 9 | 315 | 225.7 |
| 5,000 | 49,868 | 5,000 | 0 / 0 | 0 | 1 | 34 | 317 | 403.9 |
| 10,000 | 98,968 | 10,000 | 0 / 0 | 0 | 2 | 81 | 320 | 772.7 |
| 10,800 | 106,975 | 10,800 | 0 / 0 | 0 | 2 | 81 | 321 | 778.2 |
| 21,600 | 313,906 | 21,600 | 0 / 0 | 0 | 5 | 1,251 | 326 | 2,999.5 |

At every sampled tick, commandQueue had zero entries/actions and eventLog serialized to 2 bytes (empty array); invariantCheckpoint kept the same six-key shape. `step()` calls `Ledger.clearEntries()` after that tick's invariant checks, so the zero item/gold entry counts are persistent-state counts after each completed tick; they do not mean the ledger was inactive, since entries can exist transiently during a tick. The EventLog was empty in this bot scenario. Observed state growth is principally the per-tick `appliedCommandIds` map and, at later ticks, the Builder's building list; ledger entries do not accumulate in state in this run.

Builder seed-42 scaling used one warm-up plus three measured runs at each horizon with:

```powershell
node tools/perf/ts-core.mjs --mode=scale --bot=builder --seed=42 --horizons=1000,5000,10800,21600 --warmups=1 --rounds=3
```

| Ticks | Median ms | Min–max ms | Median ticks/s | Median ms/tick |
|---:|---:|---:|---:|---:|
| 1,000 | 107.812 | 105.551–111.470 | 9,275.380 | 0.108 |
| 5,000 | 1,189.038 | 1,177.324–1,196.592 | 4,205.079 | 0.238 |
| 10,800 | 5,137.257 | 5,067.305–5,187.581 | 2,102.289 | 0.476 |
| 21,600 | 25,701.224 | 25,651.614–26,026.575 | 840.427 | 1.190 |

Observed cost/tick rises roughly 11× from 1,000 to 21,600 ticks; doubling 10,800 to 21,600 ticks takes about 5× the wall time. This is consistent with increasing full-state clone work, not a linear tick-cost profile.

## Allocation / GC caveats

A separate `--trace-gc` / `process.memoryUsage()` pass sampled every 500 ticks using `node --trace-gc tools/perf/ts-core.mjs --mode=memory --seed=42 --bot=builder --ticks=10800 --interval=500`. It observed 65 GC trace lines (63 Scavenge, 2 Mark-Compact); the process-wide trace includes startup/transpilation. Sampled peak `heapUsed` was 192,070,392 bytes and sampled peak RSS was 339,705,856 bytes. Samples can miss true peaks, and initial heap/RSS includes Node, TypeScript, and ts-node overhead; these are not state-only memory figures. No forced GC was used.

## Baseline decision

**Observed:** In the Builder and Lazy bot profiles, `cloneState` accounts for 90-92% of sampled simulation self CPU, with `step` inclusive at 98%; clone cost and whole-run cost both rise with state size. The dense command-dispatch/validation profile reports 84.07% clone self CPU but has only 253 samples and is low-confidence/indicative, not evidence about successful trade flow. Invariants, ledger/entry work, market/shipping, and policy/observation construction are not comparable sampled CPU hotspots in these runs.

**Recommendation:** evidence justifies a small, isolated clone-only candidate for teacher review. No production/source/test optimization has been started in this baseline stage. Preserve this SHA and these exact harness inputs as the comparison baseline; do not proceed without a fresh handoff/authorization.

## Raw evidence

All raw logs and CPU profiles are external to Git at `%LOCALAPPDATA%\Temp\opencode\harbor-20261217\`, named with `p1b-ec047`:

- `p1b-ec047-bench-builder.log`, `p1b-ec047-bench-lazy.log`, `p1b-ec047-bench-dense.log`
- `p1b-ec047-scale-builder42.log`, `p1b-ec047-state-growth-builder42.log`
- `p1b-ec047-builder42.cpuprofile`, `p1b-ec047-lazy42.cpuprofile`, `p1b-ec047-dense42.cpuprofile`, and matching CPU summary JSONs
- `p1b-ec047-memory-gc-builder42.log`
- `p1b-ec047-npm-ci.log`




## Additional reproduction commands

```powershell
node tools/perf/ts-core.mjs --mode=growth --seed=42 --bot=builder --ticks=21600 --horizons=0,100,1000,3000,5000,10000,10800,21600
node tools/perf/ts-core.mjs --mode=memory --seed=42 --bot=builder --ticks=10800 --interval=500
node --cpu-prof --cpu-prof-dir=$env:LOCALAPPDATA\Temp\opencode\harbor-20261217 --cpu-prof-name=p1b-ec047-lazy42.cpuprofile tools/perf/ts-core.mjs --mode=run --seed=42 --bot=lazy --ticks=10800
node tools/perf/summarize-cpu.mjs $env:LOCALAPPDATA\Temp\opencode\harbor-20261217\p1b-ec047-lazy42.cpuprofile 50
node --cpu-prof --cpu-prof-dir=$env:LOCALAPPDATA\Temp\opencode\harbor-20261217 --cpu-prof-name=p1b-ec047-dense42.cpuprofile tools/perf/ts-core.mjs --mode=run --scenario=dense --seed=42 --ticks=2000
node tools/perf/summarize-cpu.mjs $env:LOCALAPPDATA\Temp\opencode\harbor-20261217\p1b-ec047-dense42.cpuprofile 50
```



## Final hard-gate validation

- Command: `node tools/gate.mjs`
- Start: `2026-12-17T01:04:00.7805795+07:00`; exit: `0`
- Log: `%LOCALAPPDATA%\Temp\opencode\harbor-20261217\p1b-ec047-gate.log`
- Gate summary (verbatim):

```text
=== GATE SUMMARY
PASS npm test
PASS sweep builder x100 seeds
PASS sweep lazy x100 seeds
PASS determinism seed=42
GATE: PASS
```
