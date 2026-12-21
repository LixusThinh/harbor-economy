// client/src/playback/controller.ts
// Pure, deterministic playback & scrubbing state machine for recorded frames.
// Zero off-by-one errors when seeking to any arbitrary tick.

import type { EventEntry, FrameViewModel, ReplayDocument } from '../adapter';

export const PLAYBACK_SPEEDS = [1, 2, 4, 16] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export interface InterpolationBracket {
  prevIndex: number;
  nextIndex: number;
  alpha: number;
}

/**
 * Returns the index of the latest frame whose `frame.tick <= targetTick`.
 * - If targetTick <= frames[0].tick -> 0
 * - If targetTick >= frames[last].tick -> frames.length - 1
 * - Exact match on frames[i].tick -> i (never i-1 or i+1)
 */
export function findFrameIndexAtTick(
  frames: readonly FrameViewModel[],
  targetTick: number
): number {
  if (frames.length === 0) return -1;
  if (targetTick <= frames[0].tick) return 0;
  const last = frames.length - 1;
  if (targetTick >= frames[last].tick) return last;

  let lo = 0;
  let hi = last;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const t = frames[mid].tick;
    if (t === targetTick) return mid;
    if (t < targetTick) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  // `hi` is the largest index with frames[hi].tick < targetTick
  return Math.max(0, hi);
}

/**
 * Computes the interpolation bracket [prevIndex, nextIndex] and alpha in [0, 1]
 * for a continuous tick value.
 */
export function getInterpolationBracket(
  frames: readonly FrameViewModel[],
  tick: number
): InterpolationBracket {
  if (frames.length <= 1) {
    return { prevIndex: 0, nextIndex: 0, alpha: 0 };
  }
  const prevIndex = findFrameIndexAtTick(frames, tick);
  const last = frames.length - 1;
  if (prevIndex >= last) {
    return { prevIndex: last, nextIndex: last, alpha: 0 };
  }
  const t0 = frames[prevIndex].tick;
  const t1 = frames[prevIndex + 1].tick;
  if (tick <= t0 || t1 <= t0) {
    return { prevIndex, nextIndex: prevIndex + 1, alpha: 0 };
  }
  const alpha = Math.max(0, Math.min(1, (tick - t0) / (t1 - t0)));
  return { prevIndex, nextIndex: prevIndex + 1, alpha };
}

/**
 * Finds the next event tick strictly greater than `currentTick` (or null).
 */
export function findNextEventTick(
  events: readonly EventEntry[],
  currentTick: number
): number | null {
  for (const ev of events) {
    if (ev.tick > currentTick) return ev.tick;
  }
  return null;
}

/**
 * Finds the previous event tick strictly less than `currentTick` (or null).
 */
export function findPrevEventTick(
  events: readonly EventEntry[],
  currentTick: number
): number | null {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].tick < currentTick) return events[i].tick;
  }
  return null;
}

export class PlaybackController {
  private readonly doc: ReplayDocument;
  private currentTick: number;
  private playing = false;
  private speed: PlaybackSpeed = 1;

  constructor(doc: ReplayDocument) {
    this.doc = doc;
    this.currentTick = doc.frames[0]?.tick ?? 0;
  }

  get document(): ReplayDocument {
    return this.doc;
  }

  get minTick(): number {
    return this.doc.frames[0]?.tick ?? 0;
  }

  get maxTick(): number {
    const frames = this.doc.frames;
    return frames[frames.length - 1]?.tick ?? 0;
  }

  get tick(): number {
    return this.currentTick;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentSpeed(): PlaybackSpeed {
    return this.speed;
  }

  setPlaying(next: boolean): void {
    if (next && this.currentTick >= this.maxTick) {
      this.currentTick = this.minTick;
    }
    this.playing = next;
  }

  togglePlay(): boolean {
    this.setPlaying(!this.playing);
    return this.playing;
  }

  setSpeed(speed: PlaybackSpeed): void {
    this.speed = speed;
  }

  seekToTick(targetTick: number): void {
    const clamped = Math.max(this.minTick, Math.min(this.maxTick, targetTick));
    this.currentTick = clamped;
  }

  jumpToNextEvent(): number | null {
    const next = findNextEventTick(this.doc.allEvents, Math.floor(this.currentTick));
    if (next !== null) {
      this.seekToTick(next);
    }
    return next;
  }

  jumpToPrevEvent(): number | null {
    const prev = findPrevEventTick(this.doc.allEvents, Math.ceil(this.currentTick));
    if (prev !== null) {
      this.seekToTick(prev);
    }
    return prev;
  }

  /**
   * Advances playback by `dtSeconds` of real time.
   * Base rate (1x) advances `meta.every` sim ticks per real second (1 frame/sec),
   * so 2x/4x/16x scale cleanly without overwhelming weak laptops.
   */
  advance(dtSeconds: number): boolean {
    if (!this.playing || !Number.isFinite(dtSeconds) || dtSeconds <= 0) {
      return false;
    }
    const baseTicksPerSec = this.doc.meta.every ?? 60;
    const nextTick = this.currentTick + dtSeconds * baseTicksPerSec * this.speed;
    if (nextTick >= this.maxTick) {
      this.currentTick = this.maxTick;
      this.playing = false;
      return true;
    }
    this.currentTick = nextTick;
    return true;
  }

  getCurrentState(): {
    frame: FrameViewModel;
    nextFrame: FrameViewModel;
    frameIndex: number;
    alpha: number;
  } {
    const frames = this.doc.frames;
    const bracket = getInterpolationBracket(frames, this.currentTick);
    return {
      frame: frames[bracket.prevIndex],
      nextFrame: frames[bracket.nextIndex],
      frameIndex: bracket.prevIndex,
      alpha: bracket.alpha,
    };
  }
}
