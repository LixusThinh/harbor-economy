// client/tests/scene-geometry.test.ts
// Exhaustive 2D polygon collision & minimum-clearance tests for the full oriented ship hull
// across both Outbound (Home -> Oris) and Inbound (Oris -> Home) paths, endpoints, and viewports.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseAndAdaptReplay, type BuildingView } from '../src/adapter';
import { resolveBuildingVisualPositions } from '../src/render/iso';
import {
  analyzeLaneClearance,
  buildAllSceneObstacles,
  computeSceneViewport,
  convexPolygonDistance,
  convexPolygonsIntersect,
  evaluateShipPose,
  getShipHullPolygon,
  HOME_COLS,
  HOME_ROWS,
  STATIC_SCENE_OBSTACLES,
  worldToScreen,
} from '../src/render/sceneGeometry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtureRaw = readFileSync(resolve(__dirname, 'fixtures/sample-frames.json'), 'utf8');

function buildFullHomeIslandBuildings(): BuildingView[] {
  const ids = [
    'nong_tra_lua',
    'coi_xay',
    'lo_banh',
    'ben_ca',
    'lam_truong',
    'xuong_cua',
    'don_dien_bong',
    'xuong_det',
    'don_dien_mia',
    'xuong_rum',
  ];
  const list: BuildingView[] = [];
  for (let y = 0; y < HOME_ROWS; y++) {
    for (let x = 0; x < HOME_COLS; x++) {
      const id = ids[(y * HOME_COLS + x) % ids.length];
      list.push({
        id,
        label: id,
        tileX: x,
        tileY: y,
        workerCount: 1,
        progress: 0.5,
      });
    }
  }
  return list;
}

describe('2D convex polygon collision and clearance math', () => {
  it('detects overlapping polygons and computes exact Euclidean distance when separated', () => {
    const sqA = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const sqOverlap = [
      { x: 9, y: 5 },
      { x: 19, y: 5 },
      { x: 19, y: 15 },
      { x: 9, y: 15 },
    ];
    const sqSeparated = [
      { x: 15, y: 0 },
      { x: 25, y: 0 },
      { x: 25, y: 10 },
      { x: 15, y: 10 },
    ];
    const sqDiag = [
      { x: 13, y: 14 },
      { x: 23, y: 14 },
      { x: 23, y: 24 },
      { x: 13, y: 24 },
    ];

    expect(convexPolygonsIntersect(sqA, sqOverlap)).toBe(true);
    expect(convexPolygonDistance(sqA, sqOverlap)).toBe(0);

    expect(convexPolygonsIntersect(sqA, sqSeparated)).toBe(false);
    expect(convexPolygonDistance(sqA, sqSeparated)).toBeCloseTo(5, 6);

    expect(convexPolygonsIntersect(sqA, sqDiag)).toBe(false);
    expect(convexPolygonDistance(sqA, sqDiag)).toBeCloseTo(5, 6); // 3-4-5 triangle
  });
});

describe('ship full-hull clearance across outbound and inbound paths', () => {
  const doc = parseAndAdaptReplay(fixtureRaw);
  const samplePlaced = resolveBuildingVisualPositions(doc.frames[1].buildings, HOME_COLS, HOME_ROWS);
  const fullGridPlaced = resolveBuildingVisualPositions(buildFullHomeIslandBuildings(), HOME_COLS, HOME_ROWS);

  it('never intersects land, piers, lighthouse, beacon, or any building on outbound path', () => {
    const obstacles = buildAllSceneObstacles(fullGridPlaced);
    const result = analyzeLaneClearance(true, obstacles, 400);

    expect(result.overlaps).toBe(false);
    expect(result.minDistance).toBeGreaterThanOrEqual(8);

    // Explicitly verify every obstacle category remains strictly clear
    for (const obs of obstacles) {
      for (let i = 0; i <= 200; i++) {
        const pose = evaluateShipPose(i / 200, true);
        const hull = getShipHullPolygon(pose);
        expect(convexPolygonsIntersect(hull, obs.polygon)).toBe(false);
      }
    }
  });

  it('never intersects land, piers, lighthouse, beacon, or any building on inbound return path', () => {
    const obstacles = buildAllSceneObstacles(fullGridPlaced);
    const result = analyzeLaneClearance(false, obstacles, 400);

    expect(result.overlaps).toBe(false);
    expect(result.minDistance).toBeGreaterThanOrEqual(8);

    for (const obs of obstacles) {
      for (let i = 0; i <= 200; i++) {
        const pose = evaluateShipPose(i / 200, false);
        const hull = getShipHullPolygon(pose);
        expect(convexPolygonsIntersect(hull, obs.polygon)).toBe(false);
      }
    }
  });

  it('maintains strict full-hull clearance at both docked endpoints (Home and Oris)', () => {
    const obstacles = buildAllSceneObstacles(samplePlaced);
    const endpoints = [
      evaluateShipPose(0, true),   // Docked at Home facing outbound
      evaluateShipPose(0, false),  // Arrived at Home from inbound
      evaluateShipPose(1, true),   // Arrived at Oris from outbound
      evaluateShipPose(1, false),  // Docked at Oris facing inbound
    ];

    for (const pose of endpoints) {
      const hull = getShipHullPolygon(pose);
      for (const obs of obstacles) {
        const dist = convexPolygonDistance(hull, obs.polygon);
        expect(dist).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('keeps outbound and inbound lanes visually separated in open water and inside desktop/mobile viewports', () => {
    const outMid = evaluateShipPose(0.5, true);
    const inMid = evaluateShipPose(0.5, false);
    // Outbound uses northern strait lane, inbound uses southern return lane
    expect(inMid.y - outMid.y).toBeGreaterThan(25);
    expect(Math.cos(outMid.headingRad)).toBeGreaterThan(0.8); // Heading east toward Oris
    expect(Math.cos(inMid.headingRad)).toBeLessThan(-0.8);   // Heading west toward Home

    const viewports = [
      computeSceneViewport(1440, 740),
      computeSceneViewport(860, 680),
      computeSceneViewport(390, 340),
    ];

    for (const vp of viewports) {
      for (const headingToOris of [true, false]) {
        for (let i = 0; i <= 40; i++) {
          const pose = evaluateShipPose(i / 40, headingToOris);
          const hull = getShipHullPolygon(pose);
          for (const pt of hull) {
            const screen = worldToScreen(pt, vp);
            expect(screen.x).toBeGreaterThanOrEqual(0);
            expect(screen.x).toBeLessThanOrEqual(vp.width);
            expect(screen.y).toBeGreaterThanOrEqual(vp.horizonY);
            expect(screen.y).toBeLessThanOrEqual(vp.height);
          }
        }
      }
    }
  });

  it('keeps lighthouse well clear of both shipping routes', () => {
    const lighthouseObstacles = STATIC_SCENE_OBSTACLES.filter((o) => o.category === 'lighthouse');
    expect(lighthouseObstacles.length).toBeGreaterThanOrEqual(2);

    const outRes = analyzeLaneClearance(true, lighthouseObstacles, 200);
    const inRes = analyzeLaneClearance(false, lighthouseObstacles, 200);

    expect(outRes.overlaps).toBe(false);
    expect(inRes.overlaps).toBe(false);
    expect(outRes.minDistance).toBeGreaterThan(140);
    expect(inRes.minDistance).toBeGreaterThan(140);
  });
});
