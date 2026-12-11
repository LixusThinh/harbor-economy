// tests/no-nondeterminism.test.ts
// T1 guard: src/sim must never use unseeded platform randomness or wall-clock
// time. All randomness must come from the seeded RNG stored in state.
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const SIM_DIR = path.resolve(process.cwd(), 'src', 'sim');
const FORBIDDEN = ['Math.random', 'Date.now'];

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

describe('no nondeterminism in src/sim', () => {
  it('contains no Math.random or Date.now in any .ts file', () => {
    const files = collectTsFiles(SIM_DIR);

    // Guard against a wrong path silently passing with zero files scanned.
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const term of FORBIDDEN) {
        if (text.includes(term)) {
          violations.push(`${path.relative(process.cwd(), file)} uses ${term}`);
        }
      }
    }

    expect(
      violations,
      `Forbidden nondeterministic APIs found in src/sim:\n${violations.join('\n')}`
    ).toEqual([]);
  });
});
