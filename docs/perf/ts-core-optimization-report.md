# TypeScript clone candidate (P1) — results

## Decision

**Adopt the single clone-only candidate.** On the same Node runtime and hardware, its Builder and Lazy median end-to-end times improved by 19–27%, with non-overlapping measured ranges. The existing 2,000-tick dense dispatch-only workload improved by 48%; there was no repeatable regression in Lazy or dense. The aspirational 2× Builder and 60% clone-cost goals were not met by end-to-end/profile data; the measured improvement nevertheless exceeds run-to-run noise.

The candidate replaces the JSON string round trip in `step()` with a recursive JSON-semantics-preserving copy. A `Record<keyof ExtendedState, true>` schema map makes changes to the typed top-level state visible at compile time. Dynamic recursive traversal preserves extra/future fields, nested data, and legacy serialized shapes. It does not mutate the input or share mutable state.

## Identity and environment

- **BASE:** `ec047378bc70bb3c0940da520e2395368754bf64`
- **Worktree/branch:** `D:\Projects\Playground\harbor-economy-p1`, `perf/ts-core-after-t5`
- **Runtime:** Node `v24.22.1`; npm `12.2.3`
- **Hardware:** Intel Core i5-11400H (11th Gen, 2.70 GHz)
- **OS clarification:** the current OS caption is Windows 11 Home Single Language, build `10.0.26300`. The baseline note labels that same build number “Windows 10”; the actual caption was rechecked for this candidate run.
- No dependencies or lockfile changes.

## Correctness and immutable BASE traces

The BASE traces were generated before editing production source. There are 14 bot traces (Builder/Lazy × seeds `0, 1, 7, 42, 12345, 2147483648, 4294967295`, 10,800 ticks each) and six existing-test-derived scenarios: queued trade at the day boundary, trust cap/clamp ordering, no-sell embargo, valid/repeated gift, saturated rum sale, and a 400-tick sustained successful trade cycle.

Each trace stores its initial state and per-tick actions, full-state hash, ordered events, item/gold ledger entries captured immediately before Step 8 clears them, and invariant results. Raw traces and summaries are outside Git under `%LOCALAPPDATA%\Temp\opencode\harbor-20261217\` with `p1c-ec047-*` names.

| Differential result | BASE self-check | Candidate vs BASE |
|---|---:|---:|
| Trace files | 20 | 20 |
| Paired trace ticks | 151,605 | 151,605 |
| Replays checked twice | All | All |
| Independent bot traces | 14 | 14 |
| Mismatches | 0 | 0 |
| Invariant violations | 0 | 0 |

The sustained trade scenario recorded 480 successful item-ledger entries and 400 gold-ledger entries. The dense command workload below remains dispatch/validation-only and is not represented as a trade-heavy scenario.

The focused clone suite has 14 tests covering E1–E10: input immutability; repeated determinism; nested mutation independence in both directions; retained history; branch isolation; ledger/inventory/cargo/prices/NPC/queues; custom `StepFn`; legacy states without optional city counters; future/extra fields and JSON property/array semantics; and cyclic/BigInt failure behavior. Two test-only negative controls prove the aliasing and field-presence checks reject an intentionally shallow clone and an intentionally omitted field. Existing T5 assertions were not changed.

## End-to-end measurements

Commands used for each bot/dense case, run sequentially with one warmup and five measured runs:

```powershell
node tools/perf/ts-core.mjs --mode=bench --bot=builder --ticks=10800 --warmups=1 --rounds=5 --cases=builder-42,builder-7
node tools/perf/ts-core.mjs --mode=bench --bot=lazy --ticks=10800 --warmups=1 --rounds=5 --cases=lazy-42,lazy-7
node tools/perf/ts-core.mjs --mode=bench --scenario=dense --ticks=2000 --warmups=1 --rounds=5 --cases=dense-42
```

| Workload | BASE median ms (min–max) | Candidate median ms (min–max) | Runtime reduction | BASE → candidate median ticks/s | Final hash |
|---|---:|---:|---:|---:|---|
| Builder, seed 42, 10,800 | 5,165.981 (5,043.674–5,592.667) | 3,956.230 (3,869.827–4,021.855) | 23.4% | 2,090.600 → 2,729.872 | `208a11eb` |
| Builder, seed 7, 10,800 | 5,441.861 (5,284.988–5,658.293) | 3,962.225 (3,901.906–3,987.254) | 27.2% | 1,984.615 → 2,725.741 | `5981cb5f` |
| Lazy, seed 42, 10,800 | 4,827.931 (4,724.592–4,984.497) | 3,908.463 (3,838.828–3,951.696) | 19.0% | 2,236.983 → 2,763.235 | `f37dfa2a` |
| Lazy, seed 7, 10,800 | 5,017.947 (4,946.914–5,217.522) | 3,810.329 (3,757.950–3,964.233) | 24.1% | 2,152.275 → 2,834.401 | `3b44dbb2` |
| Dense dispatch-only, seed 42, 2,000 | 356.344 (338.477–392.464) | 185.404 (183.187–218.017) | 48.0% | 5,612.554 → 10,787.254 | `405b5b18` |

All requested ticks executed, all repeated runs had the same final hash, and each workload reported zero invariant violations. Every BASE and candidate range in the table is separated.

### Builder seed-42 scale

One warmup and five measured runs at each horizon:

| Ticks | BASE median ms | Candidate median ms | Runtime reduction | Final hash |
|---:|---:|---:|---:|---|
| 1,000 | 101.411 | 67.362 | 33.6% | `41f2f76e` |
| 5,000 | 1,267.865 | 899.110 | 29.1% | `043727af` |
| 10,800 | 5,408.138 | 3,972.620 | 26.5% | `208a11eb` |
| 21,600 | 26,938.061 | 18,234.362 | 32.3% | `9c10ed7a` |

## Clone comparison and CPU profiles

The separate clone microbenchmark uses the same captured Builder seed-42 snapshots for JSON round-trip, `structuredClone`, and the exact candidate algorithm. Seven measurements were taken per method/snapshot; this microbenchmark is supporting evidence, not the adoption basis.

| Snapshot tick | JSON round-trip median µs | Candidate median µs | Candidate change | structuredClone median µs |
|---:|---:|---:|---:|---:|
| 1,000 | 99.8 | 113.9 | 14.1% slower | 144.1 |
| 5,000 | 373.4 | 237.5 | 36.4% faster | 516.3 |
| 10,800 | 826.4 | 349.0 | 57.8% faster | 1,107.6 |
| 21,600 | 2,656.7 | 1,140.0 | 57.1% faster | 3,023.2 |

`structuredClone` was not adopted: its semantics probe preserved an undefined object member, an array hole, `NaN`, and negative zero where JSON round-trip omits the member, converts the array slot and non-finite value to `null`, and normalizes `-0` to `+0`. The candidate matched the JSON-semantics probe.

Node CPU profiles used the same `runTicks` sampling window and `tools/perf/summarize-cpu.mjs` filter as the BASE report. Values are sampled estimates:

| Profile | BASE cloneState self | Candidate cloneState inclusive | Candidate cloneState exclusive self | Candidate helper self |
|---|---:|---:|---:|---:|
| Builder seed 42, 10,800 | 5,137.13 ms (90.28%) | 3,940.30 ms (91.62%) | 38.24 ms (0.89%) | `cloneJsonValue` 3,671.23 ms; `copyProperty` 230.82 ms |
| Lazy seed 42, 10,800 | 4,813.69 ms (92.81%) | 3,882.74 ms (92.92%) | 13.81 ms (0.33%) | `cloneJsonValue` 3,654.80 ms; `copyProperty` 214.12 ms |

Because candidate cloning is split among a small `cloneState` frame and recursive helpers, comparing only the candidate function's exclusive self would be misleading; the table includes its inclusive time and helper self samples. The inclusive clone operation is about 23% faster for Builder and 19% faster for Lazy in these profiles. The profile target of 60% clone CPU reduction is not reached.

## Allocation/GC and verification

`--trace-gc` and `process.memoryUsage()` were sampled every 500 ticks, without forced GC. BASE recorded 65 Scavenge/Mark-Compact lines, sampled peak heap `195,568,072` bytes, and sampled peak RSS `338,169,856` bytes. Candidate recorded 64 lines, sampled peak heap `193,598,936` bytes, and sampled peak RSS `342,351,872` bytes. These are sampled process-wide peaks, not true or state-only peak memory; startup and TypeScript tooling contribute.

Verification on the candidate tree before final commit: `npx tsc --noEmit` exited 0; `npm test` exited 0 with 36 files and 238 tests passed. The focused cloning/T5/queue/replay run exited 0 with 40 tests passed. The hard gate result is reported separately after it runs on the final candidate commit.

## Raw evidence and limitations

Raw BASE/candidate benchmark logs, CPU profiles/summaries, memory logs, trace JSONL files, and differential summaries remain external under `%LOCALAPPDATA%\Temp\opencode\harbor-20261217\`. The reviewed BASE report remains at `docs/perf/ts-core-baseline.md`.

The Builder 10,800 target of 2× was not met: seed-42 throughput increased about 31%, not 100%. The candidate's small 1,000-tick clone microbenchmark is slower, but the end-to-end 1,000-tick workload is faster and no end-to-end regression was observed. CPU-profile values are sampled estimates; memory maxima are sampled; the dense workload is dispatch-only. The current OS caption is Windows 11 on build `10.0.26300`, despite the BASE report's Windows 10 label.
