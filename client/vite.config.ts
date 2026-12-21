import { readFileSync } from 'node:fs';
import { dirname, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const clientDirectory = dirname(fileURLToPath(import.meta.url));
const engineBalancePath = normalize(resolve(clientDirectory, '..', 'src', 'sim', 'balance.ts'));
const balanceJsonPath = resolve(clientDirectory, '..', 'data', 'balance.json');

function normalizedAbsolutePath(filePath: string): string {
  const absolute = normalize(resolve(filePath)).replace(/\\/g, '/');
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
}

function replaceExactlyOnce(source: string, anchor: string, replacement: string, label: string): string {
  const occurrences = source.split(anchor).length - 1;
  if (occurrences !== 1) {
    throw new Error(
      `engine balance Vite bridge expected exactly one ${label} anchor, found ${occurrences}`
    );
  }
  return source.replace(anchor, replacement);
}

function engineBalancePlugin() {
  const virtualModuleId = 'virtual:engine-balance-data';
  const resolvedVirtualModuleId = `\0${virtualModuleId}`;
  const balanceJsonText = readFileSync(balanceJsonPath, 'utf8');

  return {
    name: 'engine-balance-data',
    enforce: 'pre' as const,
    resolveId(source: string) {
      if (source === virtualModuleId) return resolvedVirtualModuleId;
      return null;
    },
    load(id: string) {
      if (id !== resolvedVirtualModuleId) return null;
      return `export function readBalanceJsonText(_path) { return ${JSON.stringify(balanceJsonText)}; }`;
    },
    transform(source: string, id: string) {
      const cleanId = id.split('?')[0];
      if (!cleanId || normalizedAbsolutePath(cleanId) !== normalizedAbsolutePath(engineBalancePath)) {
        return null;
      }

      let transformed = source;
      transformed = replaceExactlyOnce(
        transformed,
        "import * as fs from 'fs';",
        `import { readBalanceJsonText } from '${virtualModuleId}';`,
        'fs import'
      );
      transformed = replaceExactlyOnce(transformed, "import * as path from 'path';", '', 'path import');
      transformed = replaceExactlyOnce(
        transformed,
        "export const DEFAULT_BALANCE_PATH = path.join(__dirname, '..', '..', 'data', 'balance.json');",
        "export const DEFAULT_BALANCE_PATH = 'bundled:data/balance.json';",
        'default balance path'
      );
      transformed = replaceExactlyOnce(
        transformed,
        "fs.readFileSync(balancePath, 'utf8')",
        'readBalanceJsonText(balancePath)',
        'balance file read'
      );
      return { code: transformed, map: null };
    },
  };
}

export default defineConfig({
  plugins: [engineBalancePlugin()],
  base: './',
  server: {
    port: 5173,
    fs: {
      allow: ['..', '../..'],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
