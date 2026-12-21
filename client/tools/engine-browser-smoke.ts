import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, createServer as createViteServer, type ViteDevServer } from 'vite';
import { createSession, EngineSessionError, SESSION_COMMODITY } from '../src/engine';

const clientDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const configFile = resolve(clientDirectory, 'vite.config.ts');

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
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));
}

interface CdpResponse {
  id?: number;
  result?: Record<string, unknown>;
  error?: { message?: string };
  method?: string;
  params?: Record<string, unknown>;
}

class CdpClient {
  private nextId = 1;
  private readonly pending = new Map<number, {
    resolve: (value: Record<string, unknown>) => void;
    reject: (error: Error) => void;
  }>();
  private readonly listeners = new Map<string, ((params: Record<string, unknown>) => void)[]>();

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as CdpResponse;
      if (message.id !== undefined) {
        const request = this.pending.get(message.id);
        if (!request) return;
        this.pending.delete(message.id);
        if (message.error) request.reject(new Error(message.error.message ?? 'CDP request failed'));
        else request.resolve(message.result ?? {});
        return;
      }
      if (message.method && message.params) {
        for (const listener of this.listeners.get(message.method) ?? []) listener(message.params);
      }
    });
  }

  static connect(url: string): Promise<CdpClient> {
    return new Promise((resolveConnect, rejectConnect) => {
      const socket = new WebSocket(url);
      socket.addEventListener('open', () => resolveConnect(new CdpClient(socket)), { once: true });
      socket.addEventListener('error', () => rejectConnect(new Error('Could not connect to browser CDP')), {
        once: true,
      });
    });
  }

  on(method: string, listener: (params: Record<string, unknown>) => void): void {
    const listeners = this.listeners.get(method) ?? [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    return new Promise((resolveRequest, rejectRequest) => {
      this.pending.set(id, { resolve: resolveRequest, reject: rejectRequest });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close(): void {
    this.socket.close();
  }
}

async function waitForFile(filePath: string, browser: ChildProcess): Promise<string> {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (browser.exitCode !== null) throw new Error(`Browser exited before CDP startup: ${browser.exitCode}`);
    if (existsSync(filePath)) {
      const lines = readFileSync(filePath, 'utf8').trim().split(/\r?\n/);
      if (lines[0] && lines[1]) return `http://127.0.0.1:${lines[0]}`;
    }
    await wait(50);
  }
  throw new Error('Timed out waiting for browser DevToolsActivePort');
}

async function openBrowserTarget(debugUrl: string): Promise<{
  client: CdpClient;
  targetId: string;
}> {
  const response = await fetch(`${debugUrl}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' });
  if (!response.ok) throw new Error(`CDP target creation failed: HTTP ${response.status}`);
    const target = await response.json() as { id: string; webSocketDebuggerUrl: string };
  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  return { client, targetId: target.id };
}

async function closeBrowserTarget(debugUrl: string, targetId: string, client: CdpClient): Promise<void> {
  client.close();
  await fetch(`${debugUrl}/json/close/${targetId}`).catch(() => undefined);
}

interface BrowserRun {
  initialHash: string;
  finalHash: string;
  arrivalTick: number;
  saleTick: number;
  finalTick: number;
  finalAtHome: boolean;
  finalCargo: number;
  rejectionCode: string;
}

function expectedRun(): BrowserRun {
  const session = createSession(42);
  const initialHash = session.snapshot().hash;
  session.advance(1, { type: 'LOAD_SHIP', item: SESSION_COMMODITY, qty: 20 });
  const arrival = session.advance(300, { type: 'SEND_SHIP_TO_ORIS' });
  session.advance(1, { type: 'SELL_AT_ORIS', item: SESSION_COMMODITY, qty: 20 });
  const final = session.advance(300, { type: 'SEND_SHIP_HOME' });
  let rejectionCode = '';
  try {
    session.advance(1, { type: 'SELL_AT_ORIS', item: SESSION_COMMODITY, qty: 1 });
  } catch (error) {
    if (error instanceof EngineSessionError) rejectionCode = error.code;
  }
  return {
    initialHash,
    finalHash: final.hash,
    arrivalTick: arrival.tick,
    saleTick: arrival.tick + 1,
    finalTick: final.tick,
    finalAtHome: final.ship?.atHome === true,
    finalCargo: final.ship?.cargoTotal ?? -1,
    rejectionCode,
  };
}

async function inspectPage(debugUrl: string, pageUrl: string): Promise<BrowserRun[]> {
  const { client, targetId } = await openBrowserTarget(debugUrl);
  const consoleErrors: string[] = [];
  const pageExceptions: string[] = [];
  const failedRequests: string[] = [];
  client.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') consoleErrors.push(JSON.stringify(params.args ?? []));
  });
  client.on('Runtime.exceptionThrown', (params) => pageExceptions.push(JSON.stringify(params.exceptionDetails)));
  client.on('Network.loadingFailed', (params) => {
    failedRequests.push(`${String(params.errorText)} ${String(params.requestId)}`);
  });

  try {
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Page.navigate', { url: pageUrl });
    let runs: BrowserRun[] | null = null;
    for (let attempt = 0; attempt < 1200; attempt++) {
      const evaluation = await client.send('Runtime.evaluate', {
        expression: 'window.engineSmokeResult ?? null',
        returnByValue: true,
        awaitPromise: true,
      });
      const result = evaluation.result as { value?: { ok?: boolean; runs?: BrowserRun[]; error?: string } } | undefined;
      if (result?.value?.ok && result.value.runs) {
        runs = result.value.runs;
        break;
      }
      if (result?.value?.error) throw new Error(`Browser smoke entry failed: ${result.value.error}`);
      await wait(50);
    }
    if (!runs) throw new Error(`Browser smoke entry timed out: ${pageUrl}`);
    if (consoleErrors.length || pageExceptions.length || failedRequests.length) {
      throw new Error(
        `Browser errors console=${consoleErrors.join(';')} exceptions=${pageExceptions.join(';')} ` +
        `requests=${failedRequests.join(';')}`
      );
    }
    return runs;
  } finally {
    await closeBrowserTarget(debugUrl, targetId, client);
  }
}

function listFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

function mimeType(filePath: string): string {
  switch (extname(filePath)) {
    case '.html': return 'text/html; charset=utf-8';
    case '.js': return 'application/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.json': return 'application/json; charset=utf-8';
    case '.svg': return 'image/svg+xml';
    default: return 'application/octet-stream';
  }
}

async function startStaticServer(directory: string): Promise<{ server: Server; origin: string }> {
  const server = createHttpServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    const relativePath = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
    const filePath = resolve(directory, `.${relativePath}`);
    if (filePath !== directory && !filePath.startsWith(`${directory}${sep}`)) {
      response.writeHead(403).end();
      return;
    }
    if (!existsSync(filePath)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': mimeType(filePath) });
    response.end(readFileSync(filePath));
  });
  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  const address = server.address() as AddressInfo;
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

function assertBrowserRuns(actual: BrowserRun[], expected: BrowserRun[], stage: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${stage} browser/Node mismatch: browser=${JSON.stringify(actual)} node=${JSON.stringify(expected)}`);
  }
  if (actual.length !== 2 || actual.some((run) =>
    !run.finalAtHome || run.finalCargo !== 0 || run.rejectionCode !== 'SHIP_NOT_AT_ORIS')) {
    throw new Error(`${stage} did not complete two return trips and the rejection check`);
  }
}

async function run(): Promise<void> {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    console.log('ENGINE BROWSER SMOKE SKIPPED: no local Chrome/Edge/Chromium found (set CHROME_PATH)');
    return;
  }

  const artifactsDirectory = resolve(clientDirectory, 'artifacts');
  mkdirSync(artifactsDirectory, { recursive: true });
  const tempDirectory = mkdtempSync(join(artifactsDirectory, 'engine-browser-smoke-'));
  const smokeHtml = join(tempDirectory, 'index.html');
  const smokeEntry = join(tempDirectory, 'entry.ts');
  const productionDirectory = join(tempDirectory, 'production');
  const approvedTempDirectory = join(tmpdir(), 'opencode');
  mkdirSync(approvedTempDirectory, { recursive: true });
  const browserTempDirectory = mkdtempSync(join(approvedTempDirectory, 'harbor-engine-browser-'));
  const userDataDirectory = join(browserTempDirectory, 'profile');
  let devServer: ViteDevServer | undefined;
  let staticServer: Server | undefined;
  let browser: ChildProcess | undefined;

  const nodeExpected = [expectedRun(), expectedRun()];
  const entrySource = `
import { createSession, EngineSessionError, SESSION_COMMODITY } from '../../src/engine/index.ts';
const run = () => {
  const session = createSession(42);
  const initialHash = session.snapshot().hash;
  session.advance(1, { type: 'LOAD_SHIP', item: SESSION_COMMODITY, qty: 20 });
  const arrival = session.advance(300, { type: 'SEND_SHIP_TO_ORIS' });
  session.advance(1, { type: 'SELL_AT_ORIS', item: SESSION_COMMODITY, qty: 20 });
  const final = session.advance(300, { type: 'SEND_SHIP_HOME' });
  let rejectionCode = '';
  try {
    session.advance(1, { type: 'SELL_AT_ORIS', item: SESSION_COMMODITY, qty: 1 });
  } catch (error) {
    if (error instanceof EngineSessionError) rejectionCode = error.code;
  }
  return {
    initialHash,
    finalHash: final.hash,
    arrivalTick: arrival.tick,
    saleTick: arrival.tick + 1,
    finalTick: final.tick,
    finalAtHome: final.ship?.atHome === true,
    finalCargo: final.ship?.cargoTotal ?? -1,
    rejectionCode,
  };
};
try {
  (window as unknown as { engineSmokeResult: unknown }).engineSmokeResult = {
    ok: true,
    runs: [run(), run()],
  };
} catch (error) {
  (window as unknown as { engineSmokeResult: unknown }).engineSmokeResult = {
    ok: false,
    error: error instanceof Error ? error.message : String(error),
  };
}
`;
  writeFileSync(smokeHtml, [
    '<!doctype html>',
    '<html><head><meta charset="utf-8"><link rel="icon" href="data:,"></head>',
    '<body><script type="module" src="./entry.ts"></script></body></html>',
  ].join('\n'), 'utf8');
  writeFileSync(smokeEntry, entrySource, 'utf8');

  try {
    devServer = await createViteServer({
      configFile,
      root: clientDirectory,
      server: { host: '127.0.0.1', port: 0, strictPort: false },
      logLevel: 'error',
    });
    await devServer.listen();
    const devAddress = devServer.httpServer?.address() as AddressInfo;

    mkdirSync(userDataDirectory, { recursive: true });
    browser = spawn(browserPath, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-extensions',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDirectory}`,
      'about:blank',
    ], { stdio: 'ignore' });
    const debugUrl = await waitForFile(join(userDataDirectory, 'DevToolsActivePort'), browser);
    const devUrl = `http://127.0.0.1:${devAddress.port}/${relative(clientDirectory, smokeHtml).replace(/\\/g, '/')}`;
    const devRuns = await inspectPage(debugUrl, devUrl);
    assertBrowserRuns(devRuns, nodeExpected, 'dev');

    await build({
      configFile,
      root: clientDirectory,
      logLevel: 'error',
      build: {
        outDir: productionDirectory,
        emptyOutDir: true,
        rollupOptions: { input: smokeHtml },
      },
    });
    const emittedFiles = listFiles(productionDirectory);
    const browserAssets = emittedFiles.filter((file) => /\.(?:js|css)$/i.test(file));
    const nodeBuiltinPattern = /(?:from\s*|require\s*\()\s*["'](?:node:)?(?:fs|path)(?:\/[^"']*)?["']|__dirname/;
    for (const file of browserAssets) {
      const contents = readFileSync(file, 'utf8');
      if (nodeBuiltinPattern.test(contents)) {
        throw new Error(`Node-only builtin leaked into browser bundle: ${relative(productionDirectory, file)}`);
      }
    }
    const productionHtml = emittedFiles.find((file) => file.endsWith('.html'));
    if (!productionHtml) throw new Error('Production smoke build emitted no HTML');
    const productionPath = `/${relative(productionDirectory, productionHtml).replace(/\\/g, '/')}`;
    const productionHost = await startStaticServer(productionDirectory);
    staticServer = productionHost.server;
    const productionRuns = await inspectPage(debugUrl, `${productionHost.origin}${productionPath}`);
    assertBrowserRuns(productionRuns, nodeExpected, 'production');

    console.log(
      `ENGINE BROWSER SMOKE OK: dev=${devRuns.length} prod=${productionRuns.length} ` +
      `hashes=${nodeExpected[0].initialHash}/${nodeExpected[0].finalHash}`
    );
  } finally {
    // Close the disposable browser first. Its idle sockets can otherwise
    // keep the static server waiting for a tab we only close afterwards.
    if (browser && browser.exitCode === null && browser.signalCode === null) {
      const exited = new Promise<void>(done => browser!.once('exit', () => done()));
      browser.kill();
      await exited;
    }
    if (staticServer) {
      const closed = new Promise<void>(done => staticServer!.close(() => done()));
      staticServer.closeAllConnections();
      await closed;
    }
    if (devServer) await devServer.close();
    rmSync(browserTempDirectory, { recursive: true, force: true });
    rmSync(tempDirectory, { recursive: true, force: true });
  }
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(`ENGINE BROWSER SMOKE FAIL: ${message}`);
  process.exitCode = 1;
});
