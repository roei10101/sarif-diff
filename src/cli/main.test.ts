import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { main } from './main.ts';

const BASE = 'examples/base';
const HEAD = 'examples/head';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'sarif-diff-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true });
});

function run(...args: string[]) {
  let [stdout, stderr] = ['', ''];
  const status = main(args, '1.2.3', {
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
  });
  return { status, stdout, stderr };
}

function sarifFile(name: string, ...results: object[]): string {
  const path = join(dir, name);
  const driver = { name: 'scanner' };
  writeFileSync(path, JSON.stringify({ version: '2.1.0', runs: [{ tool: { driver }, results }] }));
  return path;
}

interface Run {
  results: { baselineState?: string }[];
}

describe('the example scans', () => {
  it('shows what the change to the service did', () => {
    const { status, stdout } = run(BASE, HEAD);
    expect(status).toBe(0);
    expect(stdout).toContain('+ medium   exports.py:26  Bandit/B608');
    expect(stdout).toContain('- high     exports.py:20  Bandit/B501');
    expect(stdout).toMatch(/3 new, 2 fixed, 5 unchanged\n$/);
  });

  it.each([
    ['medium', 1],
    ['high', 0],
  ])('--fail-on %s exits with %i', (severity, expected) => {
    expect(run('--fail-on', severity, BASE, HEAD).status).toBe(expected);
  });

  it('finds no change between a scan and itself', () => {
    const { status, stdout } = run('--fail-on', 'info', HEAD, HEAD);
    expect(status).toBe(0);
    expect(stdout).toBe('0 new, 0 fixed, 8 unchanged\n');
  });
});

describe('options', () => {
  it('writes the chosen format to a file', () => {
    const path = join(dir, 'report.json');
    expect(run('--format', 'json', '--output', path, BASE, HEAD)).toMatchObject({
      status: 0,
      stdout: '',
    });
    expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ summary: { new: 3 } });
  });

  it('writes the head scan back as SARIF, one run per file', () => {
    const head = ['bandit.sarif', 'pqscan.sarif'].map(
      (name) => JSON.parse(readFileSync(join(HEAD, name), 'utf8')) as { runs: Run[] },
    );
    const { runs } = JSON.parse(run('--format', 'sarif', BASE, HEAD).stdout) as { runs: Run[] };
    expect(runs.map((r) => r.results.map((result) => result.baselineState).sort())).toEqual([
      ['new', 'new', 'unchanged', 'unchanged', 'unchanged'],
      ['new', 'unchanged', 'unchanged'],
    ]);
    for (const result of runs.flatMap((r) => r.results)) delete result.baselineState;
    expect(runs).toEqual(head.flatMap((log) => log.runs));
  });

  it('applies --root to both scans', () => {
    const result = (uri: string) => ({
      locations: [{ physicalLocation: { artifactLocation: { uri } } }],
    });
    const files = [
      sarifFile('a.sarif', result('file:///work/base/x.py')),
      sarifFile('b.sarif', result('file:///work/head/x.py')),
    ];
    const { stdout, stderr } = run(...files);
    expect(stdout).toContain('1 new, 1 fixed, 0 unchanged');
    expect(stderr).toContain('ran in "/work/base/" and "/work/head/", pass both with --root');

    const roots = ['--root', '/work/base', '--root', '/work/head'];
    const relative = run(...roots, ...files);
    expect(relative.stdout).toContain('0 new, 0 fixed, 1 unchanged');
    expect(relative.stderr).toBe('');
  });

  it('applies --renames', () => {
    const result = (uri: string) => ({
      locations: [{ physicalLocation: { artifactLocation: { uri } } }],
    });
    const files = [sarifFile('a.sarif', result('old.py')), sarifFile('b.sarif', result('new.py'))];
    const renames = join(dir, 'renames.txt');
    writeFileSync(renames, 'R100\told.py\tnew.py\n');
    expect(run(...files).stdout).toContain('1 new, 1 fixed, 0 unchanged');
    expect(run('--renames', renames, ...files).stdout).toContain('0 new, 0 fixed, 1 unchanged');
  });

  it('applies --max-drift', () => {
    const result = (startLine: number) => ({
      locations: [{ physicalLocation: { region: { startLine } } }],
    });
    const files = [sarifFile('a.sarif', result(1)), sarifFile('b.sarif', result(5))];
    expect(run(...files).stdout).toContain('0 new');
    expect(run('--max-drift', '3', ...files).stdout).toContain('1 new');
  });

  it('prints help and version', () => {
    expect(run('--help').stdout).toMatch(/^Usage: sarif-diff/);
    expect(run('--version').stdout).toBe('sarif-diff 1.2.3\n');
  });
});

describe('an incomplete head scan', () => {
  const files = () => [BASE, join(HEAD, 'pqscan.sarif')];

  it('exits with 2, so that a gate does not pass by accident', () => {
    const { status, stdout, stderr } = run(...files());
    expect(status).toBe(2);
    expect(stdout).toContain('warning: Bandit did not run in the head scan.');
    expect(stderr).toContain('incomplete');
  });

  it('can be allowed', () => {
    expect(run('--allow-missing-tools', ...files()).status).toBe(0);
  });

  it('still exits with 1 for a new finding', () => {
    expect(run('--fail-on', 'medium', ...files()).status).toBe(1);
  });
});

describe('mistakes', () => {
  it.each([
    [[], 'expected two arguments'],
    [[BASE], 'expected two arguments'],
    [[BASE, HEAD, HEAD], 'expected two arguments'],
    [['--nope', BASE, HEAD], "Unknown option '--nope'"],
    [['--fail-on', 'severe', BASE, HEAD], '--fail-on must be one of critical'],
    [['--format', 'toString', BASE, HEAD], '--format must be'],
    [['--max-drift', '1e3', BASE, HEAD], '--max-drift must be'],
    [['missing.sarif', HEAD], 'missing.sarif'],
    [['package.json', HEAD], 'package.json: not a SARIF file'],
    [['--renames', 'package.json', BASE, HEAD], 'package.json: line 1 is not in the format'],
    [['--renames', 'missing.txt', BASE, HEAD], 'missing.txt'],
    [['--output', 'missing/dir/report', BASE, HEAD], 'missing/dir/report'],
  ])('%j', (args, message) => {
    const { status, stdout, stderr } = run(...args);
    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toMatch(/^sarif-diff: /);
    expect(stderr).toContain(message);
  });

  it('rejects a directory without SARIF files', () => {
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    expect(run(BASE, empty).stderr).toContain('no .sarif files');
  });
});
