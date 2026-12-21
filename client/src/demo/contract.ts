import type { FrameViewModel, ReplayMeta } from '../adapter/types';

export type Order =
  | { type: 'LOAD_SHIP' | 'UNLOAD_SHIP' | 'SELL_AT_ORIS'; item: string; qty: number }
  | { type: 'SEND_SHIP_TO_ORIS' | 'SEND_SHIP_HOME' };

export interface DemoSession {
  readonly meta: ReplayMeta;
  readonly commodity: string;
  snapshot(): FrameViewModel;
  // Advance once per tick. Apply the order only on the first tick.
  advance(ticks: number, order?: Order): FrameViewModel;
}
export type CreateSession = (seed: number) => DemoSession;
