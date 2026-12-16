// src/sim/replay.ts
// Command log + deterministic replay.
//
// A CommandLog is the sequence of action batches applied per tick. Running the
// same initial state with the same log always produces the same final state
// (and the same state hash at every tick), because `step` is pure and all
// randomness comes from the seeded RNG stored in state.

import type { Action, ExtendedState } from './state';
import { step } from './step';
import { stateHash } from './hash';

/** Actions applied on one tick. `tick` is the state tick BEFORE the step runs. */
export interface CommandLogEntry {
  tick: number;
  actions: Action[];
}

export type CommandLog = CommandLogEntry[];

/** Returns the actions for the step that will advance `state.tick` by one. */
export type ActionProvider = (state: ExtendedState, tick: number) => Action[];

export interface HashMilestone {
  tick: number;
  hash: string;
}

export interface RunResult {
  finalState: ExtendedState;
  log: CommandLog;
  /** State hashes at every `hashEvery` tick boundary (empty when not requested). */
  hashes: HashMilestone[];
}

/**
 * Run `ticks` steps from `initialState`, asking `actionsFor` for each tick's
 * commands. Pure: `initialState` is never mutated.
 */
export function runSimulation(
  initialState: ExtendedState,
  ticks: number,
  actionsFor: ActionProvider,
  options: { hashEvery?: number } = {}
): RunResult {
  if (!Number.isInteger(ticks) || ticks < 0) {
    throw new Error(`runSimulation: ticks must be a non-negative integer, got ${String(ticks)}`);
  }
  const hashEvery = options.hashEvery ?? 0;
  if (hashEvery !== 0 && (!Number.isInteger(hashEvery) || hashEvery < 1)) {
    throw new Error(
      `runSimulation: hashEvery must be a positive integer, got ${String(hashEvery)}`
    );
  }

  let state = initialState;
  const log: CommandLog = [];
  const hashes: HashMilestone[] = [];

  for (let i = 0; i < ticks; i++) {
    const actions = actionsFor(state, state.tick);
    log.push({ tick: state.tick, actions });
    state = step(state, actions).state;

    if (hashEvery > 0 && state.tick % hashEvery === 0) {
      hashes.push({ tick: state.tick, hash: stateHash(state) });
    }
  }

  return { finalState: state, log, hashes };
}

/**
 * Replay a command log from `initialState`. Each entry must match the current
 * state tick, so a truncated or reordered log fails loudly instead of silently
 * replaying the wrong thing.
 */
export function replay(initialState: ExtendedState, log: CommandLog): ExtendedState {
  let state = initialState;
  for (const entry of log) {
    if (entry.tick !== state.tick) {
      throw new Error(
        `replay: log entry tick ${entry.tick} does not match state tick ${state.tick}`
      );
    }
    state = step(state, entry.actions).state;
  }
  return state;
}

/** Replay a command log and capture full-state hashes at each tick interval. */
export function replayWithHashes(
  initialState: ExtendedState,
  log: CommandLog,
  hashEvery: number
): { finalState: ExtendedState; hashes: HashMilestone[] } {
  if (!Number.isInteger(hashEvery) || hashEvery < 1) {
    throw new Error(`replayWithHashes: hashEvery must be a positive integer, got ${String(hashEvery)}`);
  }

  let state = initialState;
  const hashes: HashMilestone[] = [];
  for (const entry of log) {
    if (entry.tick !== state.tick) {
      throw new Error(
        `replay: log entry tick ${entry.tick} does not match state tick ${state.tick}`
      );
    }
    state = step(state, entry.actions).state;
    if (state.tick % hashEvery === 0) {
      hashes.push({ tick: state.tick, hash: stateHash(state) });
    }
  }
  return { finalState: state, hashes };
}
