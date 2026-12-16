# Project Engineering Rules (all agents)

Harbor Economy: farm + maritime economy game. Current phase is Step 2, a headless
deterministic simulation in TypeScript (Node >= 20, vitest).

## Source of truth

- `docs/GDD.md` v0.5 plus `data/balance.json` are the single source of truth.
- Do not rewrite, "fix" or extend the GDD. Do not edit `data/balance.json`. No balance tuning
  by hand: balance is tuned later from sim output, by the owner.
- Do not invent mechanics the GDD does not describe. Anything in the GDD Backlog or
  `docs/VISION.md` is out of scope. No scope creep: no UI, no rendering, no multiplayer, no ML.
- If the GDD contradicts itself, is ambiguous, or is missing a rule you need: stop guessing,
  write an entry in `docs/GDD_ISSUES.md` (format in that file), pick the most conservative
  interim ruling, and say so in your report.
- Known rulings for v0.5 (keep them until the owner changes them):
  - Production progresses only while all inputs are available and workers > 0.
    `tools/verify_balance.js` lets progress accrue without inputs; the code must not copy that.
  - Faucet payments and port-sale payments must not pay twice for the same goods.
  - The pop growth rule and the building-count table are known gaps: log them, do not invent.

## Simulation invariants (checked every tick in tests and in the sweep)

- Resource conservation: every unit is produced, consumed, moved or sold through an explicit
  transfer. Inventory never goes negative. Nothing is duplicated or silently lost.
  For every item: start + produced - consumed - sold + bought == end.
- Money ledger: every gold change is one ledger entry typed as `faucet`, `sink` or `transfer`.
  Transfers sum to zero. Total gold == start + faucets - sinks, at every tick.
  No transaction is recorded twice.
- Production requires sufficient inputs. Workers never exceed available population or slots.
- Any violation must be reported with seed, tick, entity id and the invariant name, and the
  sweep must exit non-zero.

## Determinism

- All randomness comes from the seeded RNG in state. No `Math.random`, no `Date.now`,
  no wall clock, no iteration over unordered keys where order affects results.
- Fixed timestep. Simulation is independent of any rendering or FPS.
- Explicit, documented update order inside `step()`.
- State is serializable; a state hash is computed from the FULL state.
- Same initial state + seed + action log => identical state hash at every tick (replay).
- Different seeds only need to differ where the GDD actually has randomness.
  Do not add randomness to make a "seeds differ" test pass.

## Hard gate

`node tools/gate.mjs` runs `npm test`, the multi-seed sweep per bot, and a double run of the
same seed that must produce byte-identical output. GATE: FAIL means the task is not done,
whatever any agent claims. The sim CLI must keep supporting:
`npm run sim -- --seed N --ticks T --bot B` and `npm run sweep -- --seeds N --ticks T --bot B`,
and sim stdout must contain no timestamps or other nondeterministic text.
Agents never edit `tools/gate.mjs`, `opencode.json`, `.opencode/` or this file.

## Testing policy

- Every confirmed defect gets a regression test that fails before the fix.
- Never delete, skip, loosen or rewrite an assertion to make a test pass.
- Changing an assertion is allowed only when the old one contradicts the GDD. Then: quote the
  GDD section, log it in `docs/GDD_ISSUES.md`, and list it in your report. The reviewer may
  reject the change, and a rejected change is reverted.
- Never report a test result you did not run. Paste the real command and its output summary.
- Acceptance is based on real sim output (gate + sweep numbers), not on file or line counts.

## Workflow

- One session per group of related tasks. The reviewer still runs in a clean context
  (its own subagent task). Use `/new` when switching task group or when the context grows large.
- teacher plans and delegates, executor implements, reviewer verifies in a fresh context.
- Only the executor edits files. Never two agents editing the same files.
- No `git push`, no force operations, no deleting files without the owner's approval.

## Token and Cost Efficiency

- Read only the files relevant to the current task. Prefer targeted search and `git diff`
  over full repository scans or full file dumps. Do not re-read files that have not changed.
- Keep terminal and log output short (filter, tail, summarize).
- Run the targeted tests first, then the full suite and the gate.
- At most 2 autonomous fix attempts per reported issue. After 2 failed attempts, stop and
  report to the owner, who escalates to `opencode-go/deepseek-v4-pro` or an external reviewer.
- Report failures honestly. Correctness beats token savings.
- One session per group of related tasks, not one session per tiny change.

## Step 2 extra acceptance (owner-approved)

- T2: property-based tests with `fast-check` (devDependency) are required. Generate random
  sequences of transactions and item transfers; assert that items and gold are conserved.
- T2 runs the executor on `opencode-go/deepseek-v4-pro`. Before T2 starts, the teacher
  reminds the owner to switch the executor model; after T2 PASSes, switch back to
  `opencode-go/gpt-6-luna`.
- T3: every population change has a cause recorded in the log; an invariant checks it.
- T4: prices are never negative, NaN or Infinity; an invariant checks it.
