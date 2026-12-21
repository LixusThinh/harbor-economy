// client/src/render/buildings.ts
// Bespoke 2.5D isometric architectural rendering for Home production sites,
// Oris trading citadel, timber/stone piers, harbor beacon, and striped lighthouse.
// Uses consistent projected shadows (away from the upper-center sunset sun) and warm rim lighting.

import { TILE_HEIGHT, TILE_WIDTH, type PlacedBuilding } from './iso';
import { getBuildingStyle, PALETTE } from './palette';
import {
  HOME_BEACON_POS,
  HOME_PIER_TOP_QUAD,
  isoWorld,
  LIGHTHOUSE_BASE_POS,
  LIGHTHOUSE_ISLET_CENTER,
  LIGHTHOUSE_ISLET_POLYGON,
  ORIS_GUILDHALL_TILE,
  ORIS_MARKET_EAST_TILE,
  ORIS_PIER_TOP_QUAD,
  ORIS_WAREHOUSE_WEST_TILE,
  PIER_PILING_DROP,
  worldToScreen,
  type Polygon2D,
  type SceneViewport,
  type WorldPoint,
} from './sceneGeometry';

function tracePolygon(ctx: CanvasRenderingContext2D, poly: Polygon2D, vp: SceneViewport): void {
  if (poly.length === 0) return;
  const p0 = worldToScreen(poly[0], vp);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i < poly.length; i++) {
    const p = worldToScreen(poly[i], vp);
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
}

export function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Draws a consistent directional ground shadow projected forward-left/downward away from the sunset horizon sun.
 */
function drawProjectedShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  height: number
): void {
  ctx.save();
  ctx.fillStyle = PALETTE.shadowCast;
  const shiftX = -height * 0.24;
  const shiftY = height * 0.22;
  ctx.beginPath();
  ctx.ellipse(cx + shiftX, cy + shiftY, rx + height * 0.18, ry + height * 0.08, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Core 2.5D isometric box with consistent sunset rim highlight along sun-facing upper edges.
 */
function drawIsoPrism(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  bw: number,
  bh: number,
  height: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
  rimColor: string = PALETTE.cream
): void {
  const hw = bw / 2;
  const hh = bh / 2;

  // Left (shadowed SW) face
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh - height);
  ctx.lineTo(cx - hw, cy - height);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();

  // Right (warm twilight-lit SE) face
  ctx.beginPath();
  ctx.moveTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh - height);
  ctx.lineTo(cx + hw, cy - height);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();

  // Top face
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh - height);
  ctx.lineTo(cx + hw, cy - height);
  ctx.lineTo(cx, cy + hh - height);
  ctx.lineTo(cx - hw, cy - height);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();

  // Subtle architectural outline
  ctx.strokeStyle = 'rgba(29, 24, 59, 0.42)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Warm sunset rim highlight on north-facing upper ridge
  ctx.beginPath();
  ctx.moveTo(cx - hw * 0.96, cy - height);
  ctx.lineTo(cx, cy - hh - height);
  ctx.lineTo(cx + hw * 0.96, cy - height);
  ctx.strokeStyle = rimColor;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * Pitched isometric gable roof sitting atop a box of (bw, bh, baseHeight).
 */
function drawPitchedRoof(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  bw: number,
  bh: number,
  baseH: number,
  roofH: number,
  litSlopeColor: string,
  shadeSlopeColor: string
): void {
  const hw = bw * 0.56;
  const hh = bh * 0.56;
  const eaveY = cy - baseH;
  const ridgeBackX = cx - hw * 0.42;
  const ridgeBackY = eaveY - hh * 0.45 - roofH;
  const ridgeFrontX = cx + hw * 0.42;
  const ridgeFrontY = eaveY + hh * 0.45 - roofH;

  // Sun-facing NE slope
  ctx.beginPath();
  ctx.moveTo(ridgeBackX, ridgeBackY);
  ctx.lineTo(cx, eaveY - hh);
  ctx.lineTo(cx + hw, eaveY);
  ctx.lineTo(ridgeFrontX, ridgeFrontY);
  ctx.closePath();
  ctx.fillStyle = litSlopeColor;
  ctx.fill();

  // Shaded SW slope
  ctx.beginPath();
  ctx.moveTo(ridgeBackX, ridgeBackY);
  ctx.lineTo(cx - hw, eaveY);
  ctx.lineTo(cx, eaveY + hh);
  ctx.lineTo(ridgeFrontX, ridgeFrontY);
  ctx.closePath();
  ctx.fillStyle = shadeSlopeColor;
  ctx.fill();

  // Gable end front-right
  ctx.beginPath();
  ctx.moveTo(ridgeFrontX, ridgeFrontY);
  ctx.lineTo(cx + hw, eaveY);
  ctx.lineTo(cx, eaveY + hh);
  ctx.closePath();
  ctx.fillStyle = PALETTE.stoneSun;
  ctx.fill();

  // Sunset rim highlight along roof ridge
  ctx.beginPath();
  ctx.moveTo(ridgeBackX, ridgeBackY);
  ctx.lineTo(ridgeFrontX, ridgeFrontY);
  ctx.strokeStyle = PALETTE.cream;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawGlowingWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  active: boolean
): void {
  // Subtle indigo window recess frame
  ctx.fillStyle = PALETTE.indigoDeep;
  ctx.fillRect(x - w * 0.62, y - h * 0.6, w * 1.24, h * 1.2);
  ctx.fillStyle = active ? PALETTE.cream : 'rgba(48, 41, 89, 0.72)';
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
  if (active) {
    ctx.fillStyle = 'rgba(255, 137, 107, 0.24)';
    ctx.fillRect(x - w * 0.8, y - h * 0.75, w * 1.6, h * 1.5);
  }
}

function drawChimneySmoke(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  animPhase: number,
  reducedMotion: boolean
): void {
  const puffs = 3;
  for (let i = 0; i < puffs; i++) {
    const t = reducedMotion ? (i + 0.4) / puffs : ((animPhase * 0.18 + i / puffs) % 1);
    const px = x + Math.sin(t * 4.5 + i) * 3.5 * scale + t * 7 * scale;
    const py = y - t * 20 * scale;
    const r = (2.4 + t * 4.2) * scale;
    ctx.fillStyle = `rgba(255, 241, 207, ${(1 - t) * 0.38})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export interface BuildingLabelAnchor {
  readonly x: number;
  readonly topY: number;
  readonly text: string;
}

/**
 * Draws a bespoke 2.5D production building on Home Island and returns its label anchor
 * so labels can be placed in a dedicated collision-free pass.
 */
export function drawProductionBuilding(
  ctx: CanvasRenderingContext2D,
  placed: PlacedBuilding,
  vp: SceneViewport,
  animPhase: number,
  reducedMotion: boolean
): BuildingLabelAnchor {
  const { building, drawTileX, drawTileY } = placed;
  const style = getBuildingStyle(building.id);
  const pt = worldToScreen(isoWorld(drawTileX, drawTileY), vp);
  const s = vp.scale;
  const tileW = TILE_WIDTH * s;
  const tileH = TILE_HEIGHT * s;
  const isActive = building.workerCount === null || building.workerCount > 0;

  ctx.save();
  const cx = pt.x;
  const cy = pt.y;
  let topY = cy - style.height * s;

  switch (building.id) {
    case 'nong_tra_lua': {
      // Sculpted golden wheat rows + miniature timber granary barn
      const hw = tileW * 0.42;
      const hh = tileH * 0.42;
      ctx.beginPath();
      ctx.moveTo(cx, cy - hh);
      ctx.lineTo(cx + hw, cy);
      ctx.lineTo(cx, cy + hh);
      ctx.lineTo(cx - hw, cy);
      ctx.closePath();
      ctx.fillStyle = '#9c6e3b';
      ctx.fill();

      // Golden crop furrows
      const sway = reducedMotion ? 0 : Math.sin(animPhase * 1.4 + drawTileX) * 0.9 * s;
      for (let r = -2; r <= 2; r++) {
        const f = r * 0.16;
        const x1 = cx - hw * 0.68 + f * hw;
        const y1 = cy + f * hh;
        const x2 = cx + f * hw;
        const y2 = cy - hh * 0.68 + f * hh;
        ctx.strokeStyle = r % 2 === 0 ? PALETTE.wheat : '#e5b14c';
        ctx.lineWidth = Math.max(1.4, 2.8 * s);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2 + sway, y2 - 2.5 * s);
        ctx.stroke();
      }
      // Small barn in back corner
      drawProjectedShadow(ctx, cx - 5 * s, cy - 3 * s, 9 * s, 5 * s, 10 * s);
      drawIsoPrism(ctx, cx - 5 * s, cy - 3 * s, 18 * s, 9 * s, 10 * s, PALETTE.woodLight, PALETTE.woodDark, PALETTE.wood);
      drawPitchedRoof(ctx, cx - 5 * s, cy - 3 * s, 18 * s, 9 * s, 10 * s, 6 * s, PALETTE.coral, PALETTE.roofDark);
      topY = cy - 20 * s;
      break;
    }

    case 'coi_xay': {
      // Tall stone windmill with rotating timber sails
      drawProjectedShadow(ctx, cx, cy + 2 * s, 15 * s, 7 * s, 34 * s);
      const baseW = 24 * s;
      const topW = 14 * s;
      const towerH = 30 * s;

      // Tapered stone tower (left shaded, right sunset-lit)
      ctx.beginPath();
      ctx.moveTo(cx - baseW / 2, cy + 1 * s);
      ctx.lineTo(cx, cy + 6 * s);
      ctx.lineTo(cx, cy - towerH + 3 * s);
      ctx.lineTo(cx - topW / 2, cy - towerH);
      ctx.closePath();
      ctx.fillStyle = PALETTE.stoneShade;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx + baseW / 2, cy + 1 * s);
      ctx.lineTo(cx, cy + 6 * s);
      ctx.lineTo(cx, cy - towerH + 3 * s);
      ctx.lineTo(cx + topW / 2, cy - towerH);
      ctx.closePath();
      ctx.fillStyle = PALETTE.stoneSun;
      ctx.fill();

      // Conical coral-indigo cap
      ctx.beginPath();
      ctx.moveTo(cx - topW * 0.65, cy - towerH + 1 * s);
      ctx.lineTo(cx, cy - towerH - 11 * s);
      ctx.lineTo(cx + topW * 0.65, cy - towerH + 1 * s);
      ctx.closePath();
      ctx.fillStyle = PALETTE.coral;
      ctx.fill();
      ctx.strokeStyle = PALETTE.cream;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Lit window
      drawGlowingWindow(ctx, cx + 4.5 * s, cy - 11 * s, 3.2 * s, 4.5 * s, isActive);

      // Rotating 4-blade windmill sails
      const hubX = cx + 3.5 * s;
      const hubY = cy - towerH + 2 * s;
      const bladeAngle =
        isActive && !reducedMotion
          ? animPhase * 0.7 + drawTileX * 0.9
          : 0.45 + drawTileX * 0.3;
      const bladeLen = 17 * s;
      ctx.save();
      ctx.translate(hubX, hubY);
      ctx.rotate(bladeAngle);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.strokeStyle = PALETTE.woodDark;
        ctx.lineWidth = Math.max(1.1, 1.8 * s);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -bladeLen);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 241, 207, 0.92)';
        ctx.strokeStyle = PALETTE.coralDeep;
        ctx.lineWidth = 0.8;
        ctx.fillRect(1.2 * s, -bladeLen, 4.4 * s, bladeLen * 0.72);
        ctx.strokeRect(1.2 * s, -bladeLen, 4.4 * s, bladeLen * 0.72);
      }
      ctx.fillStyle = PALETTE.coral;
      ctx.beginPath();
      ctx.arc(0, 0, 2.4 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      topY = cy - towerH - 13 * s;
      break;
    }

    case 'lo_banh': {
      // Cozy terracotta bakery with glowing oven & rising chimney smoke
      drawProjectedShadow(ctx, cx, cy + 2 * s, 17 * s, 8 * s, 22 * s);
      const bw = tileW * 0.64;
      const bh = tileH * 0.64;
      const wallH = 15 * s;
      drawIsoPrism(ctx, cx, cy, bw, bh, wallH, PALETTE.creamWarm, '#8e7788', PALETTE.stoneSun);
      drawPitchedRoof(ctx, cx, cy, bw, bh, wallH, 11 * s, PALETTE.coral, PALETTE.roofDark);

      // Brick chimney on left-back roof
      const chimX = cx - 7 * s;
      const chimY = cy - wallH - 9 * s;
      ctx.fillStyle = PALETTE.roofDark;
      ctx.fillRect(chimX - 2.6 * s, chimY - 8 * s, 5.2 * s, 10 * s);
      ctx.fillStyle = PALETTE.cream;
      ctx.fillRect(chimX - 3.2 * s, chimY - 9 * s, 6.4 * s, 2 * s);

      // Warm glowing bakery oven doorway
      ctx.fillStyle = isActive ? PALETTE.cream : PALETTE.indigoDeep;
      ctx.beginPath();
      ctx.arc(cx + 6 * s, cy + 1 * s, 3.6 * s, Math.PI, 0);
      ctx.lineTo(cx + 9.6 * s, cy + 4.5 * s);
      ctx.lineTo(cx + 2.4 * s, cy + 4.5 * s);
      ctx.closePath();
      ctx.fill();
      if (isActive) {
        ctx.fillStyle = 'rgba(255, 137, 107, 0.45)';
        ctx.beginPath();
        ctx.arc(cx + 6 * s, cy + 2 * s, 6.5 * s, 0, Math.PI * 2);
        ctx.fill();
        drawChimneySmoke(ctx, chimX, chimY - 10 * s, s, animPhase + drawTileX, reducedMotion);
      }
      topY = cy - wallH - 18 * s;
      break;
    }

    case 'ben_ca': {
      // Teal-roofed fishery boathouse with drying rack & tiny skiff
      drawProjectedShadow(ctx, cx, cy + 2 * s, 17 * s, 8 * s, 16 * s);
      const bw = tileW * 0.6;
      const bh = tileH * 0.6;
      const wallH = 12 * s;
      drawIsoPrism(ctx, cx - 2 * s, cy, bw, bh, wallH, PALETTE.teal, '#3d5870', '#8faab8');
      drawPitchedRoof(ctx, cx - 2 * s, cy, bw, bh, wallH, 9 * s, PALETTE.teal, PALETTE.tealDeep);
      drawGlowingWindow(ctx, cx + 4 * s, cy - 3 * s, 3.4 * s, 3.6 * s, isActive);

      // Wooden drying rack + fish barrels on right
      ctx.strokeStyle = PALETTE.woodLight;
      ctx.lineWidth = Math.max(1, 1.3 * s);
      ctx.beginPath();
      ctx.moveTo(cx + 12 * s, cy + 4 * s);
      ctx.lineTo(cx + 12 * s, cy - 5 * s);
      ctx.lineTo(cx + 19 * s, cy - 2 * s);
      ctx.lineTo(cx + 19 * s, cy + 7 * s);
      ctx.stroke();

      // Barrels
      ctx.fillStyle = PALETTE.wood;
      ctx.beginPath();
      ctx.ellipse(cx + 14 * s, cy + 6 * s, 2.5 * s, 1.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      topY = cy - wallH - 11 * s;
      break;
    }

    case 'lam_truong': {
      // Forestry camp: layered pines + stacked logs + cabin
      drawProjectedShadow(ctx, cx, cy + 2 * s, 18 * s, 9 * s, 18 * s);
      drawIsoPrism(ctx, cx + 5 * s, cy + 2 * s, 20 * s, 10 * s, 10 * s, PALETTE.woodLight, PALETTE.woodDark, PALETTE.wood);
      drawPitchedRoof(ctx, cx + 5 * s, cy + 2 * s, 20 * s, 10 * s, 10 * s, 6 * s, PALETTE.coralDeep, PALETTE.indigo);
      drawPineTree(ctx, cx - 10 * s, cy - 2 * s, s * 1.05);
      drawPineTree(ctx, cx - 2 * s, cy - 8 * s, s * 0.9);
      topY = cy - 26 * s;
      break;
    }

    case 'xuong_cua': {
      // Timber sawmill with stacked lumber & saw wheel
      drawProjectedShadow(ctx, cx, cy + 2 * s, 17 * s, 8 * s, 18 * s);
      const bw = tileW * 0.62;
      const bh = tileH * 0.62;
      drawIsoPrism(ctx, cx, cy, bw, bh, 14 * s, PALETTE.woodLight, PALETTE.woodDark, PALETTE.wood);
      drawPitchedRoof(ctx, cx, cy, bw, bh, 14 * s, 8 * s, '#d99b66', PALETTE.woodDark);
      // Gleaming saw wheel
      ctx.fillStyle = PALETTE.teal;
      ctx.beginPath();
      ctx.arc(cx + 7 * s, cy - 2 * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.indigoDeep;
      ctx.beginPath();
      ctx.arc(cx + 7 * s, cy - 2 * s, 1.4 * s, 0, Math.PI * 2);
      ctx.fill();
      topY = cy - 24 * s;
      break;
    }

    default: {
      // Clean pitched architectural workshop using harmonized style tokens
      drawProjectedShadow(ctx, cx, cy + 2 * s, 16 * s, 8 * s, style.height * s);
      const bw = tileW * 0.62;
      const bh = tileH * 0.62;
      const wallH = Math.max(12, style.height * 0.68) * s;
      drawIsoPrism(ctx, cx, cy, bw, bh, wallH, style.top, style.left, style.right);
      drawPitchedRoof(ctx, cx, cy, bw, bh, wallH, 8 * s, style.top, style.left);
      drawGlowingWindow(ctx, cx + 5 * s, cy - wallH * 0.35, 3.2 * s, 4 * s, isActive);
      topY = cy - wallH - 10 * s;
      break;
    }
  }

  // Subtle production progress bar tucked cleanly at the front plinth (read-only)
  if (building.progress !== null && building.progress > 0 && s >= 0.45) {
    const clamped = Math.max(0, Math.min(1, building.progress));
    const barW = 24 * s;
    const barH = Math.max(2.5, 3.2 * s);
    const bx = cx - barW / 2;
    const by = cy + tileH * 0.36;
    ctx.fillStyle = 'rgba(16, 41, 68, 0.72)';
    drawRoundedPill(ctx, bx, by, barW, barH, barH / 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.teal;
    drawRoundedPill(ctx, bx, by, Math.max(barH, barW * clamped), barH, barH / 2);
    ctx.fill();
  }

  ctx.restore();

  const workerTag = building.workerCount !== null && s >= 0.72 ? ` · ${building.workerCount}` : '';
  return {
    x: cx,
    topY,
    text: `${style.shortLabel}${workerTag}`,
  };
}

/**
 * Draws all building label pills in a dedicated collision-free pass with subtle vertical staggering
 * and thin leader ticks whenever neighboring buildings sit on adjacent isometric tiles.
 */
export function drawBuildingLabelPills(
  ctx: CanvasRenderingContext2D,
  anchors: readonly BuildingLabelAnchor[],
  vp: SceneViewport
): void {
  const s = vp.scale;
  if (s < 0.56 || anchors.length === 0) return;

  const fontSize = Math.max(9, Math.round(9.8 * s));
  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  interface PlacedPill {
    anchorX: number;
    anchorY: number;
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
  }

  const placed: PlacedPill[] = [];
  const sorted = [...anchors].sort((a, b) => a.x - b.x || a.topY - b.topY);
  const ph = fontSize + 5.5;
  const padGapX = 4;
  const padGapY = 3;

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    const w = ctx.measureText(a.text).width + 10;
    const px = a.x - w / 2;
    let py = a.topY - ph - 4 * s;

    // Resolve overlaps deterministically by nudging upward until clear of all placed pills
    let tries = 0;
    while (tries < 6) {
      let collided = false;
      for (let j = 0; j < placed.length; j++) {
        const other = placed[j];
        const overlapX = px < other.x + other.w + padGapX && px + w + padGapX > other.x;
        const overlapY = py < other.y + other.h + padGapY && py + ph + padGapY > other.y;
        if (overlapX && overlapY) {
          py = other.y - ph - padGapY;
          collided = true;
          break;
        }
      }
      if (!collided) break;
      tries += 1;
    }

    placed.push({
      anchorX: a.x,
      anchorY: a.topY,
      x: px,
      y: py,
      w,
      h: ph,
      text: a.text,
    });
  }

  // Draw subtle leader stems first, then crisp pills on top
  for (let i = 0; i < placed.length; i++) {
    const p = placed[i];
    const stemBottom = p.anchorY - 1 * s;
    const stemTop = p.y + p.h;
    if (stemBottom - stemTop > 3 * s) {
      ctx.strokeStyle = 'rgba(255, 241, 207, 0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.anchorX, stemTop);
      ctx.lineTo(p.anchorX, stemBottom);
      ctx.stroke();
    }
  }

  for (let i = 0; i < placed.length; i++) {
    const p = placed[i];
    ctx.fillStyle = 'rgba(24, 21, 50, 0.86)';
    drawRoundedPill(ctx, p.x, p.y, p.w, p.h, p.h / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 241, 207, 0.36)';
    ctx.lineWidth = 0.95;
    ctx.stroke();

    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(p.text, p.x + p.w / 2, p.y + p.h / 2 + 0.5);
  }

  ctx.restore();
}

/**
 * Draws a warm twilight harbor street lantern along the Home Island promenade road.
 */
export function drawStreetLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  animPhase: number,
  reducedMotion: boolean
): void {
  const pulse = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(animPhase * 2.0 + x * 0.05);
  ctx.save();
  // Ground light pool
  const pool = ctx.createRadialGradient(x, y + 1 * scale, 1 * scale, x, y + 1 * scale, 13 * scale * pulse);
  pool.addColorStop(0, 'rgba(255, 241, 207, 0.28)');
  pool.addColorStop(1, 'rgba(255, 241, 207, 0)');
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.ellipse(x, y + 1 * scale, 13 * scale * pulse, 6.5 * scale * pulse, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iron post
  ctx.strokeStyle = PALETTE.indigoDeep;
  ctx.lineWidth = Math.max(1, 1.4 * scale);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 10 * scale);
  ctx.stroke();

  // Warm bulb
  const ly = y - 10.5 * scale;
  ctx.fillStyle = PALETTE.cream;
  ctx.beginPath();
  ctx.arc(x, ly, 1.8 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawPineTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number
): void {
  ctx.save();
  // Soft shadow
  ctx.fillStyle = PALETTE.shadowCast;
  ctx.beginPath();
  ctx.ellipse(x - 2 * scale, y + 1.5 * scale, 5.5 * scale, 2.6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = PALETTE.woodDark;
  ctx.fillRect(x - 1.3 * scale, y - 4 * scale, 2.6 * scale, 5 * scale);

  // Two layered pine tiers with warm sunset right rim
  const tiers = [
    { baseY: y - 3 * scale, h: 10 * scale, w: 6.5 * scale },
    { baseY: y - 8.5 * scale, h: 9.5 * scale, w: 5 * scale },
  ];
  for (const t of tiers) {
    ctx.beginPath();
    ctx.moveTo(x, t.baseY - t.h);
    ctx.lineTo(x + t.w, t.baseY);
    ctx.lineTo(x - t.w, t.baseY);
    ctx.closePath();
    ctx.fillStyle = '#2d574c';
    ctx.fill();

    // Sunlit right side
    ctx.beginPath();
    ctx.moveTo(x, t.baseY - t.h);
    ctx.lineTo(x + t.w, t.baseY);
    ctx.lineTo(x, t.baseY);
    ctx.closePath();
    ctx.fillStyle = '#4f8564';
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws either the Home or Oris timber/stone harbor pier matching the exact collision polygon.
 */
export function drawHarborPier(
  ctx: CanvasRenderingContext2D,
  kind: 'home' | 'oris',
  vp: SceneViewport,
  animPhase: number,
  reducedMotion: boolean
): void {
  const quad = kind === 'home' ? HOME_PIER_TOP_QUAD : ORIS_PIER_TOP_QUAD;
  const s = vp.scale;
  const drop = PIER_PILING_DROP * s;
  const pts = quad.map((p) => worldToScreen(p, vp));

  ctx.save();

  // Water shadow beneath pier
  ctx.fillStyle = 'rgba(9, 26, 46, 0.5)';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y + drop + 2 * s);
  ctx.lineTo(pts[1].x, pts[1].y + drop + 2 * s);
  ctx.lineTo(pts[2].x, pts[2].y + drop + 3 * s);
  ctx.lineTo(pts[3].x, pts[3].y + drop + 3 * s);
  ctx.closePath();
  ctx.fill();

  // Wooden pilings along front edges
  ctx.strokeStyle = PALETTE.woodDark;
  ctx.lineWidth = Math.max(1.6, 2.8 * s);
  const pilings = [
    pts[1],
    pts[2],
    pts[3],
    { x: (pts[1].x + pts[2].x) / 2, y: (pts[1].y + pts[2].y) / 2 },
    { x: (pts[2].x + pts[3].x) / 2, y: (pts[2].y + pts[3].y) / 2 },
  ];
  for (const p of pilings) {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y + drop);
    ctx.stroke();
  }

  // Pier side thickness skirt
  const deckH = 4.2 * s;
  ctx.beginPath();
  ctx.moveTo(pts[3].x, pts[3].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[2].x, pts[2].y + deckH);
  ctx.lineTo(pts[3].x, pts[3].y + deckH);
  ctx.closePath();
  ctx.fillStyle = PALETTE.woodDark;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[2].x, pts[2].y + deckH);
  ctx.lineTo(pts[1].x, pts[1].y + deckH);
  ctx.closePath();
  ctx.fillStyle = PALETTE.wood;
  ctx.fill();

  // Top timber deck
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.closePath();
  ctx.fillStyle = kind === 'home' ? '#b87f5a' : '#c7a480';
  ctx.fill();
  ctx.strokeStyle = PALETTE.woodDark;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Timber plank lines across deck
  ctx.strokeStyle = 'rgba(79, 51, 48, 0.45)';
  ctx.lineWidth = 0.9;
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    if (kind === 'home') {
      const ax = pts[0].x + (pts[1].x - pts[0].x) * t;
      const ay = pts[0].y + (pts[1].y - pts[0].y) * t;
      const bx = pts[3].x + (pts[2].x - pts[3].x) * t;
      const by = pts[3].y + (pts[2].y - pts[3].y) * t;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    } else {
      const ax = pts[0].x + (pts[3].x - pts[0].x) * t;
      const ay = pts[0].y + (pts[3].y - pts[0].y) * t;
      const bx = pts[1].x + (pts[2].x - pts[1].x) * t;
      const by = pts[1].y + (pts[2].y - pts[1].y) * t;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }

  // Warm rim along upper berth edge
  ctx.strokeStyle = PALETTE.cream;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Pier-head harbor lantern with gentle glow
  const lampBase = kind === 'home' ? pts[1] : pts[3];
  const pulse = reducedMotion ? 1 : 0.88 + 0.12 * Math.sin(animPhase * 2.1 + (kind === 'home' ? 0 : 1.7));
  ctx.strokeStyle = PALETTE.indigoDeep;
  ctx.lineWidth = Math.max(1.2, 1.8 * s);
  ctx.beginPath();
  ctx.moveTo(lampBase.x, lampBase.y);
  ctx.lineTo(lampBase.x, lampBase.y - 12 * s);
  ctx.stroke();

  const lanternY = lampBase.y - 13 * s;
  const glowR = 11 * s * pulse;
  const glow = ctx.createRadialGradient(lampBase.x, lanternY, 1 * s, lampBase.x, lanternY, glowR);
  glow.addColorStop(0, kind === 'home' ? 'rgba(255, 241, 207, 0.95)' : 'rgba(102, 229, 220, 0.92)');
  glow.addColorStop(0.5, kind === 'home' ? 'rgba(255, 137, 107, 0.35)' : 'rgba(102, 229, 220, 0.25)');
  glow.addColorStop(1, 'rgba(255, 241, 207, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lampBase.x, lanternY, glowR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.cream;
  ctx.beginPath();
  ctx.arc(lampBase.x, lanternY, 2.2 * s, 0, Math.PI * 2);
  ctx.fill();

  // Dockside wooden cargo crates + timber jib crane on Home pier
  if (kind === 'home') {
    const crateX = (pts[0].x + pts[3].x) * 0.5 + 4 * s;
    const crateY = (pts[0].y + pts[3].y) * 0.5 - 1 * s;
    drawIsoPrism(ctx, crateX, crateY, 9 * s, 4.5 * s, 5 * s, PALETTE.creamWarm, PALETTE.woodDark, PALETTE.woodLight);

    // Compact wooden harbor crane near quay root
    const craneX = pts[0].x + 3 * s;
    const craneY = pts[0].y + 2 * s;
    ctx.strokeStyle = PALETTE.woodDark;
    ctx.lineWidth = Math.max(1.3, 2 * s);
    ctx.beginPath();
    ctx.moveTo(craneX, craneY);
    ctx.lineTo(craneX, craneY - 14 * s);
    ctx.lineTo(craneX + 10 * s, craneY - 18 * s);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 241, 207, 0.6)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(craneX + 10 * s, craneY - 18 * s);
    ctx.lineTo(craneX + 10 * s, craneY - 10 * s);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws the Home Harbor NE cape channel beacon.
 */
export function drawHomeBeacon(
  ctx: CanvasRenderingContext2D,
  vp: SceneViewport,
  animPhase: number,
  reducedMotion: boolean
): void {
  const pt = worldToScreen(HOME_BEACON_POS, vp);
  const s = vp.scale;
  const pulse = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(animPhase * 2.5);

  ctx.save();
  drawProjectedShadow(ctx, pt.x, pt.y + 1 * s, 7 * s, 3.5 * s, 16 * s);
  drawIsoPrism(ctx, pt.x, pt.y, 11 * s, 5.5 * s, 14 * s, PALETTE.stoneTop, PALETTE.stoneShade, PALETTE.stoneSun);

  const ly = pt.y - 17 * s;
  const glow = ctx.createRadialGradient(pt.x, ly, 1 * s, pt.x, ly, 12 * s * pulse);
  glow.addColorStop(0, 'rgba(102, 229, 220, 0.95)');
  glow.addColorStop(0.55, 'rgba(102, 229, 220, 0.28)');
  glow.addColorStop(1, 'rgba(102, 229, 220, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(pt.x, ly, 12 * s * pulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.teal;
  ctx.beginPath();
  ctx.arc(pt.x, ly, 2.3 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws Oris Trading Citadel (Governor's Guildhall, west warehouse, east market).
 */
export function drawOrisCitadel(
  ctx: CanvasRenderingContext2D,
  vp: SceneViewport,
  animPhase: number,
  reducedMotion: boolean
): void {
  const s = vp.scale;

  // 1. Governor's Guildhall (center-north of Oris)
  const hallPt = worldToScreen(isoWorld(ORIS_GUILDHALL_TILE.x, ORIS_GUILDHALL_TILE.y), vp);
  ctx.save();
  drawProjectedShadow(ctx, hallPt.x, hallPt.y + 3 * s, 28 * s, 13 * s, 38 * s);
  // Stepped stone plinth
  drawIsoPrism(ctx, hallPt.x, hallPt.y, 54 * s, 27 * s, 6 * s, PALETTE.stoneTop, PALETTE.stoneShade, PALETTE.stoneSun);
  // Main citadel walls
  drawIsoPrism(
    ctx,
    hallPt.x,
    hallPt.y - 6 * s,
    44 * s,
    22 * s,
    24 * s,
    PALETTE.orisRoof,
    '#675e8c',
    PALETTE.orisWall
  );

  // Illuminated arched portico windows on right-facing facade
  for (let i = -1; i <= 1; i++) {
    drawGlowingWindow(ctx, hallPt.x + (8 + i * 6.5) * s, hallPt.y - (13 - i * 3.1) * s, 3.2 * s, 5.5 * s, true);
  }
  // Indigo & coral central dome
  const domeY = hallPt.y - 31 * s;
  ctx.fillStyle = PALETTE.indigo;
  ctx.beginPath();
  ctx.arc(hallPt.x, domeY, 12 * s, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  // Sunset rim arc on dome
  ctx.strokeStyle = PALETTE.coral;
  ctx.lineWidth = Math.max(1.2, 1.8 * s);
  ctx.beginPath();
  ctx.arc(hallPt.x, domeY, 12 * s, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();

  // Golden finial & fluttering pennant
  const mastTopY = domeY - 22 * s;
  ctx.strokeStyle = PALETTE.cream;
  ctx.lineWidth = Math.max(1.2, 1.6 * s);
  ctx.beginPath();
  ctx.moveTo(hallPt.x, domeY - 11 * s);
  ctx.lineTo(hallPt.x, mastTopY);
  ctx.stroke();

  const wave = reducedMotion ? 0 : Math.sin(animPhase * 2.4) * 2.2 * s;
  ctx.fillStyle = PALETTE.coral;
  ctx.beginPath();
  ctx.moveTo(hallPt.x, mastTopY);
  ctx.quadraticCurveTo(hallPt.x + 8 * s, mastTopY + 2 * s + wave, hallPt.x + 15 * s, mastTopY + 4 * s - wave * 0.5);
  ctx.lineTo(hallPt.x, mastTopY + 8 * s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 2. West Merchant Warehouse
  const whPt = worldToScreen(isoWorld(ORIS_WAREHOUSE_WEST_TILE.x, ORIS_WAREHOUSE_WEST_TILE.y), vp);
  ctx.save();
  drawProjectedShadow(ctx, whPt.x, whPt.y + 2 * s, 18 * s, 9 * s, 18 * s);
  drawIsoPrism(ctx, whPt.x, whPt.y, 32 * s, 16 * s, 14 * s, PALETTE.stoneTop, '#5e5680', PALETTE.stoneSun);
  drawPitchedRoof(ctx, whPt.x, whPt.y, 32 * s, 16 * s, 14 * s, 8 * s, PALETTE.coral, PALETTE.indigo);
  drawGlowingWindow(ctx, whPt.x + 6 * s, whPt.y - 5 * s, 3.2 * s, 4 * s, true);
  ctx.restore();

  // 3. East Market Plaza Pavilion (striped coral/cream awning)
  const mkPt = worldToScreen(isoWorld(ORIS_MARKET_EAST_TILE.x, ORIS_MARKET_EAST_TILE.y), vp);
  ctx.save();
  drawProjectedShadow(ctx, mkPt.x, mkPt.y + 2 * s, 16 * s, 8 * s, 14 * s);
  drawIsoPrism(ctx, mkPt.x, mkPt.y, 28 * s, 14 * s, 11 * s, PALETTE.creamWarm, '#6b638a', PALETTE.orisWall);
  drawPitchedRoof(ctx, mkPt.x, mkPt.y, 28 * s, 14 * s, 11 * s, 7 * s, PALETTE.teal, PALETTE.indigoMid);
  // Coral awning trim
  ctx.fillStyle = PALETTE.coral;
  ctx.fillRect(mkPt.x + 2 * s, mkPt.y - 9 * s, 10 * s, 3 * s);
  ctx.restore();
}

/**
 * Draws the iconic striped Lighthouse on Oris's north-east rocky headland,
 * with warm keeper's cottage and sweeping translucent sunset light beam.
 */
export function drawLighthouseHeadland(
  ctx: CanvasRenderingContext2D,
  vp: SceneViewport,
  animPhase: number,
  reducedMotion: boolean
): void {
  const s = vp.scale;
  const isletCenter = worldToScreen(LIGHTHOUSE_ISLET_CENTER, vp);
  const base = worldToScreen(LIGHTHOUSE_BASE_POS, vp);

  ctx.save();

  // Subtle turquoise shallow shelf & restrained shoreline foam around islet
  ctx.fillStyle = 'rgba(102, 229, 220, 0.14)';
  ctx.beginPath();
  ctx.ellipse(isletCenter.x, isletCenter.y + 6 * s, 50 * s, 26 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  const foamExpand = reducedMotion ? 1 : 1 + 0.025 * Math.sin(animPhase * 1.6 + 1.1);
  ctx.strokeStyle = 'rgba(185, 243, 238, 0.42)';
  ctx.lineWidth = Math.max(1.2, 1.8 * s);
  ctx.beginPath();
  ctx.ellipse(isletCenter.x, isletCenter.y + 6 * s, 45 * s * foamExpand, 22 * s * foamExpand, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Rocky headland polygon
  tracePolygon(ctx, LIGHTHOUSE_ISLET_POLYGON, vp);
  ctx.fillStyle = PALETTE.cliffShade;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 137, 107, 0.35)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Upper sunlit rock crown
  ctx.fillStyle = '#534570';
  ctx.beginPath();
  ctx.ellipse(isletCenter.x, isletCenter.y - 3 * s, 35 * s, 16 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Keeper's cottage next to lighthouse base
  const cotX = base.x + 21 * s;
  const cotY = base.y + 6 * s;
  drawProjectedShadow(ctx, cotX, cotY + 1 * s, 10 * s, 5 * s, 12 * s);
  drawIsoPrism(ctx, cotX, cotY, 17 * s, 9 * s, 9 * s, PALETTE.cream, '#6e648c', PALETTE.orisWall);
  drawPitchedRoof(ctx, cotX, cotY, 17 * s, 9 * s, 9 * s, 6 * s, PALETTE.coral, PALETTE.roofDark);
  drawGlowingWindow(ctx, cotX + 3 * s, cotY - 3 * s, 2.8 * s, 3.2 * s, true);

  // Lighthouse shadow
  drawProjectedShadow(ctx, base.x, base.y + 2 * s, 12 * s, 6 * s, 48 * s);

  // Tapered striped lighthouse tower (5 bands alternating cream & coral)
  const towerH = 54 * s;
  const baseR = 11.5 * s;
  const topR = 6.5 * s;
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands;
    const t1 = (i + 1) / bands;
    const y0 = base.y - t0 * towerH;
    const y1 = base.y - t1 * towerH;
    const r0 = baseR + (topR - baseR) * t0;
    const r1 = baseR + (topR - baseR) * t1;
    const isCoral = i % 2 === 1;

    // Left (twilight shadow) half
    ctx.beginPath();
    ctx.moveTo(base.x - r0, y0);
    ctx.lineTo(base.x, y0 + 2 * s);
    ctx.lineTo(base.x, y1 + 1.5 * s);
    ctx.lineTo(base.x - r1, y1);
    ctx.closePath();
    ctx.fillStyle = isCoral ? PALETTE.coralDeep : '#c8bcba';
    ctx.fill();

    // Right (warm sunlit) half
    ctx.beginPath();
    ctx.moveTo(base.x + r0, y0);
    ctx.lineTo(base.x, y0 + 2 * s);
    ctx.lineTo(base.x, y1 + 1.5 * s);
    ctx.lineTo(base.x + r1, y1);
    ctx.closePath();
    ctx.fillStyle = isCoral ? PALETTE.coral : PALETTE.cream;
    ctx.fill();
  }

  // Dark iron gallery deck
  const deckY = base.y - towerH;
  ctx.fillStyle = PALETTE.indigoDeep;
  ctx.fillRect(base.x - topR * 1.35, deckY - 2.2 * s, topR * 2.7, 3 * s);

  // Volumetric sweeping light beam across the twilight sky (drawn before lantern core)
  const lanternY = deckY - 6.5 * s;
  const sweepAngle = reducedMotion ? Math.PI + 0.08 : Math.PI + Math.sin(animPhase * 0.45) * 0.22;
  const beamLen = 155 * s;
  const spread = 0.16;
  const bx1 = base.x + Math.cos(sweepAngle - spread) * beamLen;
  const by1 = lanternY + Math.sin(sweepAngle - spread) * beamLen * 0.65;
  const bx2 = base.x + Math.cos(sweepAngle + spread) * beamLen;
  const by2 = lanternY + Math.sin(sweepAngle + spread) * beamLen * 0.65;

  const beamGrad = ctx.createLinearGradient(base.x, lanternY, (bx1 + bx2) / 2, (by1 + by2) / 2);
  beamGrad.addColorStop(0, 'rgba(255, 241, 207, 0.36)');
  beamGrad.addColorStop(0.55, 'rgba(255, 241, 207, 0.11)');
  beamGrad.addColorStop(1, 'rgba(255, 241, 207, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(base.x, lanternY);
  ctx.lineTo(bx1, by1);
  ctx.lineTo(bx2, by2);
  ctx.closePath();
  ctx.fill();

  // Glowing lantern room
  const halo = ctx.createRadialGradient(base.x, lanternY, 1.5 * s, base.x, lanternY, 22 * s);
  halo.addColorStop(0, 'rgba(255, 241, 207, 0.96)');
  halo.addColorStop(0.35, 'rgba(255, 137, 107, 0.42)');
  halo.addColorStop(1, 'rgba(255, 137, 107, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(base.x, lanternY, 22 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.cream;
  ctx.fillRect(base.x - topR * 0.72, deckY - 10 * s, topR * 1.44, 7.8 * s);

  // Coral cupola dome
  ctx.fillStyle = PALETTE.coral;
  ctx.beginPath();
  ctx.arc(base.x, deckY - 10 * s, topR * 0.82, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PALETTE.cream;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(base.x, deckY - 15 * s);
  ctx.lineTo(base.x, deckY - 19 * s);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a floating navigational channel buoy in the sea strait.
 */
export function drawChannelBuoy(
  ctx: CanvasRenderingContext2D,
  pos: WorldPoint,
  color: 'teal' | 'coral',
  vp: SceneViewport,
  animPhase: number,
  reducedMotion: boolean
): void {
  const pt = worldToScreen(pos, vp);
  const s = vp.scale;
  const bob = reducedMotion ? 0 : Math.sin(animPhase * 1.8 + pos.x * 0.05) * 1.1 * s;
  const bx = pt.x;
  const by = pt.y + bob;

  ctx.save();
  // Water ring
  ctx.strokeStyle = 'rgba(185, 243, 238, 0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(bx, by + 2 * s, 6 * s, 2.5 * s, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Buoy body
  ctx.fillStyle = color === 'teal' ? PALETTE.tealDeep : PALETTE.coralDeep;
  ctx.beginPath();
  ctx.moveTo(bx - 3.2 * s, by + 1.5 * s);
  ctx.lineTo(bx + 3.2 * s, by + 1.5 * s);
  ctx.lineTo(bx + 1.8 * s, by - 5.5 * s);
  ctx.lineTo(bx - 1.8 * s, by - 5.5 * s);
  ctx.closePath();
  ctx.fill();

  // Beacon light
  const pulse = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(animPhase * 3.0 + pos.x);
  const glowColor = color === 'teal' ? 'rgba(102, 229, 220, 0.85)' : 'rgba(255, 137, 107, 0.88)';
  const ly = by - 7.5 * s;
  const glow = ctx.createRadialGradient(bx, ly, 0.5 * s, bx, ly, 8 * s * pulse);
  glow.addColorStop(0, PALETTE.cream);
  glow.addColorStop(0.4, glowColor);
  glow.addColorStop(1, 'rgba(16, 41, 68, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(bx, ly, 8 * s * pulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.cream;
  ctx.beginPath();
  ctx.arc(bx, ly, 1.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
