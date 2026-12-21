// client/src/render/mapRenderer.ts
// 2.5D isometric sunset diorama Canvas renderer for Harbor Economy.
// Preserves MapRenderer(canvas), resize(), renderEmpty(), render(RenderInput),
// replay compatibility, and strictly read-only treatment of economic state.

import type { FrameViewModel, ReplayMeta } from '../adapter';
import {
  drawBuildingLabelPills,
  drawChannelBuoy,
  drawHarborPier,
  drawHomeBeacon,
  drawLighthouseHeadland,
  drawOrisCitadel,
  drawPineTree,
  drawProductionBuilding,
  drawRoundedPill,
  drawStreetLantern,
  type BuildingLabelAnchor,
} from './buildings';
import {
  resolveBuildingVisualPositions,
  resolveShipMotionState,
  TILE_HEIGHT,
  TILE_WIDTH,
  type PlacedBuilding,
} from './iso';
import { PALETTE } from './palette';
import {
  CHANNEL_BUOYS,
  computeSceneViewport,
  evaluateCubicBezier,
  evaluateShipPose,
  HOME_COLS,
  HOME_PIER_ANCHOR,
  HOME_ROWS,
  INBOUND_ROUTE,
  ISLAND_CLIFF_HEIGHT,
  isoWorld,
  ORIS_COLS,
  ORIS_OFFSET_X,
  ORIS_OFFSET_Y,
  ORIS_PIER_ANCHOR,
  ORIS_ROWS,
  OUTBOUND_ROUTE,
  worldToScreen,
  type CubicBezierCurve,
  type SceneViewport,
} from './sceneGeometry';
import { drawMerchantShip } from './ship';

export interface RenderInput {
  frame: FrameViewModel;
  nextFrame: FrameViewModel;
  alpha: number;
  meta: ReplayMeta;
  populationSeries: readonly { tick: number; pop: number | null }[];
}

// Pre-computed deterministic sky stars (zero per-frame allocations)
const SKY_STARS: readonly { readonly u: number; readonly v: number; readonly r: number; readonly a: number }[] = [
  { u: 0.06, v: 0.12, r: 1.1, a: 0.7 },
  { u: 0.14, v: 0.24, r: 0.9, a: 0.55 },
  { u: 0.21, v: 0.11, r: 1.2, a: 0.75 },
  { u: 0.29, v: 0.31, r: 0.85, a: 0.5 },
  { u: 0.35, v: 0.16, r: 1.0, a: 0.65 },
  { u: 0.43, v: 0.1, r: 0.9, a: 0.55 },
  { u: 0.58, v: 0.14, r: 1.15, a: 0.7 },
  { u: 0.64, v: 0.27, r: 0.85, a: 0.45 },
  { u: 0.72, v: 0.12, r: 1.0, a: 0.68 },
  { u: 0.81, v: 0.22, r: 1.2, a: 0.72 },
  { u: 0.88, v: 0.13, r: 0.95, a: 0.6 },
  { u: 0.94, v: 0.29, r: 0.85, a: 0.48 },
];

// Decorative Home Island perimeter pine tree slots (skipped if a building occupies the tile)
const HOME_DECOR_TREES: readonly { readonly tx: number; readonly ty: number }[] = [
  { tx: 0, ty: 4 },
  { tx: 0, ty: 5 },
  { tx: 1, ty: 5 },
  { tx: 5, ty: 0 },
  { tx: 4, ty: 5 },
  { tx: 2, ty: 4 },
];

// Warm twilight street lamps along the sandstone harbor road (y = 2)
const HOME_ROAD_LANTERNS: readonly { readonly tx: number; readonly ty: number }[] = [
  { tx: 1.5, ty: 2.35 },
  { tx: 3.6, ty: 2.35 },
  { tx: 5.5, ty: 2.35 },
];

// Pre-sampled route curves for crisp dashed drawing without per-frame array churn
function sampleCurvePoints(curve: CubicBezierCurve, segments: number) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    pts.push(evaluateCubicBezier(curve, i / segments));
  }
  return pts;
}

const OUTBOUND_SAMPLES = sampleCurvePoints(OUTBOUND_ROUTE, 28);
const INBOUND_SAMPLES = sampleCurvePoints(INBOUND_ROUTE, 28);

interface CachedGradients {
  width: number;
  height: number;
  horizonY: number;
  sky: CanvasGradient;
  ocean: CanvasGradient;
}

function detectReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export class MapRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 800;
  private height = 520;
  private cachedGradients: CachedGradients | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable');
    }
    this.ctx = ctx;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.floor(rect.width || 800));
    const cssH = Math.max(200, Math.floor(rect.height || 520));
    const dpr = Math.min(
      typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
        ? window.devicePixelRatio
        : 1,
      2
    );

    this.width = cssW;
    this.height = cssH;
    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cachedGradients = null;
  }

  renderEmpty(message: string): void {
    const ctx = this.ctx;
    const vp = computeSceneViewport(this.width, this.height);
    this.drawBackdrop(ctx, vp, 0, true);

    ctx.save();
    const boxW = Math.min(460, this.width - 32);
    const boxH = 84;
    const x = (this.width - boxW) / 2;
    const y = (this.height - boxH) / 2;

    ctx.fillStyle = 'rgba(29, 24, 59, 0.88)';
    drawRoundedPill(ctx, x, y, boxW, boxH, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.coral;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = PALETTE.cream;
    ctx.font = '600 14px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, this.width / 2, this.height / 2);
    ctx.restore();
  }

  render(input: RenderInput): void {
    const { frame, nextFrame, alpha, meta } = input;
    const ctx = this.ctx;
    const vp = computeSceneViewport(this.width, this.height);
    const reducedMotion = detectReducedMotion();

    const clampedAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 0;
    const tickSpan = Math.max(0, nextFrame.tick - frame.tick);
    const continuousTick = frame.tick + clampedAlpha * (tickSpan > 0 ? tickSpan : meta.every ?? 60);
    const animPhase = reducedMotion ? 0 : continuousTick * 0.08;

    // 1. Sunset sky, mountains, glowing sun, and reflective deep ocean
    this.drawBackdrop(ctx, vp, animPhase, reducedMotion);

    // 2. Maritime shipping lanes (outbound & inbound separation) + channel buoys
    const shipMotion = resolveShipMotionState(
      frame.ship,
      nextFrame.ship,
      clampedAlpha,
      meta.portDistanceTicks
    );
    this.drawMaritimeLanes(ctx, vp, shipMotion.headingToOris, shipMotion.isMoving);
    for (let i = 0; i < CHANNEL_BUOYS.length; i++) {
      const b = CHANNEL_BUOYS[i];
      drawChannelBuoy(ctx, b.pos, b.color, vp, animPhase, reducedMotion);
    }

    // 3. Oris Island + Lighthouse rocky headland + Citadel + Oris Pier
    drawLighthouseHeadland(ctx, vp, animPhase, reducedMotion);
    this.drawIslandPlatform(ctx, ORIS_OFFSET_X, ORIS_OFFSET_Y, ORIS_COLS, ORIS_ROWS, vp, 'oris', animPhase, reducedMotion);
    drawOrisCitadel(ctx, vp, animPhase, reducedMotion);
    drawHarborPier(ctx, 'oris', vp, animPhase, reducedMotion);

    // 4. Home Island + Coastal Props + Player Buildings + Home Beacon + Home Pier
    this.drawIslandPlatform(ctx, 0, 0, HOME_COLS, HOME_ROWS, vp, 'home', animPhase, reducedMotion);
    drawHomeBeacon(ctx, vp, animPhase, reducedMotion);

    const placed = resolveBuildingVisualPositions(frame.buildings, HOME_COLS, HOME_ROWS);
    const occupiedTiles = new Set<string>();
    for (let i = 0; i < placed.length; i++) {
      occupiedTiles.add(`${placed[i].drawTileX},${placed[i].drawTileY}`);
    }

    // Painter's depth order across Home Island buildings and perimeter coastal trees
    type DepthItem =
      | { kind: 'building'; depth: number; placed: PlacedBuilding }
      | { kind: 'tree'; depth: number; tx: number; ty: number };

    const depthItems: DepthItem[] = [];
    for (let i = 0; i < placed.length; i++) {
      const item = placed[i];
      depthItems.push({
        kind: 'building',
        depth: item.drawTileX + item.drawTileY,
        placed: item,
      });
    }
    for (let i = 0; i < HOME_DECOR_TREES.length; i++) {
      const t = HOME_DECOR_TREES[i];
      if (!occupiedTiles.has(`${t.tx},${t.ty}`)) {
        depthItems.push({ kind: 'tree', depth: t.tx + t.ty, tx: t.tx, ty: t.ty });
      }
    }
    depthItems.sort((a, b) => a.depth - b.depth);

    const labelAnchors: BuildingLabelAnchor[] = [];
    for (let i = 0; i < depthItems.length; i++) {
      const item = depthItems[i];
      if (item.kind === 'tree') {
        const pt = worldToScreen(isoWorld(item.tx, item.ty), vp);
        drawPineTree(ctx, pt.x, pt.y, vp.scale * 0.92);
      } else {
        labelAnchors.push(drawProductionBuilding(ctx, item.placed, vp, animPhase, reducedMotion));
      }
    }

    // Warm street lamps along the harbor promenade road
    for (let i = 0; i < HOME_ROAD_LANTERNS.length; i++) {
      const l = HOME_ROAD_LANTERNS[i];
      const pt = worldToScreen(isoWorld(l.tx, l.ty), vp);
      drawStreetLantern(ctx, pt.x, pt.y, vp.scale, animPhase, reducedMotion);
    }

    drawHarborPier(ctx, 'home', vp, animPhase, reducedMotion);

    // 5. Merchant Ship (exact verified hull pose along outbound/inbound sea lane)
    if (shipMotion.progress !== null && frame.ship) {
      const pose = evaluateShipPose(shipMotion.progress, shipMotion.headingToOris);
      drawMerchantShip(ctx, frame.ship, shipMotion, pose, vp, animPhase, reducedMotion);
    }

    // 6. Collision-free building tags & clean diegetic port banners (no HUD duplication)
    // Dense production rows share one label per building type. Anchor each
    // group above its tallest visible roof to keep the artwork unobstructed.
    if (labelAnchors.length > 6) {
      const groups = new Map<string, BuildingLabelAnchor[]>();
      for (const anchor of labelAnchors) {
        const name = anchor.text.split(' · ')[0];
        const group = groups.get(name) ?? [];
        group.push(anchor);
        groups.set(name, group);
      }
      const summary = Array.from(groups, ([name, group]) => ({
        ...group.reduce((a, b) => a.topY < b.topY ? a : b),
        text: name + ' ×' + group.length,
      }));
      drawBuildingLabelPills(ctx, summary, vp);
    } else {
      drawBuildingLabelPills(ctx, labelAnchors, vp);
    }
    this.drawPortBanner(ctx, HOME_PIER_ANCHOR, 'Cảng Nhà', 'home', vp);
    this.drawPortBanner(ctx, ORIS_PIER_ANCHOR, 'Cảng Oris', 'oris', vp);
  }

  private getOrCreateGradients(ctx: CanvasRenderingContext2D, vp: SceneViewport): CachedGradients {
    if (
      this.cachedGradients &&
      this.cachedGradients.width === vp.width &&
      this.cachedGradients.height === vp.height &&
      Math.abs(this.cachedGradients.horizonY - vp.horizonY) < 0.5
    ) {
      return this.cachedGradients;
    }

    const sky = ctx.createLinearGradient(0, 0, 0, vp.horizonY);
    sky.addColorStop(0, PALETTE.skyZenith);
    sky.addColorStop(0.38, PALETTE.skyUpper);
    sky.addColorStop(0.72, PALETTE.skyMid);
    sky.addColorStop(0.92, PALETTE.coral);
    sky.addColorStop(1, PALETTE.creamWarm);

    const ocean = ctx.createLinearGradient(0, vp.horizonY, 0, vp.height);
    ocean.addColorStop(0, '#3a345c');
    ocean.addColorStop(0.14, '#1b3759');
    ocean.addColorStop(0.42, PALETTE.ocean);
    ocean.addColorStop(1, PALETTE.oceanDeep);

    this.cachedGradients = {
      width: vp.width,
      height: vp.height,
      horizonY: vp.horizonY,
      sky,
      ocean,
    };
    return this.cachedGradients;
  }

  private drawBackdrop(
    ctx: CanvasRenderingContext2D,
    vp: SceneViewport,
    animPhase: number,
    reducedMotion: boolean
  ): void {
    const grads = this.getOrCreateGradients(ctx, vp);
    const { width: w, height: h, horizonY, scale: s } = vp;

    // Twilight sunset sky
    ctx.fillStyle = grads.sky;
    ctx.fillRect(0, 0, w, horizonY + 2);

    // Subtle twilight stars in upper indigo band
    for (let i = 0; i < SKY_STARS.length; i++) {
      const star = SKY_STARS[i];
      const twinkle = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(animPhase * 0.9 + i * 1.7);
      ctx.fillStyle = `rgba(255, 241, 207, ${star.a * twinkle})`;
      ctx.beginPath();
      ctx.arc(star.u * w, star.v * horizonY, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Setting sun centered over the open sea strait between Home & Oris
    const sunWorldX = 330;
    const sunX = vp.originX + sunWorldX * s;
    const sunR = Math.max(16, Math.min(44, 34 * s));
    const sunY = horizonY - sunR * 0.34;

    // Warm atmospheric sun halo
    const sunHalo = ctx.createRadialGradient(sunX, sunY, sunR * 0.3, sunX, sunY, sunR * 4.2);
    sunHalo.addColorStop(0, 'rgba(255, 241, 207, 0.75)');
    sunHalo.addColorStop(0.32, 'rgba(255, 137, 107, 0.38)');
    sunHalo.addColorStop(0.7, 'rgba(255, 137, 107, 0.08)');
    sunHalo.addColorStop(1, 'rgba(48, 41, 89, 0)');
    ctx.fillStyle = sunHalo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Sun disc clipped cleanly at horizon
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, horizonY);
    ctx.clip();
    const discGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, horizonY);
    discGrad.addColorStop(0, PALETTE.cream);
    discGrad.addColorStop(0.7, '#ffe0a8');
    discGrad.addColorStop(1, PALETTE.coral);
    ctx.fillStyle = discGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    // Soft sculpted sunset clouds
    this.drawDuskCloud(ctx, w * 0.24, horizonY * 0.38, Math.max(66, 108 * s), Math.max(11, 16 * s));
    this.drawDuskCloud(ctx, w * 0.72, horizonY * 0.3, Math.max(76, 126 * s), Math.max(12, 18 * s));
    this.drawDuskCloud(ctx, w * 0.85, horizonY * 0.56, Math.max(48, 78 * s), Math.max(8, 12 * s));

    // Distant twilight seabirds silhouetted near the glowing sun
    this.drawDistantBirds(ctx, sunX - sunR * 2.1, horizonY - sunR * 1.15, Math.max(0.75, s), animPhase, reducedMotion);

    // Distant layered indigo coastal mountain silhouettes framing the sun gap
    this.drawHorizonMountains(ctx, w, horizonY, sunX, sunR);
    ctx.restore();

    // Deep maritime ocean body
    ctx.fillStyle = grads.ocean;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    // Warm horizon reflection glow band
    const reflGrad = ctx.createRadialGradient(
      sunX,
      horizonY + 8,
      sunR * 0.2,
      sunX,
      horizonY + (h - horizonY) * 0.36,
      Math.max(w * 0.42, 220)
    );
    reflGrad.addColorStop(0, 'rgba(255, 198, 145, 0.34)');
    reflGrad.addColorStop(0.45, 'rgba(255, 137, 107, 0.14)');
    reflGrad.addColorStop(1, 'rgba(16, 41, 68, 0)');
    ctx.fillStyle = reflGrad;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    // Crisp horizon highlight line
    ctx.strokeStyle = 'rgba(255, 241, 207, 0.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 0.5);
    ctx.lineTo(w, horizonY + 0.5);
    ctx.stroke();

    // Shimmering sunset reflection bars dancing down the channel
    const waterH = Math.max(40, h - horizonY);
    const barCount = 15;
    for (let i = 0; i < barCount; i++) {
      const frac = (i + 0.6) / barCount;
      const y = horizonY + Math.pow(frac, 1.38) * waterH * 0.88;
      const sway = reducedMotion ? 0 : Math.sin(animPhase * 1.3 + i * 1.1) * (4 + frac * 7);
      const halfSpan = Math.max(8, (1.15 - frac * 0.65) * sunR * 1.25 * (0.75 + 0.25 * Math.cos(i * 2.1)));
      const alpha = (1 - frac * 0.72) * 0.48;

      ctx.strokeStyle = i % 3 === 0 ? `rgba(255, 241, 207, ${alpha})` : `rgba(255, 137, 107, ${alpha * 0.85})`;
      ctx.lineWidth = Math.max(1, (1.1 + frac * 1.3) * Math.min(1.1, s + 0.2));
      ctx.beginPath();
      ctx.moveTo(sunX - halfSpan + sway, y);
      ctx.lineTo(sunX + halfSpan + sway, y);
      ctx.stroke();
    }

    // Restrained cool teal ambient wave dashes in deep shadow zones
    ctx.strokeStyle = 'rgba(102, 229, 220, 0.13)';
    ctx.lineWidth = 1.1;
    const drift = reducedMotion ? 0 : (animPhase * 4.5) % 64;
    const rowStep = Math.max(26, Math.round(34 * Math.max(0.7, s)));
    for (let y = horizonY + 22; y < h - 10; y += rowStep) {
      const offset = ((y * 17) % 64) + drift;
      for (let x = -64 + (offset % 64); x < w + 64; x += 86) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 18, y);
        ctx.stroke();
      }
    }
  }

  private drawDuskCloud(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    w: number,
    h: number
  ): void {
    ctx.save();
    // Multi-lobed sculpted twilight cumulus silhouette with flat sunlit base
    const baseY = cy + h * 0.35;
    ctx.fillStyle = 'rgba(48, 41, 89, 0.56)';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.5, baseY);
    ctx.quadraticCurveTo(cx - w * 0.44, cy - h * 0.1, cx - w * 0.26, cy - h * 0.05);
    ctx.quadraticCurveTo(cx - w * 0.14, cy - h * 0.72, cx + w * 0.06, cy - h * 0.58);
    ctx.quadraticCurveTo(cx + w * 0.24, cy - h * 0.82, cx + w * 0.34, cy - h * 0.12);
    ctx.quadraticCurveTo(cx + w * 0.48, cy - h * 0.12, cx + w * 0.5, baseY);
    ctx.closePath();
    ctx.fill();

    // Warm coral-cream sunset underlight ribbon along cloud underside
    ctx.fillStyle = 'rgba(255, 137, 107, 0.38)';
    drawRoundedPill(ctx, cx - w * 0.46, baseY - h * 0.22, w * 0.92, h * 0.24, h * 0.12);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 241, 207, 0.26)';
    drawRoundedPill(ctx, cx - w * 0.32, baseY - h * 0.1, w * 0.64, h * 0.12, h * 0.06);
    ctx.fill();
    ctx.restore();
  }

  private drawDistantBirds(
    ctx: CanvasRenderingContext2D,
    bx: number,
    by: number,
    s: number,
    animPhase: number,
    reducedMotion: boolean
  ): void {
    const offsets = [
      { dx: 0, dy: 0, size: 4.5 },
      { dx: 13, dy: -6, size: 3.8 },
      { dx: 24, dy: 3, size: 3.4 },
      { dx: -11, dy: 7, size: 3.1 },
    ];
    ctx.save();
    ctx.strokeStyle = 'rgba(48, 41, 89, 0.78)';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.lineCap = 'round';
    for (let i = 0; i < offsets.length; i++) {
      const b = offsets[i];
      const flap = reducedMotion ? 0 : Math.sin(animPhase * 2.8 + i * 1.4) * 1.4 * s;
      const x = bx + b.dx * s;
      const y = by + b.dy * s;
      const w = b.size * s;
      ctx.beginPath();
      ctx.moveTo(x - w, y + flap);
      ctx.quadraticCurveTo(x - w * 0.45, y - w * 0.48, x, y);
      ctx.quadraticCurveTo(x + w * 0.45, y - w * 0.48, x + w, y + flap);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawHorizonMountains(
    ctx: CanvasRenderingContext2D,
    w: number,
    horizonY: number,
    sunX: number,
    sunR: number
  ): void {
    const gapL = Math.max(0, sunX - sunR * 1.45);
    const gapR = Math.min(w, sunX + sunR * 1.45);

    // Back far ridge (left)
    ctx.fillStyle = PALETTE.mountainFar;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(0, horizonY - 22);
    ctx.lineTo(gapL * 0.34, horizonY - 34);
    ctx.lineTo(gapL * 0.68, horizonY - 26);
    ctx.lineTo(gapL, horizonY);
    ctx.closePath();
    ctx.fill();

    // Back far ridge (right)
    ctx.beginPath();
    ctx.moveTo(gapR, horizonY);
    ctx.lineTo(gapR + (w - gapR) * 0.35, horizonY - 38);
    ctx.lineTo(gapR + (w - gapR) * 0.72, horizonY - 24);
    ctx.lineTo(w, horizonY - 30);
    ctx.lineTo(w, horizonY);
    ctx.closePath();
    ctx.fill();

    // Near ridge with subtle coral rim on sun-facing slopes
    ctx.fillStyle = PALETTE.mountainNear;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(gapL * 0.22, horizonY - 15);
    ctx.lineTo(gapL * 0.56, horizonY - 21);
    ctx.lineTo(gapL * 0.92, horizonY);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(gapR + (w - gapR) * 0.06, horizonY);
    ctx.lineTo(gapR + (w - gapR) * 0.44, horizonY - 24);
    ctx.lineTo(gapR + (w - gapR) * 0.85, horizonY - 14);
    ctx.lineTo(w, horizonY);
    ctx.closePath();
    ctx.fill();
  }

  private drawMaritimeLanes(
    ctx: CanvasRenderingContext2D,
    vp: SceneViewport,
    headingToOris: boolean,
    isMoving: boolean
  ): void {
    const s = vp.scale;
    const drawLane = (samples: readonly { x: number; y: number }[], active: boolean, strokeColor: string) => {
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.globalAlpha = active ? 0.62 : 0.24;
      ctx.lineWidth = Math.max(1.2, (active ? 2.1 : 1.3) * s);
      ctx.setLineDash([6 * s, 6 * s]);
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const p = worldToScreen(samples[i], vp);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Subtle directional chevron midpoint
      const midIdx = Math.floor(samples.length / 2);
      const pPrev = worldToScreen(samples[midIdx - 1], vp);
      const pMid = worldToScreen(samples[midIdx], vp);
      const ang = Math.atan2(pMid.y - pPrev.y, pMid.x - pPrev.x);
      const chev = 5 * s;
      ctx.beginPath();
      ctx.moveTo(pMid.x - Math.cos(ang - 0.55) * chev, pMid.y - Math.sin(ang - 0.55) * chev);
      ctx.lineTo(pMid.x, pMid.y);
      ctx.lineTo(pMid.x - Math.cos(ang + 0.55) * chev, pMid.y - Math.sin(ang + 0.55) * chev);
      ctx.stroke();
      ctx.restore();
    };

    drawLane(OUTBOUND_SAMPLES, headingToOris || !isMoving, PALETTE.cream);
    drawLane(INBOUND_SAMPLES, !headingToOris && isMoving, PALETTE.teal);
  }

  private drawIslandPlatform(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
    cols: number,
    rows: number,
    vp: SceneViewport,
    kind: 'home' | 'oris',
    animPhase: number,
    reducedMotion: boolean
  ): void {
    const s = vp.scale;
    const tileW = TILE_WIDTH * s;
    const tileH = TILE_HEIGHT * s;
    const cliffH = ISLAND_CLIFF_HEIGHT * s;

    const topC = worldToScreen(isoWorld(offsetX - 0.5, offsetY - 0.5), vp);
    const rightC = worldToScreen(isoWorld(offsetX + cols - 0.5, offsetY - 0.5), vp);
    const bottomC = worldToScreen(isoWorld(offsetX + cols - 0.5, offsetY + rows - 0.5), vp);
    const leftC = worldToScreen(isoWorld(offsetX - 0.5, offsetY + rows - 0.5), vp);

    ctx.save();

    // 1. Subtle underwater turquoise shelf & restrained shoreline foam
    const foamPulse = reducedMotion ? 0 : Math.sin(animPhase * 1.4 + (kind === 'home' ? 0 : 2.1)) * 1.6 * s;
    const pad = 7 * s + foamPulse;
    ctx.beginPath();
    ctx.moveTo(topC.x, topC.y - pad * 0.45);
    ctx.lineTo(rightC.x + pad, rightC.y + cliffH * 0.45);
    ctx.lineTo(rightC.x + pad * 0.9, rightC.y + cliffH + pad * 0.4);
    ctx.lineTo(bottomC.x, bottomC.y + cliffH + pad * 0.72);
    ctx.lineTo(leftC.x - pad * 0.9, leftC.y + cliffH + pad * 0.4);
    ctx.lineTo(leftC.x - pad, leftC.y + cliffH * 0.45);
    ctx.closePath();
    ctx.fillStyle = 'rgba(102, 229, 220, 0.14)';
    ctx.fill();

    // Restrained crisp foam line along submerged front cliffs
    ctx.strokeStyle = 'rgba(185, 243, 238, 0.46)';
    ctx.lineWidth = Math.max(1.2, 2.0 * s);
    ctx.beginPath();
    ctx.moveTo(leftC.x - 3 * s, leftC.y + cliffH + 2 * s);
    ctx.lineTo(bottomC.x, bottomC.y + cliffH + 3.5 * s);
    ctx.lineTo(rightC.x + 3 * s, rightC.y + cliffH + 2 * s);
    ctx.stroke();

    // 2. Stratified 2.5D island cliff faces (left shadowed SW, right warm sunset-lit SE)
    // Left-front cliff face
    ctx.beginPath();
    ctx.moveTo(leftC.x, leftC.y);
    ctx.lineTo(bottomC.x, bottomC.y);
    ctx.lineTo(bottomC.x, bottomC.y + cliffH);
    ctx.lineTo(leftC.x, leftC.y + cliffH);
    ctx.closePath();
    ctx.fillStyle = kind === 'oris' ? '#363259' : PALETTE.cliffShade;
    ctx.fill();

    // Right-front cliff face (warmer twilight reflection)
    ctx.beginPath();
    ctx.moveTo(rightC.x, rightC.y);
    ctx.lineTo(bottomC.x, bottomC.y);
    ctx.lineTo(bottomC.x, bottomC.y + cliffH);
    ctx.lineTo(rightC.x, rightC.y + cliffH);
    ctx.closePath();
    ctx.fillStyle = kind === 'oris' ? '#625b85' : PALETTE.cliffSun;
    ctx.fill();

    // Horizontal cliff rock/masonry strata line
    ctx.strokeStyle = 'rgba(16, 41, 68, 0.35)';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.beginPath();
    ctx.moveTo(leftC.x, leftC.y + cliffH * 0.55);
    ctx.lineTo(bottomC.x, bottomC.y + cliffH * 0.55);
    ctx.lineTo(rightC.x, rightC.y + cliffH * 0.55);
    ctx.stroke();

    // 3. Isometric 2:1 tiles on top surface
    const hw = tileW / 2;
    const hh = tileH / 2;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const pt = worldToScreen(isoWorld(offsetX + x, offsetY + y), vp);
        let fill: string;
        if (kind === 'oris') {
          const isQuay = y === rows - 1 || x === 0;
          fill = isQuay ? '#c4b7a3' : (x + y) % 2 === 0 ? '#dbd0bd' : '#cfc3b0';
        } else {
          const isHarborRoad = y === 2 || (x === cols - 1 && y >= 1 && y <= 4);
          if (isHarborRoad) {
            fill = (x + y) % 2 === 0 ? PALETTE.road : '#bfa582';
          } else {
            fill = (x + y) % 2 === 0 ? PALETTE.grass : PALETTE.grassAlt;
          }
        }

        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - hh);
        ctx.lineTo(pt.x + hw, pt.y);
        ctx.lineTo(pt.x, pt.y + hh);
        ctx.lineTo(pt.x - hw, pt.y);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = 'rgba(29, 24, 59, 0.14)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    }

    // 4. Warm sunset rim highlight along the north/top shoreline edges
    ctx.strokeStyle = PALETTE.cream;
    ctx.globalAlpha = 0.52;
    ctx.lineWidth = Math.max(1.2, 1.8 * s);
    ctx.beginPath();
    ctx.moveTo(leftC.x, leftC.y);
    ctx.lineTo(topC.x, topC.y);
    ctx.lineTo(rightC.x, rightC.y);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  private drawPortBanner(
    ctx: CanvasRenderingContext2D,
    anchor: { readonly x: number; readonly y: number },
    label: string,
    kind: 'home' | 'oris',
    vp: SceneViewport
  ): void {
    const pt = worldToScreen(anchor, vp);
    const s = vp.scale;
    const fontSize = vp.compact ? 10 : Math.max(10, Math.round(11.5 * s));

    ctx.save();
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
    const padX = vp.compact ? 7 : 10;
    const pillW = ctx.measureText(label).width + padX * 2;
    const pillH = fontSize + 8;

    // Position clearly away from the ship berth water corridor on both desktop and mobile
    const bx = kind === 'home' ? pt.x - (vp.compact ? 54 : 44) * s : pt.x + (vp.compact ? 68 : 56) * s;
    const by = kind === 'home' ? pt.y + (vp.compact ? 34 : 30) * s : pt.y + (vp.compact ? 34 : 28) * s;

    ctx.fillStyle = 'rgba(29, 24, 59, 0.86)';
    drawRoundedPill(ctx, bx - pillW / 2, by, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.strokeStyle = kind === 'home' ? PALETTE.coral : PALETTE.teal;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.fillStyle = PALETTE.cream;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx, by + pillH / 2 + 0.5);
    ctx.restore();
  }
}
