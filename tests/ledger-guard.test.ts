// tests/ledger-guard.test.ts
// T2 guard: outside the ledger/store modules, no code may assign directly to the
// conserved fields gold / inventory / cargo. Those must go through the Ledger
// (src/sim/ledger.ts). The balance-data store (src/sim/balance.ts) is also
// excluded: it converts gold-denominated config to mg at load time, not runtime
// state. Tests/ are out of scope for this guard.
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const SRC_DIR = path.resolve(process.cwd(), 'src');

// Relative paths (POSIX-style) exempted from the guard.
const EXEMPT = new Set(['src/sim/ledger.ts', 'src/sim/balance.ts']);

interface ForbiddenPattern {
  pattern: RegExp;
  label: string;
}

const FORBIDDEN: ForbiddenPattern[] = [
  { pattern: /\.gold\s*[+\-*]?=/, label: '.gold =' },
  { pattern: /\.inventory\s*[+\-*]?=/, label: '.inventory =' },
  { pattern: /\.inventory\s*\[[^\]]*\]\s*=/, label: '.inventory[...] =' },
  { pattern: /\.cargo\s*[+\-*]?=/, label: '.cargo =' },
  { pattern: /\.cargo\s*\[[^\]]*\]\s*=/, label: '.cargo[...] =' },
];

function collectTsFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

describe('ledger guard', () => {
  it('contains no direct assignment to gold/inventory/cargo outside the store', () => {
    const files = collectTsFiles(SRC_DIR).filter((file) => {
      const rel = path.relative(process.cwd(), file).split(path.sep).join('/');
      return !EXEMPT.has(rel);
    });

    // Guard against a wrong path silently passing with zero files scanned.
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, index) => {
        for (const { pattern, label } of FORBIDDEN) {
          if (pattern.test(line)) {
            const rel = path.relative(process.cwd(), file).split(path.sep).join('/');
            violations.push(`${rel}:${index + 1} matches ${label}`);
          }
        }
      });
    }

    expect(
      violations,
      `Direct conserved-field assignments found outside the ledger/store:\n${violations.join('\n')}`
    ).toEqual([]);
  });
});
