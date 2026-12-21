import { describe, expect, it } from 'vitest';
import type { BuildingView, ShipView } from '../src/adapter';
import {
  computeShipProgress,
  interpolateShipProgress,
  resolveBuildingVisualPositions,
  resolveShipMotionState,
  screenToTile,
  TILE_HEIGHT,
  TILE_WIDTH,
  tileToScreen,
} from '../src/render/iso';

describe('isometric 2:1 coordinate transforms', () => {
  it('uses 64x32 (2:1) tile dimensions by default (GDD §11.1)', () => {
    expect(TILE_WIDTH).toBe(64);
    expect(TILE_HEIGHT).toBe(32);

    const origin = tileToScreen(0, 0);
    const stepX = tileToScreen(1, 0);
    const stepY = tileToScreen(0, 1);

    expect(origin).toEqual({ x: 0, y: 0 });
    expect(stepX).toEqual({ x: 32, y: 16 });
    expect(stepY).toEqual({ x: -32, y: 16 });
  });

  it('round-trips tileToScreen -> screenToTile accurately across coordinates and origins', () => {
    const origins = [
      { ox: 0, oy: 0 },
      { ox: 320, oy: 180 },
      { ox: -125.5, oy: 412.25 },
    ];
    const coords = [
      [0, 0],
      [1, 0],
      [0, 1],
      [4, 3],
      [-2, 5],
      [6.5, 2.25],
    ];

    for (const { ox, oy } of origins) {
      for (const [tx, ty] of coords) {
        const screen = tileToScreen(tx, ty, ox, oy);
        const back = screenToTile(screen.x, screen.y, ox, oy);
        expect(back.tileX).toBeCloseTo(tx, 9);
        expect(back.tileY).toBeCloseTo(ty, 9);
      }
    }
  });
});

describe('ship progress & interpolation', () => {
  const baseShip: ShipView = {
    id: 'ship-1',
    x: 0,
    y: 0,
    cargo: {},
    cargoTotal: 0,
    capacity: 50,
    atHome: true,
    atOris: false,
    ticksToArrival: 0,
  };

  it('computes 0 at home, 1 at Oris, and smooth progress in transit', () => {
    expect(computeShipProgress(baseShip, 300)).toBe(0);
    expect(computeShipProgress({ ...baseShip, atHome: false, atOris: true, x: 300 }, 300)).toBe(1);

    // Outbound (departed x=0, 150 ticks left out of 300 -> 0.5)
    expect(
      computeShipProgress(
        { ...baseShip, atHome: false, atOris: false, x: 0, ticksToArrival: 150 },
        300
      )
    ).toBeCloseTo(0.5, 6);

    // Inbound (departed x=300, 60 ticks left out of 300 -> 0.2 away from home)
    expect(
      computeShipProgress(
        { ...baseShip, atHome: false, atOris: false, x: 300, ticksToArrival: 60 },
        300
      )
    ).toBeCloseTo(0.2, 6);
  });

  it('interpolates ship progress between two frames', () => {
    const a: ShipView = { ...baseShip, atHome: false, atOris: false, x: 0, ticksToArrival: 240 }; // 0.2
    const b: ShipView = { ...baseShip, atHome: false, atOris: false, x: 0, ticksToArrival: 180 }; // 0.4

    const mid = interpolateShipProgress(a, b, 0.5, 300);
    expect(mid.progress).toBeCloseTo(0.3, 6);
    expect(mid.headingToOris).toBe(true);

    const retA: ShipView = { ...baseShip, atHome: false, atOris: false, x: 300, ticksToArrival: 180 }; // 0.6
    const retB: ShipView = { ...baseShip, atHome: false, atOris: false, x: 300, ticksToArrival: 120 }; // 0.4
    const retMid = interpolateShipProgress(retA, retB, 0.5, 300);
    expect(retMid.progress).toBeCloseTo(0.5, 6);
    expect(retMid.headingToOris).toBe(false);

    expect(interpolateShipProgress(null, null, 0.5, 300).progress).toBeNull();
  });

  it('preserves actual inbound/outbound heading when paused on a single snapshot', () => {
    const inboundMid: ShipView = { ...baseShip, atHome: false, atOris: false, x: 300, ticksToArrival: 120 };
    const pausedIn = interpolateShipProgress(inboundMid, inboundMid, 0, 300);
    expect(pausedIn.progress).toBeCloseTo(0.4, 6);
    expect(pausedIn.headingToOris).toBe(false);

    const outboundLate: ShipView = { ...baseShip, atHome: false, atOris: false, x: 0, ticksToArrival: 60 };
    const pausedOut = interpolateShipProgress(outboundLate, outboundLate, 0, 300);
    expect(pausedOut.progress).toBeCloseTo(0.8, 6);
    expect(pausedOut.headingToOris).toBe(true);

    const motion = resolveShipMotionState(inboundMid, inboundMid, 0, 300);
    expect(motion.phase).toBe('inbound');
    expect(motion.isMoving).toBe(true);
  });
});

describe('building visual placement', () => {
  it('keeps distinct coordinates intact and deterministically separates collisions', () => {
    const buildings: BuildingView[] = [
      { id: 'nong_tra_lua', label: 'Nông trại lúa', tileX: 0, tileY: 0, workerCount: 1, progress: 0 },
      { id: 'coi_xay', label: 'Cối xay', tileX: 1, tileY: 0, workerCount: 1, progress: 0 },
      { id: 'lo_banh', label: 'Lò bánh', tileX: 0, tileY: 0, workerCount: 1, progress: 0 },
    ];

    const placed = resolveBuildingVisualPositions(buildings, 5, 5);
    expect(placed).toHaveLength(3);
    expect(placed[0]).toMatchObject({ drawTileX: 0, drawTileY: 0, wasDisplaced: false });
    expect(placed[1]).toMatchObject({ drawTileX: 1, drawTileY: 0, wasDisplaced: false });
    expect(placed[2].wasDisplaced).toBe(true);
    const coords = new Set(placed.map((p) => `${p.drawTileX},${p.drawTileY}`));
    expect(coords.size).toBe(3);
  });
});
