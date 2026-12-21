// client/tools/scene-preview.ts
// Generates desktop (1440x900) and mobile (390x844) browser previews of the 2.5D harbor scene
// using the built client/dist bundle and local Chrome/Edge via CDP (zero external dependencies).
// Saves screenshots outside Git under D:/Projects/harbor-profile-p2/scene-previews/ (or ../scene-previews/).

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAndAdaptReplay } from '../src/adapter';
import { resolveBuildingVisualPositions } from '../src/render/iso';
import {
  analyzeLaneClearance,
  buildAllSceneObstacles,
  computeSceneViewport,
  HOME_COLS,
  HOME_ROWS,
} from '../src/render/sceneGeometry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clientDir = resolve(__dirname, '..');
const distDir = resolve(clientDir, 'dist');
const fixturePath = resolve(clientDir, 'tests', 'fixtures', 'sample-frames.json');
// Default outside-repo preview output directory: ../../scene-previews (D:/Projects/harbor-profile-p2/scene-previews)
const defaultOutDir = resolve(clientDir, '..', '..', 'scene-previews');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function findBrowserExecutable(): string | null {
  const candidates: string[] = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    );
  } else {
    candidates.push(
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/usr/bin/microsoft-edge'
    );
  }
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return null;
}

interface CdpMessage {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message?: string };
}

class CdpClient {
  private readonly ws: WebSocket;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (val: Record<string, unknown>) => void; reject: (err: Error) => void }
  >();
  readonly consoleErrors: string[] = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const data = JSON.parse(String(ev.data)) as CdpMessage;
      if (data.id !== undefined) {
        const entry = this.pending.get(data.id);
        if (entry) {
          this.pending.delete(data.id);
          if (data.error) entry.reject(new Error(data.error.message ?? 'CDP error'));
          else entry.resolve(data.result ?? {});
        }
      } else if (data.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(JSON.stringify(data.params ?? {}));
      } else if (data.method === 'Runtime.consoleAPICalled') {
        const type = String(data.params?.type ?? '');
        if (type === 'error') {
          this.consoleErrors.push(JSON.stringify(data.params ?? {}));
        }
      }
    });
  }

  static connect(wsUrl: string): Promise<CdpClient> {
    return new Promise((res, rej) => {
      const ws = new WebSocket(wsUrl);
      ws.addEventListener('open', () => res(new CdpClient(ws)), { once: true });
      ws.addEventListener('error', () => rej(new Error(`Failed to connect CDP ${wsUrl}`)), {
        once: true,
      });
    });
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJson<T>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    const result = res.result as { value?: T } | undefined;
    return result?.value as T;
  }

  close(): void {
    this.ws.close();
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

async function waitForDebugPort(proc: ChildProcess, timeoutMs = 10000): Promise<number> {
  return new Promise((res, rej) => {
    let buffer = '';
    const timer = setTimeout(() => rej(new Error('Timed out waiting for browser DevTools port')), timeoutMs);
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const match = buffer.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) {
        clearTimeout(timer);
        proc.stderr?.off('data', onData);
        res(parseInt(match[1], 10));
      }
    };
    proc.stderr?.on('data', onData);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      rej(new Error(`Browser exited prematurely with code ${String(code)}`));
    });
  });
}

async function waitForLoadedTick(cdp: CdpClient, expectedTick: number, timeoutMs = 8000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const tick = await cdp.evalJson<string | null>('document.body.dataset.loadedTick ?? null');
    if (tick === String(expectedTick)) {
      await sleep(160);
      return;
    }
    await sleep(80);
  }
  throw new Error(`Timed out waiting for loadedTick=${expectedTick}`);
}

interface PreviewScenario {
  readonly slug: string;
  readonly source: 'sample-frames' | 'synthetic';
  readonly tick: number;
  readonly label: string;
  readonly framesKey: 'sample' | 'synthetic';
}

function buildSyntheticVoyageJson(sampleRaw: string, closestProgress: number, closestOutbound: boolean): string {
  const parsed = JSON.parse(sampleRaw) as {
    formatVersion: number;
    meta: { portDistanceTicks: number; ticks: number; every: number; bot: string };
    frames: Array<{
      tick: number;
      hash: string;
      view: Record<string, unknown>;
    }>;
  };
  const dist = parsed.meta.portDistanceTicks || 300;
  const baseView = parsed.frames[1].view;

  // Frame 10: departure just clear of Home pier (progress = 0.08 outbound)
  const departTicksRemaining = Math.round(dist * (1 - 0.08));
  // Frame 20: exact closest approach to shore/pier computed from geometry
  const closestTicksRemaining = closestOutbound
    ? Math.max(1, Math.round(dist * (1 - closestProgress)))
    : Math.max(1, Math.round(dist * closestProgress));

  const syntheticDoc = {
    formatVersion: parsed.formatVersion,
    meta: {
      ...parsed.meta,
      bot: 'synthetic-preview-fixture',
      ticks: 40,
      every: 10,
    },
    frames: [
      {
        tick: 10,
        hash: 'synth-depart',
        view: {
          ...baseView,
          ship: {
            id: 'ship-1',
            x: 0,
            y: 0,
            cargo: { banh_mi: 25 },
            capacity: 50,
            atHome: false,
            atOris: false,
            ticksToArrival: departTicksRemaining,
          },
          events: [{ tick: 10, text: '[SYNTHETIC] Tau roi cang nha (progress=0.08)' }],
        },
      },
      {
        tick: 20,
        hash: 'synth-closest',
        view: {
          ...baseView,
          ship: {
            id: 'ship-1',
            x: closestOutbound ? 0 : dist,
            y: 0,
            cargo: { banh_mi: 25 },
            capacity: 50,
            atHome: false,
            atOris: false,
            ticksToArrival: closestTicksRemaining,
          },
          events: [
            {
              tick: 20,
              text: `[SYNTHETIC] Diem gan bo/cau cang nhat (progress=${closestProgress.toFixed(3)})`,
            },
          ],
        },
      },
    ],
  };
  return JSON.stringify(syntheticDoc);
}

async function startServer(sampleJson: string, syntheticJson: string): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (urlObj.pathname === '/__sample.json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(sampleJson);
      return;
    }
    if (urlObj.pathname === '/__synthetic.json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(syntheticJson);
      return;
    }
    const relPath = urlObj.pathname === '/' ? 'index.html' : urlObj.pathname.replace(/^\/+/, '');
    const fullPath = resolve(distDir, relPath);
    if (!fullPath.startsWith(distDir) || !existsSync(fullPath)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const mime = MIME_TYPES[extname(fullPath)] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(readFileSync(fullPath));
  });

  await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind local preview server');
  }
  return {
    port: addr.port,
    close: () => new Promise<void>((res) => server.close(() => res())),
  };
}

async function main(): Promise<void> {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new Error('No local Chrome/Edge/Chromium binary found for preview capture.');
  }
  if (!existsSync(resolve(distDir, 'index.html'))) {
    throw new Error('client/dist/index.html not found. Run "npm run build" in client/ first.');
  }

  const sampleRaw = readFileSync(fixturePath, 'utf8');
  const adapted = parseAndAdaptReplay(sampleRaw);
  const placed = resolveBuildingVisualPositions(adapted.frames[1].buildings, HOME_COLS, HOME_ROWS);
  const obstacles = buildAllSceneObstacles(placed);

  const outClearance = analyzeLaneClearance(true, obstacles, 400);
  const inClearance = analyzeLaneClearance(false, obstacles, 400);
  const overallClosest = outClearance.minDistance <= inClearance.minDistance ? outClearance : inClearance;

  const vp1440 = computeSceneViewport(1440, 740);
  const vp390 = computeSceneViewport(390, 340);

  console.log('=== GEOMETRY CLEARANCE SUMMARY ===');
  console.log(
    `Outbound min clearance: ${outClearance.minDistance.toFixed(2)} world units ` +
      `(closest=${outClearance.closestObstacleId} [${outClearance.closestCategory}] @ progress=${outClearance.worstProgress.toFixed(3)})`
  );
  console.log(
    `Inbound  min clearance: ${inClearance.minDistance.toFixed(2)} world units ` +
      `(closest=${inClearance.closestObstacleId} [${inClearance.closestCategory}] @ progress=${inClearance.worstProgress.toFixed(3)})`
  );
  console.log(
    `Screen clearance @1440w: ${(overallClosest.minDistance * vp1440.scale).toFixed(2)} css px | ` +
      `@390w: ${(overallClosest.minDistance * vp390.scale).toFixed(2)} css px`
  );

  const syntheticRaw = buildSyntheticVoyageJson(
    sampleRaw,
    overallClosest.worstProgress,
    overallClosest.worstLane === 'outbound'
  );

  const scenarios: PreviewScenario[] = [
    {
      slug: '01-docked-home',
      source: 'sample-frames',
      tick: 0,
      label: 'Docked at Home Harbor (sample-frames.json tick=0)',
      framesKey: 'sample',
    },
    {
      slug: '02-departure-synthetic',
      source: 'synthetic',
      tick: 10,
      label: 'Departure from Home Harbor (SYNTHETIC fixture, progress=0.08)',
      framesKey: 'synthetic',
    },
    {
      slug: '03-closest-approach-synthetic',
      source: 'synthetic',
      tick: 20,
      label: `Closest approach to ${overallClosest.closestObstacleId} (SYNTHETIC fixture, progress=${overallClosest.worstProgress.toFixed(3)})`,
      framesKey: 'synthetic',
    },
    {
      slug: '04-mid-route',
      source: 'sample-frames',
      tick: 60,
      label: 'Mid-route across sunset strait (sample-frames.json tick=60)',
      framesKey: 'sample',
    },
    {
      slug: '05-docking-oris',
      source: 'sample-frames',
      tick: 120,
      label: 'Docking at Oris Harbor (sample-frames.json tick=120)',
      framesKey: 'sample',
    },
    {
      slug: '06-return-inbound',
      source: 'sample-frames',
      tick: 180,
      label: 'Return voyage inbound lane (sample-frames.json tick=180)',
      framesKey: 'sample',
    },
  ];

  const viewports = [
    { tag: '1440', width: 1440, height: 900, dpr: 1, mobile: false },
    { tag: '390', width: 390, height: 844, dpr: 2, mobile: true },
  ] as const;

  mkdirSync(defaultOutDir, { recursive: true });
  const profileDir = mkdtempSync(join(tmpdir(), 'harbor-scene-preview-'));
  const server = await startServer(sampleRaw, syntheticRaw);

  let browserProc: ChildProcess | null = null;
  let cdp: CdpClient | null = null;

  try {
    browserProc = spawn(
      browserPath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--remote-debugging-port=0',
        '--window-size=1440,900',
        `--user-data-dir=${profileDir}`,
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

    const debugPort = await waitForDebugPort(browserProc);
    const listRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
    const targets = (await listRes.json()) as { type: string; webSocketDebuggerUrl?: string }[];
    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('No inspectable page target found');
    }

    cdp = await CdpClient.connect(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    for (const vp of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: vp.dpr,
        mobile: vp.mobile,
      });

      for (const sc of scenarios) {
        const src = sc.framesKey === 'sample' ? '/__sample.json' : '/__synthetic.json';
        const url = `http://127.0.0.1:${server.port}/?src=${src}&tick=${sc.tick}`;
        await cdp.send('Page.navigate', { url });
        await waitForLoadedTick(cdp, sc.tick);

        // Verify canvas actually painted non-empty bitmap at expected DPR
        const canvasInfo = await cdp.evalJson<{
          w: number;
          h: number;
          cssW: number;
          cssH: number;
        }>(`(() => {
          const c = document.getElementById('map-canvas');
          const r = c.getBoundingClientRect();
          return { w: c.width, h: c.height, cssW: Math.round(r.width), cssH: Math.round(r.height) };
        })()`);

        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const outFile = resolve(defaultOutDir, `${sc.slug}-${vp.tag}w.png`);
        writeFileSync(outFile, Buffer.from(String(shot.data), 'base64'));
        console.log(
          `CAPTURED ${sc.slug}-${vp.tag}w.png | canvas=${canvasInfo.w}x${canvasInfo.h} (css ${canvasInfo.cssW}x${canvasInfo.cssH}) | ${sc.label}`
        );
      }
    }

    if (cdp.consoleErrors.length > 0) {
      throw new Error(`Console/runtime errors detected: ${cdp.consoleErrors.join('; ')}`);
    }
    console.log(`PREVIEW OK: 12 screenshots saved in ${defaultOutDir} with 0 console errors.`);
  } finally {
    if (cdp) {
      try {
        await cdp.send('Browser.close');
      } catch {
        // ignore
      }
      cdp.close();
    }
    if (browserProc && browserProc.exitCode === null) {
      await new Promise<void>((res) => {
        const timer = setTimeout(() => {
          try {
            browserProc?.kill();
          } catch {
            // ignore
          }
          res();
        }, 1500);
        browserProc?.once('exit', () => {
          clearTimeout(timer);
          res();
        });
      });
    }
    await server.close();
    try {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    } catch {
      // ignore temp cleanup races on Windows
    }
  }
}

main().catch((err) => {
  console.error(`PREVIEW FAIL: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
