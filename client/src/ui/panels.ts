// client/src/ui/panels.ts
// Pure HTML rendering helpers for read-only inspection panels.

import {
  formatDecimal,
  formatGoldFromMg,
  formatInt,
  formatPriceFromMg,
  NA_LABEL,
  type EventEntry,
  type FrameViewModel,
  type NpcView,
  type PriceView,
  type ReplayMeta,
} from '../adapter';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function trendBadge(p: PriceView): { symbol: string; cls: string; title: string } {
  switch (p.trend) {
    case 'up':
      return { symbol: '▲', cls: 'trend-up', title: 'Tăng so với frame trước' };
    case 'down':
      return { symbol: '▼', cls: 'trend-down', title: 'Giảm so với frame trước' };
    case 'flat':
      return { symbol: '■', cls: 'trend-flat', title: 'Không đổi so với frame trước' };
    default:
      return { symbol: '—', cls: 'trend-na', title: 'Chưa có frame trước để so sánh' };
  }
}

export function renderOverviewHtml(frame: FrameViewModel, meta: ReplayMeta): string {
  const goldStr = formatGoldFromMg(frame.playerGoldMg, meta.goldScale, 3);
  const faucetStr = formatGoldFromMg(frame.playerFaucetTotalMg, meta.goldScale, 2);
  const sinkStr = formatGoldFromMg(frame.playerSinkTotalMg, meta.goldScale, 2);
  const popStr = formatInt(frame.cityPopulation);
  const lvlStr = frame.cityLevel !== null ? `Cấp ${frame.cityLevel}` : NA_LABEL;
  const workerStr =
    frame.playerWorkerCount !== null ? formatInt(frame.playerWorkerCount) : NA_LABEL;
  const slotsStr =
    frame.playerWorkerSlotsUsed !== null ? formatInt(frame.playerWorkerSlotsUsed) : NA_LABEL;

  const orisTreasury = formatGoldFromMg(frame.oris.treasuryGoldMg, meta.goldScale, 2);
  let orisInvHtml: string;
  if (frame.oris.inventory === null) {
    orisInvHtml = `<span class="na-pill" data-oris-inventory="${NA_LABEL}">${NA_LABEL}</span>`;
  } else {
    const entries = Object.entries(frame.oris.inventory).filter(([, qty]) => qty > 0);
    if (entries.length === 0) {
      orisInvHtml = `<span class="muted" data-oris-inventory="0">0 hàng</span>`;
    } else {
      const nameById = new Map(meta.items.map((i) => [i.id, i.name]));
      const summary = entries
        .slice(0, 5)
        .map(([id, qty]) => `${escapeHtml(nameById.get(id) ?? id)}: ${formatInt(qty)}`)
        .join(' · ');
      orisInvHtml = `<span data-oris-inventory="${entries.length}">${summary}</span>`;
    }
  }

  let shipStatus: string;
  if (!frame.ship) {
    shipStatus = NA_LABEL;
  } else if (frame.ship.atHome) {
    shipStatus = `Đậu Cảng Nhà · Hàng ${frame.ship.cargoTotal}/${frame.ship.capacity ?? NA_LABEL}`;
  } else if (frame.ship.atOris) {
    shipStatus = `Đậu Cảng Oris · Hàng ${frame.ship.cargoTotal}/${frame.ship.capacity ?? NA_LABEL}`;
  } else {
    const dir = frame.ship.x === 0 ? 'Nhà → Oris' : 'Oris → Nhà';
    const eta = frame.ship.ticksToArrival !== null ? `còn ${frame.ship.ticksToArrival}t` : NA_LABEL;
    shipStatus = `Đang chạy (${dir}, ${eta}) · Hàng ${frame.ship.cargoTotal}/${frame.ship.capacity ?? NA_LABEL}`;
  }

  return `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Vàng người chơi</div>
        <div class="kpi-value gold-text" data-player-gold="${escapeHtml(goldStr)}">${escapeHtml(goldStr)} <span class="unit">g</span></div>
        <div class="kpi-sub">Faucet +${escapeHtml(faucetStr)} · Sink -${escapeHtml(sinkStr)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Dân số / Cấp</div>
        <div class="kpi-value" data-city-pop="${escapeHtml(popStr)}">${escapeHtml(popStr)} <span class="level-badge">${escapeHtml(lvlStr)}</span></div>
        <div class="kpi-sub">Workers: ${escapeHtml(workerStr)} (slots ${escapeHtml(slotsStr)}) · ${frame.buildings.length} công trình</div>
      </div>
    </div>
    <div class="info-rows">
      <div class="info-row">
        <span class="info-key">Tàu</span>
        <span class="info-val">${escapeHtml(shipStatus)}</span>
      </div>
      <div class="info-row">
        <span class="info-key">Ngân khố Oris</span>
        <span class="info-val">${escapeHtml(orisTreasury)} g</span>
      </div>
      <div class="info-row">
        <span class="info-key">Kho Oris</span>
        <span class="info-val">${orisInvHtml}</span>
      </div>
    </div>
  `;
}

export function renderMarketTableHtml(frame: FrameViewModel, meta: ReplayMeta): string {
  if (frame.prices.length === 0) {
    return `<div class="empty-note">Không có dữ liệu thị trường (${NA_LABEL}).</div>`;
  }

  const rows = frame.prices
    .map((p) => {
      const playerQty = frame.inventory ? frame.inventory[p.itemId] : undefined;
      const qtyStr = playerQty !== undefined ? formatInt(playerQty) : NA_LABEL;
      const priceStr = formatPriceFromMg(p.displayMg, meta.goldScale);
      const stockStr = p.stock !== null ? formatInt(p.stock) : NA_LABEL;
      const sRefStr = p.sRef !== null ? formatInt(p.sRef) : NA_LABEL;
      const badge = trendBadge(p);

      return `
        <tr>
          <td class="col-name">${escapeHtml(p.name)}</td>
          <td class="col-num">${escapeHtml(qtyStr)}</td>
          <td class="col-num price-tier-${p.tier}">
            <span class="price-val">${escapeHtml(priceStr)}</span>
            <span class="trend ${badge.cls}" title="${escapeHtml(badge.title)}">${badge.symbol}</span>
          </td>
          <td class="col-num muted">${escapeHtml(stockStr)} / ${escapeHtml(sRefStr)}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <table class="data-table">
      <thead>
        <tr>
          <th>Mặt hàng</th>
          <th class="col-num">Kho nhà</th>
          <th class="col-num">Giá (g)</th>
          <th class="col-num">Tồn / S_ref</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function trustPercent(trust: number | null): number {
  if (trust === null) return 50;
  return Math.max(0, Math.min(100, ((trust + 100) / 200) * 100));
}

function renderNpcCard(npc: NpcView): string {
  const score = formatDecimal(npc.trust, 1);
  const pct = trustPercent(npc.trust);
  const warn = npc.nearThresholdWarning
    ? `<span class="warn-icon" title="Sắp rơi xuống ngưỡng trust thấp hơn">⚠</span>`
    : '';
  const modStr =
    npc.priceModifier !== null
      ? `${npc.priceModifier > 0 ? '+' : ''}${Math.round(npc.priceModifier * 100)}% giá`
      : '';

  return `
    <div class="npc-card">
      <div class="npc-head">
        <span class="npc-name">${escapeHtml(npc.trustEmoji)} ${escapeHtml(npc.name)} ${warn}</span>
        <span class="trust-pill tone-${npc.trustTone}">${escapeHtml(npc.trustBandLabel)}</span>
      </div>
      <div class="trust-track" aria-label="Trust bar">
        <div class="trust-marker" style="left: ${pct.toFixed(1)}%"></div>
      </div>
      <div class="npc-foot">
        <span>Trust: <strong>${escapeHtml(score)}</strong></span>
        <span class="muted">${escapeHtml(modStr)}</span>
      </div>
    </div>
  `;
}

export function renderNpcsHtml(frame: FrameViewModel): string {
  if (frame.npcs.length === 0) {
    return `<div class="empty-note">Chưa có dữ liệu NPC trong frame này (${NA_LABEL}).</div>`;
  }
  return `<div class="npc-list">${frame.npcs.map(renderNpcCard).join('')}</div>`;
}

export function renderEventsHtml(
  allEvents: readonly EventEntry[],
  currentTick: number
): string {
  const pastAndCurrent = allEvents.filter((e) => e.tick <= currentTick);
  if (pastAndCurrent.length === 0) {
    return `<div class="empty-note">Chưa có sự kiện nào tới tick ${Math.floor(currentTick)}.</div>`;
  }

  const recent = pastAndCurrent.slice(-25).reverse();
  const items = recent
    .map(
      (ev) => `
      <button type="button" class="event-item" data-jump-tick="${ev.tick}">
        <span class="event-tick">t=${ev.tick}</span>
        <span class="event-text">${escapeHtml(ev.text)}</span>
      </button>
    `
    )
    .join('');

  return `<div class="event-list">${items}</div>`;
}
