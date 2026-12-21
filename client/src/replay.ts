// client/src/replay.ts
// Entry point for the read-only Harbor Economy web replay viewer.
// Never imports sim code directly; reads exported frames JSON via client/src/adapter/.

import './ui/styles.css';
import {
  AdapterError,
  NA_LABEL,
  parseAndAdaptReplay,
  type ReplayDocument,
} from './adapter';
import {
  PLAYBACK_SPEEDS,
  PlaybackController,
  type PlaybackSpeed,
} from './playback/controller';
import { MapRenderer } from './render/mapRenderer';
import {
  renderEventsHtml,
  renderMarketTableHtml,
  renderNpcsHtml,
  renderOverviewHtml,
} from './ui/panels';

function buildShell(root: HTMLElement): void {
  root.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <h1>Harbor Economy — Replay Viewer</h1>
        <span class="readonly-badge">Read-Only</span>
      </div>
      <div class="meta-strip" id="meta-strip">Chưa nạp file frames</div>
      <div class="file-controls">
        <label class="file-btn">
          Mở file frames (.json)
          <input type="file" id="file-input" accept=".json,application/json" />
        </label>
      </div>
    </header>

    <div class="error-banner" id="error-banner" role="alert"></div>

    <main class="workspace">
      <section class="map-stage">
        <canvas id="map-canvas"></canvas>
      </section>
      <aside class="sidebar">
        <section class="panel">
          <h2 class="panel-title">Kinh tế &amp; Thành phố</h2>
          <div id="panel-overview" class="empty-note">Chọn file frames hoặc mở với ?src=...</div>
        </section>
        <section class="panel">
          <h2 class="panel-title">Kho nhà &amp; Thị trường</h2>
          <div id="panel-market" class="empty-note">—</div>
        </section>
        <section class="panel">
          <h2 class="panel-title">Quan hệ NPC (Trust)</h2>
          <div id="panel-npcs" class="empty-note">—</div>
        </section>
        <section class="panel">
          <h2 class="panel-title">
            <span>Sự kiện gần nhất</span>
            <span class="muted" id="event-count">0</span>
          </h2>
          <div id="panel-events" class="empty-note">—</div>
        </section>
      </aside>
    </main>

    <footer class="scrubber">
      <button type="button" class="btn btn-primary" id="btn-play" disabled>Phát</button>
      <button type="button" class="btn" id="btn-prev-event" disabled title="Nhảy về sự kiện trước">◀ Event</button>
      <button type="button" class="btn" id="btn-next-event" disabled title="Nhảy tới sự kiện sau">Event ▶</button>
      <div class="speed-group" id="speed-group">
        ${PLAYBACK_SPEEDS.map(
          (spd) =>
            `<button type="button" class="speed-btn${spd === 1 ? ' active' : ''}" data-speed="${spd}">x${spd}</button>`
        ).join('')}
      </div>
      <div class="slider-wrap">
        <input type="range" id="tick-slider" min="0" max="0" step="1" value="0" disabled />
        <span class="tick-readout" id="tick-readout">Tick 0 / 0</span>
      </div>
      <span class="hash-readout" id="hash-readout">hash: ${NA_LABEL}</span>
    </footer>
  `;
}

function init(): void {
  const root = document.getElementById('app');
  if (!root) return;
  buildShell(root);

  const canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
  const fileInput = document.getElementById('file-input') as HTMLInputElement;
  const errorBanner = document.getElementById('error-banner') as HTMLElement;
  const metaStrip = document.getElementById('meta-strip') as HTMLElement;
  const panelOverview = document.getElementById('panel-overview') as HTMLElement;
  const panelMarket = document.getElementById('panel-market') as HTMLElement;
  const panelNpcs = document.getElementById('panel-npcs') as HTMLElement;
  const panelEvents = document.getElementById('panel-events') as HTMLElement;
  const eventCount = document.getElementById('event-count') as HTMLElement;
  const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
  const btnPrevEvent = document.getElementById('btn-prev-event') as HTMLButtonElement;
  const btnNextEvent = document.getElementById('btn-next-event') as HTMLButtonElement;
  const speedGroup = document.getElementById('speed-group') as HTMLElement;
  const tickSlider = document.getElementById('tick-slider') as HTMLInputElement;
  const tickReadout = document.getElementById('tick-readout') as HTMLElement;
  const hashReadout = document.getElementById('hash-readout') as HTMLElement;

  const renderer = new MapRenderer(canvas);
  renderer.resize();
  renderer.renderEmpty('Nạp file frames (.json) hoặc thêm ?src=<url> để xem replay');

  let controller: PlaybackController | null = null;
  let selectedSpeed: PlaybackSpeed = 1;
  let populationSeries: { tick: number; pop: number | null }[] = [];
  let lastPanelFrameIndex = -1;
  let lastRafMs = 0;

  function showError(message: string | null): void {
    if (!message) {
      errorBanner.textContent = '';
      errorBanner.classList.remove('visible');
      return;
    }
    errorBanner.textContent = message;
    errorBanner.classList.add('visible');
  }

  function updateControlsEnabled(enabled: boolean): void {
    btnPlay.disabled = !enabled;
    btnPrevEvent.disabled = !enabled;
    btnNextEvent.disabled = !enabled;
    tickSlider.disabled = !enabled;
  }

  function renderCurrentFrame(forcePanels = false): void {
    if (!controller) return;
    const { frame, nextFrame, frameIndex, alpha } = controller.getCurrentState();
    const doc = controller.document;
    const displayTick = Math.round(controller.tick);

    renderer.render({
      frame,
      nextFrame,
      alpha,
      meta: doc.meta,
      populationSeries,
    });

    tickSlider.value = String(displayTick);
    const dayNum = (displayTick / doc.meta.dayTicks).toFixed(2);
    tickReadout.textContent = `Tick ${displayTick} / ${controller.maxTick} (Ngày ${dayNum})`;
    hashReadout.textContent = `hash: ${frame.hash}`;
    btnPlay.textContent = controller.isPlaying ? 'Tạm dừng' : 'Phát';

    if (forcePanels || frameIndex !== lastPanelFrameIndex) {
      lastPanelFrameIndex = frameIndex;
      panelOverview.innerHTML = renderOverviewHtml(frame, doc.meta);
      panelMarket.innerHTML = renderMarketTableHtml(frame, doc.meta);
      panelNpcs.innerHTML = renderNpcsHtml(frame);
      panelEvents.innerHTML = renderEventsHtml(doc.allEvents, frame.tick);
      eventCount.textContent = `${doc.allEvents.filter((e) => e.tick <= frame.tick).length}/${doc.allEvents.length}`;
      document.body.dataset.loadedTick = String(frame.tick);
      document.body.dataset.frameHash = frame.hash;
    }
  }

  function loadDocument(doc: ReplayDocument, initialTick?: number): void {
    showError(null);
    controller = new PlaybackController(doc);
    controller.setSpeed(selectedSpeed);
    populationSeries = doc.frames.map((f) => ({ tick: f.tick, pop: f.cityPopulation }));
    lastPanelFrameIndex = -1;

    tickSlider.min = String(controller.minTick);
    tickSlider.max = String(controller.maxTick);
    tickSlider.step = '1';

    if (initialTick !== undefined && Number.isFinite(initialTick)) {
      controller.seekToTick(initialTick);
    }

    const m = doc.meta;
    metaStrip.textContent =
      `v${doc.formatVersion} · seed=${m.seed ?? NA_LABEL} · bot=${m.bot} · ` +
      `ticks=${m.ticks ?? NA_LABEL} · every=${m.every ?? NA_LABEL} · frames=${doc.frames.length}`;

    updateControlsEnabled(true);
    renderCurrentFrame(true);
  }

  function handleJsonText(text: string, initialTick?: number): void {
    try {
      const doc = parseAndAdaptReplay(text);
      loadDocument(doc, initialTick);
    } catch (err) {
      controller = null;
      updateControlsEnabled(false);
      const msg =
        err instanceof AdapterError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);
      showError(msg);
      renderer.renderEmpty('Không thể nạp file frames — xem thông báo lỗi phía trên');
    }
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    handleJsonText(text);
  });

  btnPlay.addEventListener('click', () => {
    if (!controller) return;
    controller.togglePlay();
    renderCurrentFrame();
  });

  btnPrevEvent.addEventListener('click', () => {
    if (!controller) return;
    controller.setPlaying(false);
    controller.jumpToPrevEvent();
    renderCurrentFrame(true);
  });

  btnNextEvent.addEventListener('click', () => {
    if (!controller) return;
    controller.setPlaying(false);
    controller.jumpToNextEvent();
    renderCurrentFrame(true);
  });

  speedGroup.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('[data-speed]');
    if (!btn) return;
    const spd = Number(btn.dataset.speed) as PlaybackSpeed;
    if (!PLAYBACK_SPEEDS.includes(spd)) return;
    speedGroup.querySelectorAll('.speed-btn').forEach((el) => el.classList.remove('active'));
    btn.classList.add('active');
    selectedSpeed = spd;
    if (controller) controller.setSpeed(spd);
  });

  tickSlider.addEventListener('input', () => {
    if (!controller) return;
    controller.setPlaying(false);
    controller.seekToTick(Number(tickSlider.value));
    renderCurrentFrame(true);
  });

  panelEvents.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('[data-jump-tick]');
    if (!btn || !controller) return;
    const tick = Number(btn.dataset.jumpTick);
    if (!Number.isFinite(tick)) return;
    controller.setPlaying(false);
    controller.seekToTick(tick);
    renderCurrentFrame(true);
  });

  window.addEventListener('resize', () => {
    renderer.resize();
    if (controller) renderCurrentFrame();
    else renderer.renderEmpty('Nạp file frames (.json) hoặc thêm ?src=<url> để xem replay');
  });

  window.addEventListener('keydown', (ev) => {
    if (!controller) return;
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
    if (ev.code === 'Space') {
      ev.preventDefault();
      controller.togglePlay();
      renderCurrentFrame();
    } else if (ev.code === 'ArrowRight') {
      controller.setPlaying(false);
      controller.seekToTick(controller.tick + (controller.document.meta.every ?? 60));
      renderCurrentFrame(true);
    } else if (ev.code === 'ArrowLeft') {
      controller.setPlaying(false);
      controller.seekToTick(controller.tick - (controller.document.meta.every ?? 60));
      renderCurrentFrame(true);
    }
  });

  // Animation loop for smooth playback interpolation
  function rafLoop(nowMs: number): void {
    const dt = lastRafMs > 0 ? Math.min(0.1, (nowMs - lastRafMs) / 1000) : 0;
    lastRafMs = nowMs;
    if (controller && controller.isPlaying) {
      if (controller.advance(dt)) {
        renderCurrentFrame();
      }
    }
    window.requestAnimationFrame(rafLoop);
  }
  window.requestAnimationFrame(rafLoop);

  // Auto-load via ?src=<url> (and optional &tick=<N>)
  const params = new URLSearchParams(window.location.search);
  const srcUrl = params.get('src');
  const tickParam = params.get('tick');
  const initialTick = tickParam !== null ? Number(tickParam) : undefined;

  if (srcUrl) {
    renderer.renderEmpty(`Đang tải ${srcUrl}...`);
    fetch(srcUrl)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Không tải được "${srcUrl}" (HTTP ${res.status})`);
        }
        return res.text();
      })
      .then((text) => handleJsonText(text, initialTick))
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        showError(msg);
        renderer.renderEmpty('Lỗi tải file từ ?src=');
      });
  }
}

init();
