// client/src/render/sceneGeometry.ts
// Pure canonical scale-1 world geometry, sea lanes, full hull footprint polygons,
// obstacle polygons, exact SAT / Euclidean clearance math, and responsive viewport framing.
// Zero DOM/Canvas dependencies so Vitest geometry tests verify the exact same polygons rendered on screen.

import { TILE_HEIGHT, TILE_WIDTH, tileToScreen, type PlacedBuilding, type ScreenPoint } from './iso';

export interface WorldPoint {
  readonly x: number;
  readonly y: number;
}

export type Polygon2D = readonly WorldPoint[];

export type ObstacleCategory =
  | 'home-land'
  | 'home-pier'
  | 'home-beacon'
  | 'home-building'
  | 'oris-land'
  | 'oris-pier'
  | 'oris-building'
  | 'lighthouse';

export interface ObstaclePolygon {
  readonly id: string;
  readonly category: ObstacleCategory;
  readonly polygon: Polygon2D;
}

export interface CubicBezierCurve {
  readonly p0: WorldPoint;
  readonly p1: WorldPoint;
  readonly p2: WorldPoint;
  readonly p3: WorldPoint;
}

export interface ShipWorldPose {
  readonly x: number;
  readonly y: number;
  /** Heading angle in radians in canonical world coordinates (0 = +X east, PI = -X west). */
  readonly headingRad: number;
  readonly progress: number;
  readonly headingToOris: boolean;
  readonly lane: 'outbound' | 'inbound';
}

export interface SceneViewport {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly originX: number;
  readonly originY: number;
  readonly horizonY: number;
  readonly compact: boolean;
}

export interface ClearanceResult {
  readonly minDistance: number;
  readonly closestObstacleId: string;
  readonly closestCategory: ObstacleCategory;
  readonly worstProgress: number;
  readonly worstLane: 'outbound' | 'inbound';
  readonly worstPose: ShipWorldPose;
  readonly overlaps: boolean;
}

// Canonical grid dimensions
export const HOME_COLS = 7;
export const HOME_ROWS = 6;
export const ORIS_OFFSET_X = 12;
export const ORIS_OFFSET_Y = -6;
export const ORIS_COLS = 4;
export const ORIS_ROWS = 3;

export const ISLAND_CLIFF_HEIGHT = 17;
export const PIER_PILING_DROP = 9;

// Canonical world bounds used to fit desktop (1440px) and mobile (390px) cleanly
export const WORLD_BOUNDS = {
  minX: -222,
  maxX: 742,
  minY: -102,
  maxY: 268,
} as const;

// Ship full hull envelope in ship-local coordinates (centered at midship waterline):
// +localX = bow (forward), -localX = stern (aft), +/-localY = starboard/port beam.
// Includes bowsprit/prow, stern transom, full beam, and conservative 2-unit heave/wave margin.
export const SHIP_HULL_LOCAL_POLYGON: Polygon2D = [
  { x: 24, y: 0 },     // Bow prow tip
  { x: 14, y: 8.5 },   // Starboard bow shoulder
  { x: -16, y: 8.5 },  // Starboard quarter
  { x: -21, y: 5 },    // Starboard stern transom
  { x: -21, y: -5 },   // Port stern transom
  { x: -16, y: -8.5 }, // Port quarter
  { x: 14, y: -8.5 },  // Port bow shoulder
];

export function isoWorld(tileX: number, tileY: number): WorldPoint {
  return tileToScreen(tileX, tileY, 0, 0, TILE_WIDTH, TILE_HEIGHT);
}

/**
 * Computes responsive camera scale and origin so both islands, piers, lighthouse,
 * and full shipping lanes fit cleanly inside any viewport (desktop 1440 or mobile 390).
 */
export function computeSceneViewport(width: number, height: number): SceneViewport {
  const safeW = Math.max(240, width);
  const safeH = Math.max(200, height);
  const compact = safeW < 560;

  const padX = compact ? 10 : 24;
  const padTop = compact ? 18 : 26;
  const padBottom = compact ? 14 : 22;

  const availW = Math.max(120, safeW - padX * 2);
  const availH = Math.max(120, safeH - padTop - padBottom);

  const worldW = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
  const worldH = WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY;

  const rawScale = Math.min(availW / worldW, availH / worldH);
  const scale = Math.max(0.32, Math.min(1.65, rawScale));

  const worldCenterX = (WORLD_BOUNDS.minX + WORLD_BOUNDS.maxX) / 2;
  const worldCenterY = (WORLD_BOUNDS.minY + WORLD_BOUNDS.maxY) / 2;

  const originX = safeW * 0.5 - worldCenterX * scale;
  const originY = padTop + availH * 0.54 - worldCenterY * scale;

  // Horizon sits above Home Island's northernmost shore & frames the sunset sky cleanly
  const idealHorizonY = originY + -52 * scale;
  const horizonY = Math.max(safeH * 0.17, Math.min(safeH * 0.34, idealHorizonY));

  return {
    width: safeW,
    height: safeH,
    scale,
    originX,
    originY,
    horizonY,
    compact,
  };
}

export function worldToScreen(pt: WorldPoint, vp: SceneViewport): ScreenPoint {
  return {
    x: vp.originX + pt.x * vp.scale,
    y: vp.originY + pt.y * vp.scale,
  };
}

// ---------- Static Land, Pier & Landmark Polygons (Canonical Scale-1 World Space) ----------

function buildIslandFootprintWithCliff(
  offsetX: number,
  offsetY: number,
  cols: number,
  rows: number,
  cliffH: number
): Polygon2D {
  const top = isoWorld(offsetX - 0.5, offsetY - 0.5);
  const right = isoWorld(offsetX + cols - 0.5, offsetY - 0.5);
  const bottom = isoWorld(offsetX + cols - 0.5, offsetY + rows - 0.5);
  const left = isoWorld(offsetX - 0.5, offsetY + rows - 0.5);

  // Convex 6-point silhouette encompassing both top surface and front cliff drop
  return [
    top,
    right,
    { x: right.x, y: right.y + cliffH },
    { x: bottom.x, y: bottom.y + cliffH },
    { x: left.x, y: left.y + cliffH },
    left,
  ];
}

function buildIsoRectWithDrop(
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  dropY: number
): Polygon2D {
  const top = isoWorld(xMin, yMin);
  const right = isoWorld(xMax, yMin);
  const bottom = isoWorld(xMax, yMax);
  const left = isoWorld(xMin, yMax);
  if (dropY <= 0) {
    return [top, right, bottom, left];
  }
  return [
    top,
    right,
    { x: right.x, y: right.y + dropY },
    { x: bottom.x, y: bottom.y + dropY },
    { x: left.x, y: left.y + dropY },
    left,
  ];
}

export const HOME_ISLAND_TOP_QUAD: Polygon2D = [
  isoWorld(-0.5, -0.5),
  isoWorld(HOME_COLS - 0.5, -0.5),
  isoWorld(HOME_COLS - 0.5, HOME_ROWS - 0.5),
  isoWorld(-0.5, HOME_ROWS - 0.5),
];

export const ORIS_ISLAND_TOP_QUAD: Polygon2D = [
  isoWorld(ORIS_OFFSET_X - 0.5, ORIS_OFFSET_Y - 0.5),
  isoWorld(ORIS_OFFSET_X + ORIS_COLS - 0.5, ORIS_OFFSET_Y - 0.5),
  isoWorld(ORIS_OFFSET_X + ORIS_COLS - 0.5, ORIS_OFFSET_Y + ORIS_ROWS - 0.5),
  isoWorld(ORIS_OFFSET_X - 0.5, ORIS_OFFSET_Y + ORIS_ROWS - 0.5),
];

// Home Harbor Pier: extends SE (+tileX) from Home Island's east quay
export const HOME_PIER_TILES = { xMin: 6.45, xMax: 7.42, yMin: 2.05, yMax: 2.98 } as const;
export const HOME_PIER_TOP_QUAD: Polygon2D = [
  isoWorld(HOME_PIER_TILES.xMin, HOME_PIER_TILES.yMin),
  isoWorld(HOME_PIER_TILES.xMax, HOME_PIER_TILES.yMin),
  isoWorld(HOME_PIER_TILES.xMax, HOME_PIER_TILES.yMax),
  isoWorld(HOME_PIER_TILES.xMin, HOME_PIER_TILES.yMax),
];
export const HOME_PIER_ANCHOR: WorldPoint = isoWorld(
  (HOME_PIER_TILES.xMin + HOME_PIER_TILES.xMax) / 2,
  (HOME_PIER_TILES.yMin + HOME_PIER_TILES.yMax) / 2
);

// Oris Harbor Pier: extends SW (+tileY) from Oris Island's south-west quay
export const ORIS_PIER_TILES = { xMin: 12.15, xMax: 13.05, yMin: -3.55, yMax: -2.6 } as const;
export const ORIS_PIER_TOP_QUAD: Polygon2D = [
  isoWorld(ORIS_PIER_TILES.xMin, ORIS_PIER_TILES.yMin),
  isoWorld(ORIS_PIER_TILES.xMax, ORIS_PIER_TILES.yMin),
  isoWorld(ORIS_PIER_TILES.xMax, ORIS_PIER_TILES.yMax),
  isoWorld(ORIS_PIER_TILES.xMin, ORIS_PIER_TILES.yMax),
];
export const ORIS_PIER_ANCHOR: WorldPoint = isoWorld(
  (ORIS_PIER_TILES.xMin + ORIS_PIER_TILES.xMax) / 2,
  (ORIS_PIER_TILES.yMin + ORIS_PIER_TILES.yMax) / 2
);

// Home Harbor Entrance Beacon on Home's NE promontory (well north of the pier & ship lane)
export const HOME_BEACON_POS: WorldPoint = isoWorld(6.3, -0.25);

// Iconic Striped Lighthouse on a rocky headland NE of Oris Island (well clear of all sea lanes)
export const LIGHTHOUSE_ISLET_CENTER: WorldPoint = { x: 676, y: 92 };
export const LIGHTHOUSE_BASE_POS: WorldPoint = { x: 676, y: 86 };
export const LIGHTHOUSE_ISLET_POLYGON: Polygon2D = [
  { x: 676, y: 68 },
  { x: 718, y: 84 },
  { x: 722, y: 108 },
  { x: 682, y: 122 },
  { x: 636, y: 108 },
  { x: 634, y: 84 },
];

// Oris Citadel landmarks (on Oris Island)
export const ORIS_GUILDHALL_TILE = { x: ORIS_OFFSET_X + 1.5, y: ORIS_OFFSET_Y + 0.8 } as const;
export const ORIS_WAREHOUSE_WEST_TILE = { x: ORIS_OFFSET_X + 0.4, y: ORIS_OFFSET_Y + 1.9 } as const;
export const ORIS_MARKET_EAST_TILE = { x: ORIS_OFFSET_X + 2.8, y: ORIS_OFFSET_Y + 2.0 } as const;

// Navigational channel buoys marking the safe strait between Home and Oris
export const CHANNEL_BUOYS: readonly { readonly pos: WorldPoint; readonly color: 'teal' | 'coral' }[] = [
  { pos: { x: 266, y: 148 }, color: 'teal' },
  { pos: { x: 378, y: 142 }, color: 'coral' },
  { pos: { x: 322, y: 256 }, color: 'teal' },
];

// ---------- Maritime Berths & Dual Sea Lanes (Outbound / Inbound) ----------

// Home berth sits cleanly in open water off Home Pier's south-east face
export const HOME_BERTH_POS: WorldPoint = { x: 196, y: 194 };
// Oris berth sits cleanly in open water off Oris Pier's south-west face
export const ORIS_BERTH_POS: WorldPoint = { x: 454, y: 196 };

// Outbound lane (Home -> Oris): leaves Home berth, arcs smoothly across the sunset strait,
// aligns cleanly into the Oris harbor berth.
export const OUTBOUND_ROUTE: CubicBezierCurve = {
  p0: HOME_BERTH_POS,
  p1: { x: 256, y: 176 },
  p2: { x: 392, y: 174 },
  p3: ORIS_BERTH_POS,
};

// Inbound return lane (Oris -> Home): leaves Oris berth, sweeps south through the deep-water
// return channel, and returns smoothly to Home berth (clear maritime traffic separation).
export const INBOUND_ROUTE: CubicBezierCurve = {
  p0: ORIS_BERTH_POS,
  p1: { x: 394, y: 234 },
  p2: { x: 256, y: 238 },
  p3: HOME_BERTH_POS,
};

export function evaluateCubicBezier(curve: CubicBezierCurve, u: number): WorldPoint {
  const t = Math.max(0, Math.min(1, u));
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * curve.p0.x + 3 * mt2 * t * curve.p1.x + 3 * mt * t2 * curve.p2.x + t2 * t * curve.p3.x,
    y: mt2 * mt * curve.p0.y + 3 * mt2 * t * curve.p1.y + 3 * mt * t2 * curve.p2.y + t2 * t * curve.p3.y,
  };
}

export function evaluateCubicBezierTangent(curve: CubicBezierCurve, u: number): WorldPoint {
  const t = Math.max(0, Math.min(1, u));
  const mt = 1 - t;
  return {
    x:
      3 * mt * mt * (curve.p1.x - curve.p0.x) +
      6 * mt * t * (curve.p2.x - curve.p1.x) +
      3 * t * t * (curve.p3.x - curve.p2.x),
    y:
      3 * mt * mt * (curve.p1.y - curve.p0.y) +
      6 * mt * t * (curve.p2.y - curve.p1.y) +
      3 * t * t * (curve.p3.y - curve.p2.y),
  };
}

/**
 * Evaluates ship world position and true travel heading from normalized progress [0..1]
 * and direction (`headingToOris`).
 * - Outbound (`headingToOris = true`): u = progress along OUTBOUND_ROUTE (Home -> Oris).
 * - Inbound (`headingToOris = false`): u = 1 - progress along INBOUND_ROUTE (Oris -> Home).
 */
export function evaluateShipPose(progress: number, headingToOris: boolean): ShipWorldPose {
  const p = Math.max(0, Math.min(1, progress));
  const lane: 'outbound' | 'inbound' = headingToOris ? 'outbound' : 'inbound';
  const curve = headingToOris ? OUTBOUND_ROUTE : INBOUND_ROUTE;
  const u = headingToOris ? p : 1 - p;

  const pos = evaluateCubicBezier(curve, u);
  const tan = evaluateCubicBezierTangent(curve, u);
  const headingRad = Math.atan2(tan.y, tan.x);

  return {
    x: pos.x,
    y: pos.y,
    headingRad,
    progress: p,
    headingToOris,
    lane,
  };
}

/**
 * Transforms the full oriented ship hull footprint polygon into canonical world space
 * for exact collision & clearance checks.
 */
export function getShipHullPolygon(pose: ShipWorldPose): Polygon2D {
  const cos = Math.cos(pose.headingRad);
  const sin = Math.sin(pose.headingRad);
  return SHIP_HULL_LOCAL_POLYGON.map((v) => ({
    x: pose.x + v.x * cos - v.y * sin,
    y: pose.y + v.x * sin + v.y * cos,
  }));
}

// ---------- Static & Dynamic Obstacle Polygons ----------

export const STATIC_SCENE_OBSTACLES: readonly ObstaclePolygon[] = [
  {
    id: 'home-island',
    category: 'home-land',
    polygon: buildIslandFootprintWithCliff(0, 0, HOME_COLS, HOME_ROWS, ISLAND_CLIFF_HEIGHT),
  },
  {
    id: 'home-pier',
    category: 'home-pier',
    polygon: buildIsoRectWithDrop(
      HOME_PIER_TILES.xMin,
      HOME_PIER_TILES.xMax,
      HOME_PIER_TILES.yMin,
      HOME_PIER_TILES.yMax,
      PIER_PILING_DROP
    ),
  },
  {
    id: 'home-beacon',
    category: 'home-beacon',
    polygon: [
      { x: HOME_BEACON_POS.x - 9, y: HOME_BEACON_POS.y - 22 },
      { x: HOME_BEACON_POS.x + 9, y: HOME_BEACON_POS.y - 22 },
      { x: HOME_BEACON_POS.x + 11, y: HOME_BEACON_POS.y + 8 },
      { x: HOME_BEACON_POS.x - 11, y: HOME_BEACON_POS.y + 8 },
    ],
  },
  {
    id: 'oris-island',
    category: 'oris-land',
    polygon: buildIslandFootprintWithCliff(
      ORIS_OFFSET_X,
      ORIS_OFFSET_Y,
      ORIS_COLS,
      ORIS_ROWS,
      ISLAND_CLIFF_HEIGHT
    ),
  },
  {
    id: 'oris-pier',
    category: 'oris-pier',
    polygon: buildIsoRectWithDrop(
      ORIS_PIER_TILES.xMin,
      ORIS_PIER_TILES.xMax,
      ORIS_PIER_TILES.yMin,
      ORIS_PIER_TILES.yMax,
      PIER_PILING_DROP
    ),
  },
  {
    id: 'oris-guildhall',
    category: 'oris-building',
    polygon: buildIsoRectWithDrop(
      ORIS_GUILDHALL_TILE.x - 0.55,
      ORIS_GUILDHALL_TILE.x + 0.55,
      ORIS_GUILDHALL_TILE.y - 0.55,
      ORIS_GUILDHALL_TILE.y + 0.55,
      0
    ),
  },
  {
    id: 'oris-warehouse-west',
    category: 'oris-building',
    polygon: buildIsoRectWithDrop(
      ORIS_WAREHOUSE_WEST_TILE.x - 0.45,
      ORIS_WAREHOUSE_WEST_TILE.x + 0.45,
      ORIS_WAREHOUSE_WEST_TILE.y - 0.45,
      ORIS_WAREHOUSE_WEST_TILE.y + 0.45,
      0
    ),
  },
  {
    id: 'oris-market-east',
    category: 'oris-building',
    polygon: buildIsoRectWithDrop(
      ORIS_MARKET_EAST_TILE.x - 0.45,
      ORIS_MARKET_EAST_TILE.x + 0.45,
      ORIS_MARKET_EAST_TILE.y - 0.45,
      ORIS_MARKET_EAST_TILE.y + 0.45,
      0
    ),
  },
  {
    id: 'lighthouse-islet',
    category: 'lighthouse',
    polygon: LIGHTHOUSE_ISLET_POLYGON,
  },
  {
    id: 'lighthouse-tower',
    category: 'lighthouse',
    polygon: [
      { x: LIGHTHOUSE_BASE_POS.x - 14, y: LIGHTHOUSE_BASE_POS.y - 72 },
      { x: LIGHTHOUSE_BASE_POS.x + 14, y: LIGHTHOUSE_BASE_POS.y - 72 },
      { x: LIGHTHOUSE_BASE_POS.x + 18, y: LIGHTHOUSE_BASE_POS.y + 10 },
      { x: LIGHTHOUSE_BASE_POS.x - 18, y: LIGHTHOUSE_BASE_POS.y + 10 },
    ],
  },
];

export function buildBuildingObstacle(placed: PlacedBuilding, index: number): ObstaclePolygon {
  const tx = placed.drawTileX;
  const ty = placed.drawTileY;
  return {
    id: `building-${index}-${placed.building.id}@${tx},${ty}`,
    category: 'home-building',
    polygon: buildIsoRectWithDrop(tx - 0.45, tx + 0.45, ty - 0.45, ty + 0.45, 0),
  };
}

export function buildAllSceneObstacles(
  placedBuildings: readonly PlacedBuilding[] = []
): ObstaclePolygon[] {
  const obstacles: ObstaclePolygon[] = [...STATIC_SCENE_OBSTACLES];
  for (let i = 0; i < placedBuildings.length; i++) {
    obstacles.push(buildBuildingObstacle(placedBuildings[i], i));
  }
  return obstacles;
}

// ---------- Exact 2D Convex Polygon Intersection (SAT) & Minimum Distance ----------

function projectPolygon(poly: Polygon2D, axisX: number, axisY: number): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const proj = p.x * axisX + p.y * axisY;
    if (proj < min) min = proj;
    if (proj > max) max = proj;
  }
  return [min, max];
}

/**
 * Exact Separating Axis Theorem check for two convex 2D polygons.
 * Returns true if the polygons overlap or touch (distance <= 0).
 */
export function convexPolygonsIntersect(polyA: Polygon2D, polyB: Polygon2D): boolean {
  const polys = [polyA, polyB];
  for (let p = 0; p < 2; p++) {
    const poly = polys[p];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const edgeX = b.x - a.x;
      const edgeY = b.y - a.y;
      const len = Math.hypot(edgeX, edgeY);
      if (len < 1e-9) continue;
      const axisX = -edgeY / len;
      const axisY = edgeX / len;

      const [minA, maxA] = projectPolygon(polyA, axisX, axisY);
      const [minB, maxB] = projectPolygon(polyB, axisX, axisY);

      if (maxA < minB - 1e-9 || maxB < minA - 1e-9) {
        return false;
      }
    }
  }
  return true;
}

function pointToSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-12) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  return Math.hypot(px - cx, py - cy);
}

/**
 * Exact minimum Euclidean distance between two convex 2D polygons.
 * Returns 0 if the polygons overlap or touch.
 */
export function convexPolygonDistance(polyA: Polygon2D, polyB: Polygon2D): number {
  if (convexPolygonsIntersect(polyA, polyB)) {
    return 0;
  }
  let minDist = Infinity;

  for (let i = 0; i < polyA.length; i++) {
    const p = polyA[i];
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      const d = pointToSegmentDistance(p.x, p.y, b1.x, b1.y, b2.x, b2.y);
      if (d < minDist) minDist = d;
    }
  }

  for (let i = 0; i < polyB.length; i++) {
    const p = polyB[i];
    for (let j = 0; j < polyA.length; j++) {
      const a1 = polyA[j];
      const a2 = polyA[(j + 1) % polyA.length];
      const d = pointToSegmentDistance(p.x, p.y, a1.x, a1.y, a2.x, a2.y);
      if (d < minDist) minDist = d;
    }
  }

  return minDist;
}

/**
 * Samples the full ship hull footprint across a route and returns the exact minimum
 * Euclidean clearance against all provided scene obstacles.
 */
export function analyzeLaneClearance(
  headingToOris: boolean,
  obstacles: readonly ObstaclePolygon[],
  samples: number = 250
): ClearanceResult {
  let minDistance = Infinity;
  let closestObstacleId = '';
  let closestCategory: ObstacleCategory = 'home-land';
  let worstProgress = 0;
  let worstPose = evaluateShipPose(0, headingToOris);
  let overlaps = false;

  const steps = Math.max(2, samples);
  for (let i = 0; i <= steps; i++) {
    const progress = i / steps;
    const pose = evaluateShipPose(progress, headingToOris);
    const hull = getShipHullPolygon(pose);

    for (let j = 0; j < obstacles.length; j++) {
      const obs = obstacles[j];
      const dist = convexPolygonDistance(hull, obs.polygon);
      if (dist < minDistance) {
        minDistance = dist;
        closestObstacleId = obs.id;
        closestCategory = obs.category;
        worstProgress = progress;
        worstPose = pose;
        if (dist <= 0) {
          overlaps = true;
        }
      }
    }
  }

  return {
    minDistance,
    closestObstacleId,
    closestCategory,
    worstProgress,
    worstLane: headingToOris ? 'outbound' : 'inbound',
    worstPose,
    overlaps,
  };
}
