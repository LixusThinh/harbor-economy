import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tool = join(process.cwd(), 'tools/perf/clone-differential.mjs');
let root: string;
let fixture: string;

function run(mode: 'record-scenarios' | 'compare', dir: string) {
  return spawnSync(process.execPath, [tool, `--mode=${mode}`, `--dir=${dir}`], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
}

function copyFixture(): string {
  const dir = join(root, `case-${readdirSync(root).length}`);
  cpSync(fixture, dir, { recursive: true });
  return dir;
}

function firstTrace(dir: string): string {
  return readdirSync(dir).filter((name) =>
    name.startsWith('p1c-ec047-base-') && name.endsWith('.jsonl')
  ).sort()[0]!;
}

describe('clone differential trace validation', () => {
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'clone-differential-'));
    fixture = join(root, 'fixture');
    const recorded = run('record-scenarios', fixture);
    expect(recorded.status, recorded.stderr).toBe(0);
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('fails with a reason when the directory has no matching traces', () => {
    const empty = join(root, 'empty');
    const result = run('compare', empty);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/no trace files/i);
  });

  it('rejects a trace whose entries were truncated', () => {
    const dir = copyFixture();
    const name = firstTrace(dir);
    const path = join(dir, name);
    const lines = readFileSync(path, 'utf8').trimEnd().split(/\r?\n/);
    writeFileSync(path, `${lines[0]}\n`);

    const result = run('compare', dir);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(name);
    expect(result.stderr).toMatch(/requestedTicks|entry count/i);
  });

  it('reports the filename and reason for a truncated final JSON line', () => {
    const dir = copyFixture();
    const name = firstTrace(dir);
    const path = join(dir, name);
    const lines = readFileSync(path, 'utf8').trimEnd().split(/\r?\n/);
    lines[lines.length - 1] = '{"tick":';
    writeFileSync(path, lines.join('\n'));

    const result = run('compare', dir);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(name);
    expect(result.stderr).toMatch(/invalid JSON|parse/i);
  });

  it('reports a trace file missing from the manifest', () => {
    const dir = copyFixture();
    const name = firstTrace(dir);
    rmSync(join(dir, name));

    const result = run('compare', dir);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(name);
    expect(result.stderr).toMatch(/missing/i);
  });

  it('rejects non-contiguous entry ticks', () => {
    const dir = copyFixture();
    const name = 'p1c-ec047-base-sustained-successful-trade-ledger.jsonl';
    const path = join(dir, name);
    const lines = readFileSync(path, 'utf8').trimEnd().split(/\r?\n/);
    const secondEntry = JSON.parse(lines[2]!);
    secondEntry.tick = JSON.parse(lines[1]!).tick;
    lines[2] = JSON.stringify(secondEntry);
    writeFileSync(path, `${lines.join('\n')}\n`);

    const result = run('compare', dir);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(name);
    expect(result.stderr).toMatch(/tick.*(continuous|increase|sequence)|non-contiguous/i);
  });

  it('rejects a missing or invalid requestedTicks header', () => {
    const dir = copyFixture();
    const name = firstTrace(dir);
    const path = join(dir, name);
    const lines = readFileSync(path, 'utf8').trimEnd().split(/\r?\n/);
    const header = JSON.parse(lines[0]!);
    header.requestedTicks = 0;
    lines[0] = JSON.stringify(header);
    writeFileSync(path, `${lines.join('\n')}\n`);

    const result = run('compare', dir);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(name);
    expect(result.stderr).toMatch(/requestedTicks/i);
  });

  it('compares valid complete traces successfully', () => {
    const result = run('compare', fixture);

    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(expect.arrayContaining([
      expect.objectContaining({ file: expect.any(String), replay: expect.any(Object) }),
    ]));
  });
});
