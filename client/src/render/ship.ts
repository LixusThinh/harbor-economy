// client/src/render/ship.ts
// 2.5D isometric merchant vessel renderer driven strictly by ShipWorldPose and ShipMotionState.
// Draws oriented hull inside the exact verified collision footprint, dynamic cargo crates,
// sunset rim lighting, restrained stern wake, and docked mooring hawsers.

import type { ShipView } from '../adapter';
import type { ShipMotionState } from './iso';
import { drawRoundedPill } from './buildings';
import { PALETTE } from './palette';
import {
  HOME_PIER_TOP_QUAD,
  ORIS_PIER_TOP_QUAD,
  worldToScreen,
  type SceneViewport,
  type ShipWorldPose,
} from './sceneGeometry';

function cargoColorForItem(itemId: string): string {
  switch (itemId) {
    case 'banh_mi':
      return PALETTE.coral;
    case 'lua_mi':
      return PALETTE.wheat;
    case 'bot_mi':
      return PALETTE.cream;
    case 'ca':
      return PALETTE.teal;
    default:
      return PALETTE.creamWarm;
  }
}

/**
 * Draws the merchant cargo ship at its verified world pose with natural heading,
 * water reflection, stern wake, cargo stack, billowing/reefed sail, and sunset rim highlight.
 */
export function drawMerchantShip(
  ctx: CanvasRenderingContext2D,
  ship: ShipView,
  motion: ShipMotionState,
  pose: ShipWorldPose,
  vp: SceneViewport,
  animPhase: number,
  reducedMotion: boolean
): void {
  const s = vp.scale;
  const screenPos = worldToScreen({ x: pose.x, y: pose.y }, vp);
  const heave = motion.isMoving && !reducedMotion ? Math.sin(animPhase * 2.3) * 1.15 * s : 0;
  const cx = screenPos.x;
  const cy = screenPos.y + heave;
  const cos = Math.cos(pose.headingRad);
  const sin = Math.sin(pose.headingRad);

  const toShipScreen = (lx: number, ly: number, liftY: number = 0) => ({
    x: cx + (lx * cos - ly * sin) * s,
    y: cy + (lx * sin + ly * cos) * s - liftY * s,
  });

  ctx.save();

  // 1. Subtle mooring lines when docked cleanly off Home or Oris pier
  if (motion.phase === 'docked-home' || motion.phase === 'docked-oris') {
    const pierQuad = motion.phase === 'docked-home' ? HOME_PIER_TOP_QUAD : ORIS_PIER_TOP_QUAD;
    const bollardA = worldToScreen(motion.phase === 'docked-home' ? pierQuad[1] : pierQuad[3], vp);
    const bollardB = worldToScreen(pierQuad[2], vp);
    const bowCleat = toShipScreen(11, -4, 4);
    const sternCleat = toShipScreen(-12, -4, 4);

    ctx.strokeStyle = 'rgba(255, 241, 207, 0.45)';
    ctx.lineWidth = Math.max(0.9, 1.1 * s);
    ctx.setLineDash([3 * s, 2 * s]);
    ctx.beginPath();
    ctx.moveTo(bollardA.x, bollardA.y);
    ctx.quadraticCurveTo(
      (bollardA.x + bowCleat.x) / 2,
      (bollardA.y + bowCleat.y) / 2 + 4 * s,
      bowCleat.x,
      bowCleat.y
    );
    ctx.moveTo(bollardB.x, bollardB.y);
    ctx.quadraticCurveTo(
      (bollardB.x + sternCleat.x) / 2,
      (bollardB.y + sternCleat.y) / 2 + 4 * s,
      sternCleat.x,
      sternCleat.y
    );
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 2. Restrained stern wake (moving) or gentle moored ripple (docked)
  if (motion.isMoving) {
    const waveShift = reducedMotion ? 0 : (animPhase * 10) % 12;
    for (let i = 0; i < 4; i++) {
      const distBack = 20 + i * 11 + waveShift * 0.45;
      const spread = 6 + i * 3.8;
      const alpha = Math.max(0.05, 0.34 - i * 0.075);
      const pCenter = toShipScreen(-distBack, 0, -2);
      const pPort = toShipScreen(-distBack - 6, -spread, -2);
      const pStbd = toShipScreen(-distBack - 6, spread, -2);

      ctx.strokeStyle = `rgba(185, 243, 238, ${alpha})`;
      ctx.lineWidth = Math.max(1, (1.8 - i * 0.28) * s);
      ctx.beginPath();
      ctx.moveTo(pPort.x, pPort.y);
      ctx.quadraticCurveTo(pCenter.x, pCenter.y, pStbd.x, pStbd.y);
      ctx.stroke();
    }

    // Subtle bow foam crescent
    const bowTip = toShipScreen(22.5, 0, -1);
    const bowP = toShipScreen(14, -7.2, -1);
    const bowS = toShipScreen(14, 7.2, -1);
    ctx.strokeStyle = 'rgba(255, 241, 207, 0.52)';
    ctx.lineWidth = Math.max(1.1, 1.6 * s);
    ctx.beginPath();
    ctx.moveTo(bowP.x, bowP.y);
    ctx.quadraticCurveTo(bowTip.x, bowTip.y, bowS.x, bowS.y);
    ctx.stroke();
  } else {
    // Calm concentric harbor ripple
    const rPulse = reducedMotion ? 1 : 1 + 0.04 * Math.sin(animPhase * 1.7);
    ctx.strokeStyle = 'rgba(185, 243, 238, 0.28)';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2.5 * s, 24 * s * rPulse, 9.5 * s * rPulse, pose.headingRad * 0.35, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. Soft dark water reflection beneath hull
  const hullWaterPts = [
    toShipScreen(22, 0, -2.5),
    toShipScreen(13, 8, -2.5),
    toShipScreen(-16, 8, -2.5),
    toShipScreen(-20, 4.5, -2.5),
    toShipScreen(-20, -4.5, -2.5),
    toShipScreen(-16, -8, -2.5),
    toShipScreen(13, -8, -2.5),
  ];
  ctx.fillStyle = 'rgba(9, 20, 38, 0.58)';
  ctx.beginPath();
  ctx.moveTo(hullWaterPts[0].x, hullWaterPts[0].y);
  for (let i = 1; i < hullWaterPts.length; i++) {
    ctx.lineTo(hullWaterPts[i].x, hullWaterPts[i].y);
  }
  ctx.closePath();
  ctx.fill();

  // 4. 2.5D Oriented Hull (waterline + coral boot-top + indigo freeboard + wooden deck)
  const waterlinePts = [
    toShipScreen(22, 0, 0),
    toShipScreen(13, 7.2, 0),
    toShipScreen(-15, 7.2, 0),
    toShipScreen(-19, 4.2, 0),
    toShipScreen(-19, -4.2, 0),
    toShipScreen(-15, -7.2, 0),
    toShipScreen(13, -7.2, 0),
  ];
  const deckPts = [
    toShipScreen(21, 0, 7.2),
    toShipScreen(12.5, 6.8, 6.4),
    toShipScreen(-15, 6.8, 6.4),
    toShipScreen(-18.5, 4.0, 6.6),
    toShipScreen(-18.5, -4.0, 6.6),
    toShipScreen(-15, -6.8, 6.4),
    toShipScreen(12.5, -6.8, 6.4),
  ];

  // Outer hull freeboard (extrude visible side panels)
  // Pick the lower screen-Y side as the visible hull side
  ctx.fillStyle = '#222b4d';
  ctx.beginPath();
  ctx.moveTo(waterlinePts[0].x, waterlinePts[0].y);
  ctx.lineTo(waterlinePts[1].x, waterlinePts[1].y);
  ctx.lineTo(waterlinePts[2].x, waterlinePts[2].y);
  ctx.lineTo(waterlinePts[3].x, waterlinePts[3].y);
  ctx.lineTo(deckPts[3].x, deckPts[3].y);
  ctx.lineTo(deckPts[2].x, deckPts[2].y);
  ctx.lineTo(deckPts[1].x, deckPts[1].y);
  ctx.lineTo(deckPts[0].x, deckPts[0].y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#2d3761';
  ctx.beginPath();
  ctx.moveTo(waterlinePts[0].x, waterlinePts[0].y);
  ctx.lineTo(waterlinePts[6].x, waterlinePts[6].y);
  ctx.lineTo(waterlinePts[5].x, waterlinePts[5].y);
  ctx.lineTo(waterlinePts[4].x, waterlinePts[4].y);
  ctx.lineTo(deckPts[4].x, deckPts[4].y);
  ctx.lineTo(deckPts[5].x, deckPts[5].y);
  ctx.lineTo(deckPts[6].x, deckPts[6].y);
  ctx.lineTo(deckPts[0].x, deckPts[0].y);
  ctx.closePath();
  ctx.fill();

  // Stern transom closure
  ctx.fillStyle = '#1b2240';
  ctx.beginPath();
  ctx.moveTo(waterlinePts[3].x, waterlinePts[3].y);
  ctx.lineTo(waterlinePts[4].x, waterlinePts[4].y);
  ctx.lineTo(deckPts[4].x, deckPts[4].y);
  ctx.lineTo(deckPts[3].x, deckPts[3].y);
  ctx.closePath();
  ctx.fill();

  // Coral maritime waterline boot-top stripe
  ctx.strokeStyle = PALETTE.coral;
  ctx.lineWidth = Math.max(1.3, 2.0 * s);
  const stripeSide = pose.headingToOris ? [0, 1, 2, 3] : [0, 6, 5, 4];
  ctx.beginPath();
  for (let i = 0; i < stripeSide.length; i++) {
    const idx = stripeSide[i];
    const p = {
      x: waterlinePts[idx].x,
      y: waterlinePts[idx].y - 1.5 * s,
    };
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();

  // Wooden deck surface
  ctx.fillStyle = '#b9825c';
  ctx.beginPath();
  ctx.moveTo(deckPts[0].x, deckPts[0].y);
  for (let i = 1; i < deckPts.length; i++) {
    ctx.lineTo(deckPts[i].x, deckPts[i].y);
  }
  ctx.closePath();
  ctx.fill();

  // Sunset cream rim highlight along gunwale
  ctx.strokeStyle = PALETTE.cream;
  ctx.lineWidth = Math.max(1, 1.3 * s);
  ctx.globalAlpha = 0.78;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 5. Dynamic Visible Deck Cargo Crates (read-only from ship.cargo)
  if (motion.cargoTotal > 0) {
    const cargoEntries = Object.entries(ship.cargo).filter(([, qty]) => qty > 0);
    const primaryColor = cargoEntries.length > 0 ? cargoColorForItem(cargoEntries[0][0]) : PALETTE.coral;
    const secondaryColor =
      cargoEntries.length > 1 ? cargoColorForItem(cargoEntries[1][0]) : PALETTE.creamWarm;
    const stackLevels = motion.cargoRatio > 0.55 ? 2 : 1;

    for (let lvl = 0; lvl < stackLevels; lvl++) {
      const lift = 6.8 + lvl * 4.6;
      const cratePositions = [
        { lx: 5, ly: -1.8, color: primaryColor },
        { lx: 5, ly: 2.0, color: secondaryColor },
        { lx: -2, ly: -1.8, color: secondaryColor },
        { lx: -2, ly: 2.0, color: primaryColor },
      ];
      for (const c of cratePositions) {
        const p = toShipScreen(c.lx, c.ly, lift);
        const cw = 5.4 * s;
        const ch = 4.2 * s;
        ctx.fillStyle = c.color;
        ctx.fillRect(p.x - cw / 2, p.y - ch, cw, ch);
        ctx.strokeStyle = 'rgba(29, 24, 59, 0.5)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(p.x - cw / 2, p.y - ch, cw, ch);
      }
    }
  }

  // 6. Aft Wheelhouse / Cabin with warm lit portholes
  const cabinBase = toShipScreen(-12.5, 0, 7);
  const cabW = 10.5 * s;
  const cabH = 9.5 * s;
  ctx.fillStyle = PALETTE.cream;
  ctx.fillRect(cabinBase.x - cabW / 2, cabinBase.y - cabH, cabW, cabH);
  ctx.fillStyle = PALETTE.indigo;
  ctx.fillRect(cabinBase.x - cabW * 0.56, cabinBase.y - cabH - 2.4 * s, cabW * 1.12, 3 * s);
  // Warm glowing cabin windows
  ctx.fillStyle = PALETTE.coral;
  ctx.fillRect(cabinBase.x - cabW * 0.32, cabinBase.y - cabH * 0.65, cabW * 0.64, 2.8 * s);
  ctx.fillStyle = PALETTE.cream;
  ctx.fillRect(cabinBase.x - cabW * 0.25, cabinBase.y - cabH * 0.58, cabW * 0.5, 1.4 * s);

  // 7. Main Mast + Sunset-Lit Sail (billowing under way, neatly furled at dock)
  const mastBase = toShipScreen(3, 0, 7);
  const mastH = 26 * s;
  const mastTop = { x: mastBase.x, y: mastBase.y - mastH };

  ctx.strokeStyle = PALETTE.woodLight;
  ctx.lineWidth = Math.max(1.3, 2 * s);
  ctx.beginPath();
  ctx.moveTo(mastBase.x, mastBase.y);
  ctx.lineTo(mastTop.x, mastTop.y);
  ctx.stroke();

  const dirSign = cos >= 0 ? 1 : -1;
  if (motion.isMoving) {
    // Full billowing merchant sail catching sunset coral/cream glow
    const billow = (12.5 + (reducedMotion ? 0 : Math.sin(animPhase * 2.1) * 1.4)) * s * dirSign;
    const sailGrad = ctx.createLinearGradient(mastTop.x, mastTop.y, mastTop.x + billow, mastBase.y);
    sailGrad.addColorStop(0, PALETTE.cream);
    sailGrad.addColorStop(0.65, '#ffe0b5');
    sailGrad.addColorStop(1, PALETTE.coral);

    ctx.fillStyle = sailGrad;
    ctx.beginPath();
    ctx.moveTo(mastTop.x, mastTop.y + 2 * s);
    ctx.quadraticCurveTo(mastTop.x + billow * 1.15, mastTop.y + 10 * s, mastTop.x + billow * 0.85, mastBase.y - 4 * s);
    ctx.quadraticCurveTo(mastTop.x + billow * 0.25, mastBase.y - 5 * s, mastBase.x, mastBase.y - 4.5 * s);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = PALETTE.coralDeep;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  } else {
    // Furled yardarm canvas when moored at berth
    ctx.fillStyle = PALETTE.cream;
    ctx.strokeStyle = PALETTE.coralDeep;
    ctx.lineWidth = 0.9;
    drawRoundedPill(ctx, mastTop.x - 6.5 * s, mastTop.y + 3 * s, 13 * s, 4 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
  }

  // Tiny fluttering coral pennant + teal masthead navigation light
  const pennantWave = reducedMotion ? 0 : Math.sin(animPhase * 3.1) * 1.3 * s;
  ctx.fillStyle = PALETTE.coral;
  ctx.beginPath();
  ctx.moveTo(mastTop.x, mastTop.y + 0.5 * s);
  ctx.lineTo(mastTop.x - 7.5 * s * dirSign, mastTop.y + 2.2 * s + pennantWave);
  ctx.lineTo(mastTop.x, mastTop.y + 4.2 * s);
  ctx.closePath();
  ctx.fill();

  const lampGlow = ctx.createRadialGradient(mastTop.x, mastTop.y, 0.5 * s, mastTop.x, mastTop.y, 6.5 * s);
  lampGlow.addColorStop(0, PALETTE.cream);
  lampGlow.addColorStop(0.45, 'rgba(102, 229, 220, 0.72)');
  lampGlow.addColorStop(1, 'rgba(102, 229, 220, 0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath();
  ctx.arc(mastTop.x, mastTop.y, 6.5 * s, 0, Math.PI * 2);
  ctx.fill();

  // 8. Minimal diegetic cargo count tag (concise, never duplicates full HUD)
  if (motion.cargoTotal > 0 || !vp.compact) {
    const capText = motion.capacity !== null ? `${motion.cargoTotal}/${motion.capacity}` : `${motion.cargoTotal}`;
    const fontSize = Math.max(9, Math.round(10 * s));
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
    const bw = ctx.measureText(capText).width + 10;
    const bh = fontSize + 6;
    const by = mastTop.y - bh - 5 * s;

    ctx.fillStyle = motion.cargoTotal > 0 ? PALETTE.coral : 'rgba(29, 24, 59, 0.82)';
    drawRoundedPill(ctx, mastTop.x - bw / 2, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.cream;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.fillStyle = motion.cargoTotal > 0 ? PALETTE.indigoDeep : PALETTE.cream;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(capText, mastTop.x, by + bh / 2 + 0.5);
  }

  ctx.restore();
}
