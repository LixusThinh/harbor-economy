import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseAndAdaptReplay } from '../src/adapter';
import {
  exportFramesFromLog,
  exportFramesFromRun,
  serializeFramesDocument,
  type CliLog,
} from '../tools/export-frames';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..', '..');

describe('deterministic frames exporter', () => {
  it('replays a real CLI sim log, verifies all hash milestones, and rejects tampered hashes', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'harbor-export-test-'));
    const logPath = join(tempDir, 'run-small.json');
    try {
      const tsNodeBin = resolve(repoRoot, 'node_modules', 'ts-node', 'dist', 'bin.js');
      execFileSync(
        process.execPath,
        [tsNodeBin, 'src/cli/run.ts', '--seed', '7', '--ticks', '120', '--bot', 'builder', '--hash-every', '60', '--log', logPath],
        { cwd: repoRoot, stdio: 'pipe' }
      );

      const recorded = JSON.parse(readFileSync(logPath, 'utf8')) as CliLog;
      expect(recorded.hashes).toHaveLength(2);

      // Export twice and assert byte-identical deterministic output
      const first = exportFramesFromLog(recorded, 60);
      const second = exportFramesFromLog(recorded, 60);

      expect(first.verifiedMilestones).toBe(2);
      expect(first.document.frames.map((f) => f.tick)).toEqual([0, 60, 120]);

      const jsonA = serializeFramesDocument(first.document);
      const jsonB = serializeFramesDocument(second.document);
      expect(Buffer.from(jsonA, 'utf8').equals(Buffer.from(jsonB, 'utf8'))).toBe(true);

      // Direct mode (--seed --ticks --bot) must match --log mode byte-for-byte
      const direct = exportFramesFromRun(7, 120, 'builder', 60);
      const jsonDirect = serializeFramesDocument(direct.document);
      expect(Buffer.from(jsonA, 'utf8').equals(Buffer.from(jsonDirect, 'utf8'))).toBe(true);

      // Exported JSON must pass the client adapter cleanly
      const adapted = parseAndAdaptReplay(jsonA);
      expect(adapted.frames).toHaveLength(3);
      expect(adapted.frames[0].playerGoldMg).toBe(5_000_000);

      // Tampering a hash milestone must fail loudly
      const tampered: CliLog = JSON.parse(JSON.stringify(recorded));
      tampered.hashes[0].hash = 'deadbeef';
      expect(() => exportFramesFromLog(tampered, 60)).toThrow(/HASH MISMATCH/);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
