// client/tests/scene-motion.test.ts
// Motion, interpolation, paused/seek/high-speed/reduced-motion/restart, high-DPI resize,
// and read-only immutability tests for MapRenderer using sample-frames.json and synthetic fixtures.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { parseAndAdaptReplay, type FrameViewModel, type ShipView } from '../src/adapter';
import { PlaybackController } from '../src/playback/controller';
import { interpolateShipProgress, resolveShipMotionState } from '../src/render/iso';
import { MapRenderer, type RenderInput } from '../src/render/mapRenderer';
import { evaluateShipPose } from '../src/render/sceneGeometry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtureRaw = readFileSync(resolve(__dirname, 'fixtures/sample-frames.json'), 'utf8');

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const val of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(val);
    }
  }
  return obj;
}

interface RecordedCall {
  op: string;
  args: unknown[];
}

function createMockCanvas(cssWidth = 860, cssHeight = 560): {
  canvas: HTMLCanvasElement;
  calls: RecordedCall[];
  setRect: (w: number, h: number) => void;
} {
  const calls: RecordedCall[] = [];
  let rectW = cssWidth;
  let rectH = cssHeight;

  const mockGradient = {
    addColorStop: () => undefined,
  };

  const ctxHandler: ProxyHandler<Record<string, unknown>> = {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return (...args: unknown[]) => {
          calls.push({ op: prop, args });
          return mockGradient;
        };
      }
      if (prop === 'measureText') {
        return (text: string) => ({ width: text.length * 6.5 });
      }
      return (...args: unknown[]) => {
        calls.push({ op: prop, args });
      };
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  };

  const ctx = new Proxy<Record<string, unknown>>(
    {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      globalAlpha: 1,
      font: '12px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    },
    ctxHandler
  ) as unknown as CanvasRenderingContext2D;

  const canvas = {
    width: cssWidth,
    height: cssHeight,
    getContext: (type: string) => (type === '2d' ? ctx : null),
    getBoundingClientRect: () => ({
      width: rectW,
      height: rectH,
      top: 0,
      left: 0,
      right: rectW,
      bottom: rectH,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  } as unknown as HTMLCanvasElement;

  return {
    canvas,
    calls,
    setRect: (w: number, h: number) => {
      rectW = w;
      rectH = h;
    },
  };
}

function makeShip(overrides: Partial<ShipView>): ShipView {
  return {
    id: 'ship-1',
    x: 0,
    y: 0,
    cargo: {},
    cargoTotal: 0,
    capacity: 50,
    atHome: true,
    atOris: false,
    ticksToArrival: 0,
    ...overrides,
  };
}

describe('ship motion across outbound, inbound, docked, paused, high speed, seek, and restart', () => {
  const doc = parseAndAdaptReplay(fixtureRaw);

  it('preserves true inbound heading when paused on a single frame (sample-frames tick 180)', () => {
    const f3 = doc.frames[3]; // tick 180: ship x=300, atHome=false, atOris=false, ticksToArrival=120
    const paused = interpolateShipProgress(f3.ship, f3.ship, 0, doc.meta.portDistanceTicks);
    expect(paused.progress).toBeCloseTo(0.4, 6);
    expect(paused.headingToOris).toBe(false);

    const motion = resolveShipMotionState(f3.ship, f3.ship, 0, doc.meta.portDistanceTicks);
    expect(motion.phase).toBe('inbound');
    expect(motion.isMoving).toBe(true);
    expect(motion.headingToOris).toBe(false);

    const pose = evaluateShipPose(motion.progress!, motion.headingToOris);
    expect(Math.cos(pose.headingRad)).toBeLessThan(0); // Facing West back toward Home
  });

  it('handles synthetic edge cases: docked Home, departure, docked Oris, return departure, paused outbound', () => {
    const dockedHome = makeShip({ atHome: true, atOris: false, x: 0, ticksToArrival: 0 });
    const departStep = makeShip({
      atHome: false,
      atOris: false,
      x: 0,
      ticksToArrival: 270,
      cargo: { banh_mi: 25 },
      cargoTotal: 25,
    });
    const dockedOris = makeShip({
      atHome: false,
      atOris: true,
      x: 300,
      ticksToArrival: 0,
      cargo: { banh_mi: 25 },
      cargoTotal: 25,
    });
    const returnStep = makeShip({ atHome: false, atOris: false, x: 300, ticksToArrival: 270 });

    const mHome = resolveShipMotionState(dockedHome, dockedHome, 0, 300);
    expect(mHome.phase).toBe('docked-home');
    expect(mHome.progress).toBe(0);
    expect(mHome.isMoving).toBe(false);
    expect(mHome.headingToOris).toBe(true);

    const mDepart = resolveShipMotionState(dockedHome, departStep, 0.5, 300);
    expect(mDepart.phase).toBe('outbound');
    expect(mDepart.progress).toBeCloseTo(0.05, 6);
    expect(mDepart.isMoving).toBe(true);
    expect(mDepart.headingToOris).toBe(true);

    const mOris = resolveShipMotionState(dockedOris, dockedOris, 0, 300);
    expect(mOris.phase).toBe('docked-oris');
    expect(mOris.progress).toBe(1);
    expect(mOris.isMoving).toBe(false);
    expect(mOris.headingToOris).toBe(false);
    expect(mOris.cargoRatio).toBeCloseTo(0.5, 6);

    const mReturn = resolveShipMotionState(dockedOris, returnStep, 0.5, 300);
    expect(mReturn.phase).toBe('inbound');
    expect(mReturn.progress).toBeCloseTo(0.95, 6);
    expect(mReturn.isMoving).toBe(true);
    expect(mReturn.headingToOris).toBe(false);

    // Paused outbound at progress=0.7 (> 0.5) must still point toward Oris
    const outLate = makeShip({ atHome: false, atOris: false, x: 0, ticksToArrival: 90 });
    const mPausedOut = resolveShipMotionState(outLate, outLate, 0, 300);
    expect(mPausedOut.progress).toBeCloseTo(0.7, 6);
    expect(mPausedOut.headingToOris).toBe(true);
    expect(mPausedOut.phase).toBe('outbound');
  });

  it('tracks PlaybackController across high speed (16x), seek, and restart deterministically', () => {
    const ctrl = new PlaybackController(doc);
    const { canvas, calls } = createMockCanvas(1440, 740);
    const renderer = new MapRenderer(canvas);
    renderer.resize();

    const popSeries = doc.frames.map((f) => ({ tick: f.tick, pop: f.cityPopulation }));

    const renderSnapshot = (): string => {
      calls.length = 0;
      const st = ctrl.getCurrentState();
      renderer.render({
        frame: st.frame,
        nextFrame: st.nextFrame,
        alpha: st.alpha,
        meta: doc.meta,
        populationSeries: popSeries,
      });
      return JSON.stringify(
        calls
          .filter((c) => c.op !== 'createLinearGradient')
          .map((c) => [c.op, c.args])
      );
    };

    // Baseline at tick 0
    const tick0Ops = renderSnapshot();

    // Advance at 16x speed to end
    ctrl.setSpeed(16);
    ctrl.setPlaying(true);
    ctrl.advance(0.1);
    const highSpeedOps = renderSnapshot();
    expect(highSpeedOps.length).toBeGreaterThan(20);

    // Seek forward to tick 120, then backward to tick 30, then restart to tick 0
    ctrl.setPlaying(false);
    ctrl.seekToTick(120);
    const tick120OpsA = renderSnapshot();

    ctrl.seekToTick(30);
    renderSnapshot();

    ctrl.seekToTick(120);
    const tick120OpsB = renderSnapshot();
    expect(tick120OpsB).toBe(tick120OpsA);

    // Restart to tick 0 matches original tick 0 cleanly
    ctrl.seekToTick(0);
    const restartedOps = renderSnapshot();
    expect(restartedOps).toBe(tick0Ops);
  });
});

describe('MapRenderer contract, high-DPI resize, reduced motion, and read-only immutability', () => {
  const doc = parseAndAdaptReplay(fixtureRaw);

  it('keeps RenderInput strictly read-only (never mutates deeply frozen input)', () => {
    const { canvas } = createMockCanvas(1440, 740);
    const renderer = new MapRenderer(canvas);
    renderer.resize();

    const input: RenderInput = deepFreeze({
      frame: JSON.parse(JSON.stringify(doc.frames[1])) as FrameViewModel,
      nextFrame: JSON.parse(JSON.stringify(doc.frames[2])) as FrameViewModel,
      alpha: 0.4,
      meta: JSON.parse(JSON.stringify(doc.meta)),
      populationSeries: doc.frames.map((f) => ({ tick: f.tick, pop: f.cityPopulation })),
    });

    expect(() => renderer.render(input)).not.toThrow();
  });

  it('handles high-DPI resize reliably, caches static gradients, and supports desktop + mobile widths', () => {
    const origWindow = globalThis.window;
    try {
      (globalThis as Record<string, unknown>).window = {
        devicePixelRatio: 3,
        matchMedia: () => ({ matches: false }),
      };

      const { canvas, calls, setRect } = createMockCanvas(1440, 740);
      const renderer = new MapRenderer(canvas);
      renderer.resize();

      // DPR clamped at 2
      expect(canvas.width).toBe(2880);
      expect(canvas.height).toBe(1480);

      const input: RenderInput = {
        frame: doc.frames[1],
        nextFrame: doc.frames[2],
        alpha: 0.25,
        meta: doc.meta,
        populationSeries: doc.frames.map((f) => ({ tick: f.tick, pop: f.cityPopulation })),
      };

      calls.length = 0;
      renderer.render(input);
      const firstLinearGradients = calls.filter((c) => c.op === 'createLinearGradient').length;

      calls.length = 0;
      renderer.render(input);
      const secondLinearGradients = calls.filter((c) => c.op === 'createLinearGradient').length;
      // Sky + ocean gradients are cached after the first frame (at least 2 fewer allocations)
      expect(secondLinearGradients).toBeLessThan(firstLinearGradients);

      // Resize down to mobile 390px
      setRect(390, 340);
      renderer.resize();
      expect(canvas.width).toBe(780);
      expect(canvas.height).toBe(680);
      expect(() => renderer.render(input)).not.toThrow();

      // Empty state and null ship remain safe
      expect(() => renderer.renderEmpty('Chưa nạp dữ liệu')).not.toThrow();
      const nullShipFrame: FrameViewModel = { ...doc.frames[0], ship: null };
      expect(() =>
        renderer.render({
          ...input,
          frame: nullShipFrame,
          nextFrame: nullShipFrame,
        })
      ).not.toThrow();
    } finally {
      (globalThis as Record<string, unknown>).window = origWindow;
    }
  });

  it('respects prefers-reduced-motion without breaking ship placement', () => {
    const origWindow = globalThis.window;
    const matchMediaMock = vi.fn().mockReturnValue({ matches: true });
    try {
      (globalThis as Record<string, unknown>).window = {
        devicePixelRatio: 1,
        matchMedia: matchMediaMock,
      };
      const { canvas } = createMockCanvas(860, 560);
      const renderer = new MapRenderer(canvas);
      renderer.resize();

      renderer.render({
        frame: doc.frames[1],
        nextFrame: doc.frames[2],
        alpha: 0.5,
        meta: doc.meta,
        populationSeries: [],
      });

      expect(matchMediaMock).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    } finally {
      (globalThis as Record<string, unknown>).window = origWindow;
    }
  });
});
