import { BALANCE, getBuilding } from '../../../src/sim/balance';
import { newExtendedState, type Action, type ExtendedState } from '../../../src/sim/state';
import { step } from '../../../src/sim/step';
import { EngineSessionError } from './errors';

export const SESSION_COMMODITY = 'banh_mi';
export const WARMUP_MAX_TICKS = 100_000;

export const WARMUP_BUILD_TILES = [
  ...Array.from({ length: 5 }, (_, tileX) => ({
    buildingId: 'nong_tra_lua' as const,
    tileX,
    tileY: 0,
  })),
  ...Array.from({ length: 3 }, (_, tileX) => ({
    buildingId: 'coi_xay' as const,
    tileX,
    tileY: 1,
  })),
  ...Array.from({ length: 4 }, (_, tileX) => ({
    buildingId: 'lo_banh' as const,
    tileX,
    tileY: 2,
  })),
] as const;

export function createWarmupActions(): Action[] {
  const actions: Action[] = WARMUP_BUILD_TILES.map(({ buildingId, tileX, tileY }) => ({
    type: 'BUILD',
    buildingId,
    tileX,
    tileY,
  }));
  const workerSlots = WARMUP_BUILD_TILES.reduce(
    (total, building) => total + getBuilding(building.buildingId).worker_slots,
    0
  );
  for (let worker = 0; worker < workerSlots; worker++) actions.push({ type: 'HIRE_WORKER' });
  return actions;
}

function assertSeed(seed: number): void {
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) {
    throw new EngineSessionError(
      'INVALID_SEED',
      `seed must be a finite safe integer; received ${String(seed)}`
    );
  }
}

export function prepareTradeState(seed: number): ExtendedState {
  assertSeed(seed);
  const actions = createWarmupActions();
  let state = step(newExtendedState(seed), actions).state;
  let knownViolationCount = 0;

  for (let elapsed = 0; elapsed <= WARMUP_MAX_TICKS; elapsed++) {
    const newViolation = state.invariantViolations[knownViolationCount];
    if (newViolation) {
      throw new Error(
        `Warmup invariant violation seed=${newViolation.seed} tick=${newViolation.tick} ` +
        `entity=${newViolation.entity} invariant=${newViolation.invariant}: ${newViolation.message}`
      );
    }
    knownViolationCount = state.invariantViolations.length;
    if ((state.player.inventory[SESSION_COMMODITY] ?? 0) >= BALANCE.ship.capacity) return state;
    if (elapsed === WARMUP_MAX_TICKS) break;
    state = step(state, []).state;
  }

  throw new Error(
    `Warmup did not reach ship capacity within ${WARMUP_MAX_TICKS} ticks: ` +
    `seed=${seed} tick=${state.tick} ${SESSION_COMMODITY}=` +
    `${state.player.inventory[SESSION_COMMODITY] ?? 0}, capacity=${BALANCE.ship.capacity}`
  );
}
