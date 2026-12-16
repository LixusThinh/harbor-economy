// GDD §8.2: bankruptcy is a lose condition held over `bankrupt_ticks` ticks.
// The text says "gold < 0", which the ledger makes impossible, so "broke" means
// not even one worker's wage is left (interim ruling, see docs/GDD_ISSUES.md).

import { BALANCE } from './balance';

/** Consecutive broke ticks after observing `gold` (mg) at the end of a tick. */
export function nextBrokeTicks(previous: number, gold: number): number {
  return gold < BALANCE.wage_per_worker_per_tick ? previous + 1 : 0;
}

export function isBankrupt(brokeTicks: number): boolean {
  return brokeTicks >= BALANCE.lose_conditions.bankrupt_ticks;
}
