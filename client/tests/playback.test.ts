import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseAndAdaptReplay } from '../src/adapter';
import {
  findFrameIndexAtTick,
  findNextEventTick,
  findPrevEventTick,
  getInterpolationBracket,
  PlaybackController,
} from '../src/playback/controller';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtureRaw = readFileSync(resolve(__dirname, 'fixtures/sample-frames.json'), 'utf8');

describe('playback frame lookup and scrubbing (zero off-by-one)', () => {
  const doc = parseAndAdaptReplay(fixtureRaw); // frame ticks: 0, 60, 120, 180

  it('maps arbitrary ticks to exact frame indices without off-by-one errors', () => {
    expect(findFrameIndexAtTick(doc.frames, -10)).toBe(0);
    expect(findFrameIndexAtTick(doc.frames, 0)).toBe(0);
    expect(findFrameIndexAtTick(doc.frames, 1)).toBe(0);
    expect(findFrameIndexAtTick(doc.frames, 59)).toBe(0);
    expect(findFrameIndexAtTick(doc.frames, 60)).toBe(1);
    expect(findFrameIndexAtTick(doc.frames, 61)).toBe(1);
    expect(findFrameIndexAtTick(doc.frames, 119)).toBe(1);
    expect(findFrameIndexAtTick(doc.frames, 120)).toBe(2);
    expect(findFrameIndexAtTick(doc.frames, 179)).toBe(2);
    expect(findFrameIndexAtTick(doc.frames, 180)).toBe(3);
    expect(findFrameIndexAtTick(doc.frames, 999)).toBe(3);
  });

  it('computes accurate interpolation brackets between consecutive frames', () => {
    expect(getInterpolationBracket(doc.frames, 0)).toEqual({ prevIndex: 0, nextIndex: 1, alpha: 0 });
    expect(getInterpolationBracket(doc.frames, 30)).toEqual({ prevIndex: 0, nextIndex: 1, alpha: 0.5 });
    expect(getInterpolationBracket(doc.frames, 60)).toEqual({ prevIndex: 1, nextIndex: 2, alpha: 0 });
    expect(getInterpolationBracket(doc.frames, 150)).toEqual({ prevIndex: 2, nextIndex: 3, alpha: 0.5 });
    expect(getInterpolationBracket(doc.frames, 180)).toEqual({ prevIndex: 3, nextIndex: 3, alpha: 0 });
  });

  it('seeks, advances at speed multipliers, and jumps between events', () => {
    const ctrl = new PlaybackController(doc);
    expect(ctrl.minTick).toBe(0);
    expect(ctrl.maxTick).toBe(180);
    expect(ctrl.getCurrentState().frame.tick).toBe(0);

    // Seek to end then back to 0
    ctrl.seekToTick(180);
    expect(ctrl.getCurrentState().frame.tick).toBe(180);
    expect(ctrl.getCurrentState().frame.playerGoldMg).toBe(6125250);
    expect(ctrl.getCurrentState().frame.cityPopulation).toBe(500);

    ctrl.seekToTick(0);
    expect(ctrl.getCurrentState().frame.tick).toBe(0);
    expect(ctrl.getCurrentState().frame.playerGoldMg).toBe(5000000);

    // Event navigation (event ticks in fixture: 15, 55, 120, 180)
    expect(findNextEventTick(doc.allEvents, 0)).toBe(15);
    expect(ctrl.jumpToNextEvent()).toBe(15);
    expect(ctrl.tick).toBe(15);
    expect(ctrl.jumpToNextEvent()).toBe(55);
    expect(ctrl.jumpToPrevEvent()).toBe(15);
    expect(findPrevEventTick(doc.allEvents, 15)).toBeNull();

    // Advance with speed multiplier (every=60 -> 1x = 60 ticks/s, 2x = 120 ticks/s)
    ctrl.seekToTick(0);
    ctrl.setSpeed(2);
    ctrl.setPlaying(true);
    ctrl.advance(0.5); // +60 ticks
    expect(ctrl.tick).toBeCloseTo(60, 6);
    expect(ctrl.getCurrentState().frame.tick).toBe(60);

    // Stops cleanly at maxTick
    ctrl.advance(5);
    expect(ctrl.tick).toBe(180);
    expect(ctrl.isPlaying).toBe(false);
  });
});
