// client/src/render/mapRenderer.ts
// Pure Canvas 2D isometric renderer for Harbor Economy (read-only replay view).

import {
  formatGoldFromMg,
  formatInt,
  type FrameViewModel,
  type ReplayMeta,
} from '../adapter';
import {
  interpolateShipProgress,
  resolveBuildingVisualPositions,
  TILE_HEIGHT,
  TILE_WIDTH,
  tileToScreen,
  type PlacedBuilding,
} from './iso';
import { getBuildingStyle, PALETTE } from './palette';

export interface RenderInput {
  frame: FrameViewModel;
  nextFrame: FrameViewModel;
  alpha: number;
  meta: ReplayMeta;
  populationSeries: readonly { tick: number; pop: number | null }[];
}

const HOME_COLS = 7;
const HOME_ROWS = 6;
const ORIS_OFFSET_X = 11;
const ORIS_OFFSET_Y = 0;
const ORIS_COLS = 3;
const ORIS_ROWS = 3;

export class MapRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 800;
  private height = 520;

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
    const cssW = Math.max(320, Math.floor(rect.width || 800));
    const cssH = Math.max(260, Math.floor(rect.height || 520));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = cssW;
    this.height = cssH;
    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  renderEmpty(message: string): void {
    const ctx = this.ctx;
    this.drawSeaBackground(ctx, this.width, this.height, 0);
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    const boxW = Math.min(460, this.width - 40);
    const boxH = 88;
    const x = (this.width - boxW) / 2;
    const y = (this.height - boxH) / 2;
    this.roundRect(ctx, x, y, boxW, boxH, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.woodLight;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 15px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, this.width / 2, this.height / 2);
    ctx.restore();
  }

  render(input: RenderInput): void {
    const { frame, nextFrame, alpha, meta, populationSeries } = input;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    this.drawSeaBackground(ctx, w, h, frame.tick + alpha * (meta.every ?? 60));

    // Auto-scale isometric world so Home Island + Sea Lane + Oris Harbor fit cleanly.
    const worldSpanX = 18 * (TILE_WIDTH / 2) + 180;
    const worldSpanY = 17 * (TILE_HEIGHT / 2) + 170;
    const scale = Math.min(1.15, Math.max(0.55, Math.min(w / worldSpanX, h / worldSpanY)));

    const tileW = TILE_WIDTH * scale;
    const tileH = TILE_HEIGHT * scale;

    // Anchor tile (0,0) in upper-left-middle so Home Island sits on left-center
    // and Oris Island sits on right-center.
    const centerIso = tileToScreen(6.2, 2.2, 0, 0, tileW, tileH);
    const originX = w * 0.5 - centerIso.x;
    const originY = h * 0.48 - centerIso.y;

    // 1. Draw Home Island terrain (64x32 scaled isometric 2:1)
    this.drawIslandTerrain(ctx, 0, 0, HOME_COLS, HOME_ROWS, originX, originY, tileW, tileH, 'home');

    // 2. Draw Home Harbor pier on east edge of Home Island
    const homeDock = tileToScreen(HOME_COLS - 0.1, 2, originX, originY, tileW, tileH);
    this.drawPier(ctx, homeDock.x, homeDock.y, scale, 'Cảng Nhà');

    // 3. Draw Oris Island & Oris Harbor pier
    this.drawIslandTerrain(
      ctx,
      ORIS_OFFSET_X,
      ORIS_OFFSET_Y,
      ORIS_COLS,
      ORIS_ROWS,
      originX,
      originY,
      tileW,
      tileH,
      'oris'
    );
    const orisDock = tileToScreen(ORIS_OFFSET_X - 0.8, 1.5, originX, originY, tileW, tileH);
    this.drawPier(ctx, orisDock.x, orisDock.y, scale, 'Cảng Oris');
    this.drawOrisTownHall(ctx, ORIS_OFFSET_X + 1, ORIS_OFFSET_Y + 1, originX, originY, tileW, tileH, scale, frame, meta);

    // 4. Draw maritime shipping route between Home Harbor and Oris Harbor
    this.drawSeaRoute(ctx, homeDock.x + 18 * scale, homeDock.y, orisDock.x - 18 * scale, orisDock.y);

    // 5. Draw player buildings (sorted back-to-front by tileX + tileY)
    const placed = resolveBuildingVisualPositions(frame.buildings, HOME_COLS, HOME_ROWS);
    placed.sort((a, b) => a.drawTileX + a.drawTileY - (b.drawTileX + b.drawTileY));
    for (const item of placed) {
      this.drawBuilding(ctx, item, originX, originY, tileW, tileH, scale);
    }

    // 6. Draw ship with smooth interpolation between frame and nextFrame
    const shipInterp = interpolateShipProgress(
      frame.ship,
      nextFrame.ship,
      alpha,
      meta.portDistanceTicks
    );
    if (shipInterp.progress !== null && frame.ship) {
      const startX = homeDock.x + 22 * scale;
      const startY = homeDock.y + 4 * scale;
      const endX = orisDock.x - 22 * scale;
      const endY = orisDock.y + 4 * scale;
      const t = shipInterp.progress;
      // Gentle sea arc for visual clarity
      const arcOffset = Math.sin(t * Math.PI) * 14 * scale;
      const sx = startX + (endX - startX) * t;
      const sy = startY + (endY - startY) * t - arcOffset;
      this.drawShip(ctx, sx, sy, scale, shipInterp.headingToOris, frame.ship.cargoTotal, frame.ship.capacity);
    }

    // 7. Draw compact Population + Level mini-chart overlay (bottom-left of canvas)
    this.drawPopulationMiniCard(ctx, frame, populationSeries, 14, h - 108);

    // 8. Draw compact map legend (top-left of canvas)
    this.drawMapLegend(ctx, frame, 14, 14);
  }

  private drawSeaBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    phaseTick: number
  ): void {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, PALETTE.sea);
    grad.addColorStop(1, PALETTE.seaDeep);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle deterministic wave dashes
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.5;
    const shift = (phaseTick * 0.15) % 44;
    for (let y = 26; y < h; y += 38) {
      const rowOffset = (y % 76) * 0.5;
      for (let x = -44 + ((shift + rowOffset) % 44); x < w + 44; x += 68) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 10, y - 3, x + 20, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawIslandTerrain(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
    cols: number,
    rows: number,
    originX: number,
    originY: number,
    tileW: number,
    tileH: number,
    kind: 'home' | 'oris'
  ): void {
    const cliffH = tileH * 0.34;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const tx = offsetX + x;
        const ty = offsetY + y;
        const pt = tileToScreen(tx, ty, originX, originY, tileW, tileH);

        const isEdge = x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
        let fill: string;
        if (kind === 'oris') {
          fill = isEdge ? PALETTE.land : '#DCE775';
        } else {
          const isRoad = y === 2 || x === cols - 1;
          fill = isRoad ? PALETTE.land : (x + y) % 2 === 0 ? PALETTE.grass : PALETTE.grassAlt;
        }

        // Draw sandy cliff thickness on front edges
        if (x === cols - 1 || y === rows - 1) {
          this.drawTileCliff(ctx, pt.x, pt.y, tileW, tileH, cliffH);
        }
        this.drawIsoDiamond(ctx, pt.x, pt.y, tileW, tileH, fill, 'rgba(55, 71, 79, 0.14)');
      }
    }
  }

  private drawIsoDiamond(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    tileW: number,
    tileH: number,
    fill: string,
    stroke: string
  ): void {
    const hw = tileW / 2;
    const hh = tileH / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private drawTileCliff(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    tileW: number,
    tileH: number,
    cliffH: number
  ): void {
    const hw = tileW / 2;
    const hh = tileH / 2;
    // Left-front face
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh + cliffH);
    ctx.lineTo(cx - hw, cy + cliffH);
    ctx.closePath();
    ctx.fillStyle = PALETTE.landShadow;
    ctx.fill();

    // Right-front face
    ctx.beginPath();
    ctx.moveTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh + cliffH);
    ctx.lineTo(cx + hw, cy + cliffH);
    ctx.closePath();
    ctx.fillStyle = '#C7AF82';
    ctx.fill();
  }

  private drawPier(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number,
    label: string
  ): void {
    ctx.save();
    const w = 34 * scale;
    const h = 14 * scale;
    ctx.fillStyle = PALETTE.wood;
    ctx.strokeStyle = PALETTE.woodDark;
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 3 * scale);
    ctx.fill();
    ctx.stroke();

    // Planks
    ctx.strokeStyle = PALETTE.woodLight;
    ctx.lineWidth = 1;
    for (let dx = -w / 2 + 6 * scale; dx < w / 2 - 2 * scale; dx += 6 * scale) {
      ctx.beginPath();
      ctx.moveTo(cx + dx, cy - h / 2 + 2);
      ctx.lineTo(cx + dx, cy + h / 2 - 2);
      ctx.stroke();
    }

    // Label pill
    ctx.font = `700 ${Math.max(10, Math.round(11 * scale))}px system-ui, sans-serif`;
    const textW = ctx.measureText(label).width;
    const padX = 6;
    const pillW = textW + padX * 2;
    const pillH = 18;
    const py = cy + h / 2 + 6;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    this.roundRect(ctx, cx - pillW / 2, py, pillW, pillH, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(55, 71, 79, 0.25)';
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, py + pillH / 2);
    ctx.restore();
  }

  private drawOrisTownHall(
    ctx: CanvasRenderingContext2D,
    tileX: number,
    tileY: number,
    originX: number,
    originY: number,
    tileW: number,
    tileH: number,
    scale: number,
    frame: FrameViewModel,
    meta: ReplayMeta
  ): void {
    const pt = tileToScreen(tileX, tileY, originX, originY, tileW, tileH);
    const bw = tileW * 0.72;
    const bh = tileH * 0.72;
    const extrude = 34 * scale;

    this.drawIsoBox(ctx, pt.x, pt.y, bw, bh, extrude, PALETTE.orisRoof, PALETTE.orisWall, '#CFD8DC');

    // Flag on top
    ctx.save();
    ctx.strokeStyle = PALETTE.woodDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y - extrude);
    ctx.lineTo(pt.x, pt.y - extrude - 16 * scale);
    ctx.stroke();

    ctx.fillStyle = PALETTE.accent;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y - extrude - 16 * scale);
    ctx.lineTo(pt.x + 12 * scale, pt.y - extrude - 12 * scale);
    ctx.lineTo(pt.x, pt.y - extrude - 8 * scale);
    ctx.closePath();
    ctx.fill();

    const treasuryText = `Oris · ${formatGoldFromMg(frame.oris.treasuryGoldMg, meta.goldScale, 0)}g`;
    ctx.font = `700 ${Math.max(10, Math.round(11 * scale))}px system-ui, sans-serif`;
    const tw = ctx.measureText(treasuryText).width + 12;
    const labelY = pt.y - extrude - 32 * scale;
    ctx.fillStyle = 'rgba(55, 71, 79, 0.88)';
    this.roundRect(ctx, pt.x - tw / 2, labelY, tw, 18, 6);
    ctx.fill();
    ctx.fillStyle = PALETTE.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(treasuryText, pt.x, labelY + 9);
    ctx.restore();
  }

  private drawBuilding(
    ctx: CanvasRenderingContext2D,
    placed: PlacedBuilding,
    originX: number,
    originY: number,
    tileW: number,
    tileH: number,
    scale: number
  ): void {
    const { building, drawTileX, drawTileY } = placed;
    const style = getBuildingStyle(building.id);
    const pt = tileToScreen(drawTileX, drawTileY, originX, originY, tileW, tileH);

    const bw = tileW * 0.68;
    const bh = tileH * 0.68;
    const extrude = style.height * scale;

    this.drawIsoBox(ctx, pt.x, pt.y, bw, bh, extrude, style.top, style.left, style.right);

    // Small roof ridge accent
    ctx.save();
    ctx.fillStyle = style.roofAccent;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y - extrude, 3.2 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Label pill above building
    const fontSize = Math.max(9, Math.round(10 * scale));
    ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
    const workerTag = building.workerCount !== null ? ` (${building.workerCount}w)` : '';
    const text = `${style.shortLabel}${workerTag}`;
    const textW = ctx.measureText(text).width + 8;
    const pillH = fontSize + 5;
    const py = pt.y - extrude - pillH - 4 * scale;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    this.roundRect(ctx, pt.x - textW / 2, py, textW, pillH, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(55, 71, 79, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, pt.x, py + pillH / 2);

    // Tiny production progress bar if available
    if (building.progress !== null && building.progress > 0) {
      const clamped = Math.max(0, Math.min(1, building.progress));
      const barW = 24 * scale;
      const barH = 3.5;
      const bx = pt.x - barW / 2;
      const by = pt.y + bh * 0.45;
      ctx.fillStyle = 'rgba(55, 71, 79, 0.35)';
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle = PALETTE.wheat;
      ctx.fillRect(bx, by, barW * clamped, barH);
    }
    ctx.restore();
  }

  private drawIsoBox(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    bw: number,
    bh: number,
    height: number,
    topColor: string,
    leftColor: string,
    rightColor: string
  ): void {
    const hw = bw / 2;
    const hh = bh / 2;

    // Left face
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh - height);
    ctx.lineTo(cx - hw, cy - height);
    ctx.closePath();
    ctx.fillStyle = leftColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(55, 71, 79, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Right face
    ctx.beginPath();
    ctx.moveTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh - height);
    ctx.lineTo(cx + hw, cy - height);
    ctx.closePath();
    ctx.fillStyle = rightColor;
    ctx.fill();
    ctx.stroke();

    // Top face
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh - height);
    ctx.lineTo(cx + hw, cy - height);
    ctx.lineTo(cx, cy + hh - height);
    ctx.lineTo(cx - hw, cy - height);
    ctx.closePath();
    ctx.fillStyle = topColor;
    ctx.fill();
    ctx.stroke();
  }

  private drawSeaRoute(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2 - 14;
    ctx.quadraticCurveTo(midX, midY, x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  private drawShip(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number,
    headingRight: boolean,
    cargoTotal: number,
    capacity: number | null
  ): void {
    ctx.save();
    const dir = headingRight ? 1 : -1;

    // Water wake ring
    ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 7 * scale, 18 * scale, 6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hull
    ctx.fillStyle = PALETTE.woodDark;
    ctx.beginPath();
    ctx.moveTo(cx - 15 * scale, cy);
    ctx.lineTo(cx + 16 * scale * dir, cy);
    ctx.lineTo(cx + 10 * scale * dir, cy + 8 * scale);
    ctx.lineTo(cx - 11 * scale * dir, cy + 8 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.text;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Mast
    ctx.strokeStyle = PALETTE.wood;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - 22 * scale);
    ctx.stroke();

    // Sail
    ctx.fillStyle = PALETTE.sail;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 21 * scale);
    ctx.quadraticCurveTo(cx + 14 * scale * dir, cy - 13 * scale, cx + 11 * scale * dir, cy - 3 * scale);
    ctx.lineTo(cx, cy - 3 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Cargo badge
    const capText = capacity !== null ? `${cargoTotal}/${capacity}` : `${cargoTotal}`;
    ctx.font = `700 ${Math.max(10, Math.round(10 * scale))}px system-ui, sans-serif`;
    const bw = ctx.measureText(capText).width + 10;
    const by = cy - 39 * scale;
    ctx.fillStyle = PALETTE.accent;
    this.roundRect(ctx, cx - bw / 2, by, bw, 16, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(capText, cx, by + 8);
    ctx.restore();
  }

  private drawPopulationMiniCard(
    ctx: CanvasRenderingContext2D,
    frame: FrameViewModel,
    series: readonly { tick: number; pop: number | null }[],
    x: number,
    y: number
  ): void {
    const cardW = 196;
    const cardH = 94;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 253, 247, 0.92)';
    this.roundRect(ctx, x, y, cardW, cardH, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(55, 71, 79, 0.2)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('DÂN SỐ & CẤP THÀNH PHỐ', x + 10, y + 8);

    const popStr = formatInt(frame.cityPopulation);
    const lvlStr = frame.cityLevel !== null ? `Cấp ${frame.cityLevel}` : 'Cấp n/a';
    ctx.fillStyle = PALETTE.text;
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText(`${popStr}`, x + 10, y + 25);

    ctx.fillStyle = PALETTE.grassEdge;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(lvlStr, x + cardW - 10, y + 28);

    // Mini sparkline
    const chartX = x + 10;
    const chartY = y + 50;
    const chartW = cardW - 20;
    const chartH = 34;

    ctx.fillStyle = 'rgba(124, 179, 66, 0.12)';
    this.roundRect(ctx, chartX, chartY, chartW, chartH, 4);
    ctx.fill();

    const validPoints = series
      .map((p, idx) => ({ idx, tick: p.tick, pop: p.pop }))
      .filter((p): p is { idx: number; tick: number; pop: number } => p.pop !== null);

    if (validPoints.length >= 2) {
      const minPop = Math.min(...validPoints.map((p) => p.pop));
      const maxPop = Math.max(...validPoints.map((p) => p.pop));
      const range = Math.max(1, maxPop - minPop);
      const maxIdx = Math.max(1, series.length - 1);

      ctx.strokeStyle = PALETTE.grassEdge;
      ctx.lineWidth = 2;
      ctx.beginPath();
      validPoints.forEach((p, i) => {
        const px = chartX + 4 + (p.idx / maxIdx) * (chartW - 8);
        const py = chartY + chartH - 5 - ((p.pop - minPop) / range) * (chartH - 10);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Current tick marker
      const currentPoint = validPoints.find((p) => p.tick === frame.tick);
      if (currentPoint) {
        const px = chartX + 4 + (currentPoint.idx / maxIdx) * (chartW - 8);
        const py = chartY + chartH - 5 - ((currentPoint.pop - minPop) / range) * (chartH - 10);
        ctx.fillStyle = PALETTE.accent;
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawMapLegend(
    ctx: CanvasRenderingContext2D,
    frame: FrameViewModel,
    x: number,
    y: number
  ): void {
    const label = `Iso 2:1 (64×32) · Công trình: ${frame.buildings.length}`;
    ctx.save();
    ctx.font = '600 11px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 18;
    ctx.fillStyle = 'rgba(255, 253, 247, 0.88)';
    this.roundRect(ctx, x, y, w, 24, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(55, 71, 79, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 9, y + 12);
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
