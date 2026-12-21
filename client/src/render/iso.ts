// client/src/render/iso.ts
// Pure isometric 2:1 (64x32) coordinate math, ship route interpolation,
// and deterministic visual placement helpers. No DOM/Canvas dependencies.

import type { BuildingView, ShipView } from '../adapter';

export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface TilePoint {
  tileX: number;
  tileY: number;
}

/**
 * Converts isometric grid tile coordinates (tileX, tileY) to screen pixel
 * coordinates (center of the tile diamond). Default tile is 64x32 (2:1, GDD §11.1).
 */
export function tileToScreen(
  tileX: number,
  tileY: number,
  originX: number = 0,
  originY: number = 0,
  tileW: number = TILE_WIDTH,
  tileH: number = TILE_HEIGHT
): ScreenPoint {
  return {
    x: originX + (tileX - tileY) * (tileW / 2),
    y: originY + (tileX + tileY) * (tileH / 2),
  };
}

/**
 * Exact inverse of tileToScreen: converts screen pixel coordinates back to
 * floating-point isometric tile coordinates.
 */
export function screenToTile(
  screenX: number,
  screenY: number,
  originX: number = 0,
  originY: number = 0,
  tileW: number = TILE_WIDTH,
  tileH: number = TILE_HEIGHT
): TilePoint {
  const dx = screenX - originX;
  const dy = screenY - originY;
  const halfW = tileW / 2;
  const halfH = tileH / 2;
  return {
    tileX: (dx / halfW + dy / halfH) / 2,
    tileY: (dy / halfH - dx / halfW) / 2,
  };
}

/**
 * Computes normalized ship progress along the Home (0) -> Oris (1) sea lane.
 * Matches sim shipping state:
 * - atHome: 0
 * - atOris: 1
 * - in transit: ship.x stays at departure dock (0 = outbound, >0 = inbound),
 *   ticksToArrival counts down from portDistanceTicks to 0.
 */
export function computeShipProgress(
  ship: ShipView | null,
  portDistanceTicks: number
): number | null {
  if (!ship) return null;
  if (ship.atHome === true) return 0;
  if (ship.atOris === true) return 1;

  const dist = portDistanceTicks > 0 ? portDistanceTicks : 300;
  if (ship.ticksToArrival !== null && ship.ticksToArrival > 0) {
    const clampedRemaining = Math.max(0, Math.min(dist, ship.ticksToArrival));
    // If departure dock x === 0 (or missing), ship is heading outbound to Oris.
    const outbound = ship.x === null || ship.x === 0;
    return outbound ? (dist - clampedRemaining) / dist : clampedRemaining / dist;
  }

  if (ship.x !== null) {
    return Math.max(0, Math.min(1, ship.x / dist));
  }
  return null;
}

/**
 * Linearly interpolates ship route progress between two frames at alpha in [0, 1].
 */
export function interpolateShipProgress(
  shipA: ShipView | null,
  shipB: ShipView | null,
  alpha: number,
  portDistanceTicks: number
): { progress: number | null; headingToOris: boolean } {
  const clampedAlpha = Math.max(0, Math.min(1, alpha));
  const pA = computeShipProgress(shipA, portDistanceTicks);
  const pB = computeShipProgress(shipB, portDistanceTicks);

  if (pA === null && pB === null) {
    return { progress: null, headingToOris: true };
  }
  if (pA === null) {
    return { progress: pB, headingToOris: true };
  }
  if (pB === null) {
    return { progress: pA, headingToOris: pA < 0.5 };
  }

  const progress = pA + (pB - pA) * clampedAlpha;
  let headingToOris = pB >= pA;
  if (Math.abs(pB - pA) < 1e-6) {
    // At dock or constant position: point toward destination.
    headingToOris = pA <= 0.5;
  }
  return { progress, headingToOris };
}

export interface PlacedBuilding {
  building: BuildingView;
  drawTileX: number;
  drawTileY: number;
  wasDisplaced: boolean;
}

/**
 * Places buildings at their exact (tileX, tileY). When multiple buildings share
 * the same tile (e.g., BuilderBot omits tileX/tileY and defaults to 0,0),
 * subsequent colliding buildings are deterministically placed onto the next
 * free tile in the island grid so every building remains visible.
 */
export function resolveBuildingVisualPositions(
  buildings: readonly BuildingView[],
  gridCols: number = 7,
  gridRows: number = 6
): PlacedBuilding[] {
  const occupied = new Set<string>();
  const result: PlacedBuilding[] = [];

  const keyOf = (x: number, y: number) => `${x},${y}`;

  // Pass 1: claim distinct native tiles for the first building at each coordinate.
  const pending: { index: number; building: BuildingView }[] = [];
  const slots: (PlacedBuilding | null)[] = new Array(buildings.length).fill(null);

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const tx = Math.round(b.tileX);
    const ty = Math.round(b.tileY);
    const k = keyOf(tx, ty);
    if (!occupied.has(k)) {
      occupied.add(k);
      slots[i] = {
        building: b,
        drawTileX: tx,
        drawTileY: ty,
        wasDisplaced: false,
      };
    } else {
      pending.push({ index: i, building: b });
    }
  }

  // Pass 2: assign colliding buildings deterministically row-by-row.
  let scanRow = 0;
  let scanCol = 0;
  for (const item of pending) {
    let placed = false;
    while (scanRow < gridRows * 3) {
      const k = keyOf(scanCol, scanRow);
      if (!occupied.has(k)) {
        occupied.add(k);
        slots[item.index] = {
          building: item.building,
          drawTileX: scanCol,
          drawTileY: scanRow,
          wasDisplaced: true,
        };
        placed = true;
        break;
      }
      scanCol += 1;
      if (scanCol >= gridCols) {
        scanCol = 0;
        scanRow += 1;
      }
    }
    if (!placed) {
      slots[item.index] = {
        building: item.building,
        drawTileX: item.building.tileX,
        drawTileY: item.building.tileY,
        wasDisplaced: true,
      };
    }
  }

  for (const entry of slots) {
    if (entry) result.push(entry);
  }
  return result;
}
