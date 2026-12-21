// client/tools/shot.ts
// Captures headless browser screenshots at mid-tick and final-tick of a frames JSON
// using an existing local Chrome/Edge/Chromium binary via CDP (no global installs).
// Screenshots are saved under client/artifacts/ (gitignored).

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clientDir = resolve(__dirname, '..');
const distDir = resolve(clientDir, 'dist');
const artifactsDir = resolve(clientDir, 'artifacts');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 0) {
        args[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        args[arg.slice(2)] = argv[++i];
      } else {
        args[arg.slice(2)] = 'true';
      }
    }
  }
  return args;
}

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

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const data = JSON.parse(String(ev.data)) as CdpMessage;
      if (data.id !== undefined) {
        const entry = this.pending.get(data.id);
        if (entry) {
          this.pending.delete(data.id);
          if (data.error) {
            entry.reject(new Error(data.error.message ?? 'CDP error'));
          } else {
            entry.resolve(data.result ?? {});
          }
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
      await sleep(150); // allow final Canvas 2D paint
      return;
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for client to load tick=${expectedTick}`);
}

interface DomSnapshot {
  tick: string | null;
  hash: string | null;
  gold: string | null;
  pop: string | null;
  orisInventory: string | null;
  errorBanner: string | null;
}

async function readDomSnapshot(cdp: CdpClient): Promise<DomSnapshot> {
  return cdp.evalJson<DomSnapshot>(`({
    tick: document.body.dataset.loadedTick ?? null,
    hash: document.body.dataset.frameHash ?? null,
    gold: document.querySelector('[data-player-gold]')?.getAttribute('data-player-gold') ?? null,
    pop: document.querySelector('[data-city-pop]')?.getAttribute('data-city-pop') ?? null,
    orisInventory: document.querySelector('[data-oris-inventory]')?.getAttribute('data-oris-inventory') ?? null,
    errorBanner: document.getElementById('error-banner')?.classList.contains('visible')
      ? document.getElementById('error-banner')?.textContent ?? null
      : null,
  })`);
}

async function startStaticServer(framesPath: string): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const framesContent = readFileSync(framesPath, 'utf8');
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (urlObj.pathname === '/__frames.json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(framesContent);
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
    throw new Error('Failed to bind local static server');
  }
  return {
    port: addr.port,
    close: () => new Promise<void>((res) => server.close(() => res())),
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv);
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    console.log('SHOT SKIPPED: no local Chrome/Edge/Chromium binary found (nothing installed).');
    return;
  }

  if (!existsSync(resolve(distDir, 'index.html'))) {
    throw new Error('client/dist/index.html not found. Run "npm run build" in client/ first.');
  }

  const defaultCandidate = resolve(clientDir, '..', '..', 'frames42.json');
  const fixtureFallback = resolve(clientDir, 'tests', 'fixtures', 'sample-frames.json');
  const framesPath = args.frames
    ? resolve(args.frames)
    : existsSync(defaultCandidate)
      ? defaultCandidate
      : fixtureFallback;

  if (!existsSync(framesPath)) {
    throw new Error(`Frames file not found: ${framesPath}`);
  }

  const parsed = JSON.parse(readFileSync(framesPath, 'utf8')) as {
    frames: { tick: number }[];
  };
  if (!Array.isArray(parsed.frames) || parsed.frames.length === 0) {
    throw new Error(`Frames file has no frames: ${framesPath}`);
  }

  const startTick = parsed.frames[0].tick;
  const midTick = parsed.frames[Math.floor(parsed.frames.length / 2)].tick;
  const endTick = parsed.frames[parsed.frames.length - 1].tick;

  mkdirSync(artifactsDir, { recursive: true });
  const profileDir = mkdtempSync(join(tmpdir(), 'harbor-shot-profile-'));
  const server = await startStaticServer(framesPath);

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
        '--window-size=1280,820',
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
      throw new Error('No inspectable page target found in headless browser');
    }

    cdp = await CdpClient.connect(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 820,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const baseUrl = `http://127.0.0.1:${server.port}/?src=/__frames.json`;

    // 1. Mid tick screenshot
    await cdp.send('Page.navigate', { url: `${baseUrl}&tick=${midTick}` });
    await waitForLoadedTick(cdp, midTick);
    const midSnap = await readDomSnapshot(cdp);
    const midShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const midOut = resolve(artifactsDir, 'shot-mid.png');
    writeFileSync(midOut, Buffer.from(String(midShot.data), 'base64'));

    // 2. End tick screenshot
    await cdp.send('Page.navigate', { url: `${baseUrl}&tick=${endTick}` });
    await waitForLoadedTick(cdp, endTick);
    const endSnap = await readDomSnapshot(cdp);
    const endShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const endOut = resolve(artifactsDir, 'shot-end.png');
    writeFileSync(endOut, Buffer.from(String(endShot.data), 'base64'));

    // 3. Scrub slider to startTick and back to endTick to verify live UI scrubbing
    await cdp.evalJson(`(() => {
      const slider = document.getElementById('tick-slider');
      slider.value = '${startTick}';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitForLoadedTick(cdp, startTick);
    const startSnap = await readDomSnapshot(cdp);

    await cdp.evalJson(`(() => {
      const slider = document.getElementById('tick-slider');
      slider.value = '${endTick}';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitForLoadedTick(cdp, endTick);
    const rescrubEndSnap = await readDomSnapshot(cdp);

    console.log(`SHOT OK: browser=${browserPath}`);
    console.log(`  frames=${framesPath}`);
    console.log(`  mid screenshot: ${midOut} (tick=${midSnap.tick}, gold=${midSnap.gold}, pop=${midSnap.pop}, orisInv=${midSnap.orisInventory})`);
    console.log(`  end screenshot: ${endOut} (tick=${endSnap.tick}, gold=${endSnap.gold}, pop=${endSnap.pop}, orisInv=${endSnap.orisInventory})`);
    console.log(`  scrub start:    tick=${startSnap.tick}, gold=${startSnap.gold}, pop=${startSnap.pop}, hash=${startSnap.hash}`);
    console.log(`  scrub end:      tick=${rescrubEndSnap.tick}, gold=${rescrubEndSnap.gold}, pop=${rescrubEndSnap.pop}, hash=${rescrubEndSnap.hash}`);
  } finally {
    if (cdp) {
      try {
        await cdp.send('Browser.close');
      } catch {
        // ignore if already closing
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
      // Best-effort temp profile cleanup on Windows
    }
  }
}

main().catch((err) => {
  console.error(`SHOT FAIL: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
