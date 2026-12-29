import { describe, expect, it } from 'vitest';
import { diffReports } from './diff.ts';
import type { Finding } from './finding.ts';
import { finding, report } from './testing.ts';

/** Compares two lists of findings and lists what happened to each. */
function statuses(before: Finding[], after: Finding[], options = {}) {
  return diffReports(report(...before), report(...after), options).changes.map((change) => [
    change.status,
    change.finding.line,
    change.matchedBy,
  ]);
}

it('tells new, fixed and unchanged findings apart', () => {
  const before = [finding({ line: 1 }), finding({ line: 2, ruleId: 'R2' })];
  const after = [finding({ line: 1 }), finding({ line: 3, ruleId: 'R3' })];
  expect(statuses(before, after)).toEqual([
    ['unchanged', 1, 'location'],
    ['fixed', 2, undefined],
    ['new', 3, undefined],
  ]);
});

it('never matches findings of different rules or tools', () => {
  const same = { fingerprints: { id: 'a' } };
  const before = [finding({ ...same, ruleId: 'R1' })];
  expect(statuses(before, [finding({ ...same, ruleId: 'R2' })])).toHaveLength(2);
  expect(statuses(before, [finding({ ...same, tool: 'other' })])).toHaveLength(2);
});

describe('evidence', () => {
  it('follows a fingerprint to another line and another file', () => {
    const fingerprints = { 'hash/v1': 'a' };
    const before = [finding({ fingerprints })];
    const after = [finding({ fingerprints, line: 900, path: 'lib/new.ts', message: 'Reworded' })];
    expect(statuses(before, after)).toEqual([['unchanged', 900, 'fingerprint']]);
  });

  it('prefers the same file when two findings share a fingerprint', () => {
    const fingerprints = { id: 'a' };
    const before = [finding({ fingerprints, path: 'a.ts' })];
    const after = [
      finding({ fingerprints, path: 'b.ts', line: 10 }),
      finding({ fingerprints, path: 'a.ts', line: 80 }),
    ];
    expect(statuses(before, after)).toEqual([
      ['unchanged', 80, 'fingerprint'],
      ['new', 10, undefined],
    ]);
  });

  it('treats different fingerprints as different findings', () => {
    const before = [finding({ fingerprints: { id: 'a' }, snippet: 'eval(x)' })];
    const after = [finding({ fingerprints: { id: 'b' }, snippet: 'eval(x)' })];
    expect(
      statuses(before, after)
        .map(([status]) => status)
        .sort(),
    ).toEqual(['fixed', 'new']);
  });

  it('ignores fingerprints that only one of the scans has', () => {
    const after = [finding({ fingerprints: { id: 'a' } })];
    expect(statuses([finding()], after)).toEqual([['unchanged', 10, 'location']]);
  });

  it('follows the same code to another line, whatever its indentation', () => {
    const before = [finding({ snippet: 'eval(x)', message: 'On line 10' })];
    const after = [finding({ snippet: '\n    eval(x)\n', message: 'On line 900', line: 900 })];
    expect(statuses(before, after)).toEqual([['unchanged', 900, 'code']]);
  });

  it('follows the same message only within the drift limit', () => {
    expect(statuses([finding()], [finding({ line: 110 })])).toEqual([
      ['unchanged', 110, 'message'],
    ]);
    expect(statuses([finding()], [finding({ line: 111 })])).toHaveLength(2);
    expect(statuses([finding()], [finding({ line: 12 })], { maxDrift: 1 })).toHaveLength(2);
  });

  it('follows the same code to a file of the same name', () => {
    const before = [finding({ path: 'src/a.ts', snippet: 'eval(x)' })];
    const moved = finding({ path: 'lib/a.ts', snippet: 'eval(x)', line: 5 });
    expect(statuses(before, [moved])).toEqual([['unchanged', 5, 'moved file']]);
    expect(statuses(before, [{ ...moved, path: 'lib/b.ts' }])).toHaveLength(2);
  });
});

describe('a renamed file', () => {
  const renames = new Map([['old.ts', 'new.ts']]);
  const before = [finding({ path: 'old.ts' })];

  it('is the same file', () => {
    const after = [finding({ path: 'new.ts', line: 12 })];
    expect(statuses(before, after)).toHaveLength(2);
    expect(statuses(before, after, { renames })).toEqual([['unchanged', 12, 'message']]);
  });

  it('keeps its old path in the finding of the base scan', () => {
    const { changes } = diffReports(report(...before), report(finding({ path: 'new.ts' })), {
      renames,
    });
    expect(changes[0]).toMatchObject({
      finding: { path: 'new.ts' },
      previous: { path: 'old.ts' },
    });
    const gone = diffReports(report(...before), report(), { renames });
    expect(gone.changes).toMatchObject([{ status: 'fixed', finding: { path: 'old.ts' } }]);
  });

  it('is not mixed up with a new file at its old path', () => {
    const after = [finding({ path: 'old.ts' })];
    expect(statuses(before, after, { renames })).toHaveLength(2);
  });
});

it('counts duplicates instead of matching them all to one finding', () => {
  const before = [finding({ line: 10 }), finding({ line: 50 })];
  const after = [finding({ line: 12 }), finding({ line: 14 }), finding({ line: 54 })];
  expect(statuses(before, after)).toEqual([
    ['unchanged', 12, 'message'],
    ['new', 14, undefined],
    ['unchanged', 54, 'message'],
  ]);
});

describe('suppressions', () => {
  const active = finding();
  const suppressed = finding({ suppressed: true });

  it.each([
    ['a finding that is now suppressed', [active], [suppressed], ['suppressed']],
    ['a suppression that was lifted', [suppressed], [active], ['new']],
    ['a finding that stays suppressed', [suppressed], [suppressed], []],
    ['a finding that is suppressed from the start', [], [suppressed], []],
    ['a suppressed finding that is gone', [suppressed], [], []],
  ])('%s', (_, before, after, expected) => {
    expect(statuses(before, after).map(([status]) => status)).toEqual(expected);
  });
});

describe('incomplete scans', () => {
  const base = report(finding(), finding({ tool: 'other' }));

  it('does not call findings fixed when their tool did not run', () => {
    const { changes, missingTools } = diffReports(base, report(finding()));
    expect(changes.map((change) => change.status)).toEqual(['unchanged']);
    expect(missingTools).toEqual([{ name: 'other', scan: 'head', reason: 'absent', skipped: 1 }]);
  });

  it('does not call findings fixed when their tool failed', () => {
    const head = report(finding());
    head.tools.push({ name: 'other', successful: false });
    expect(diffReports(base, head)).toMatchObject({
      changes: [{ status: 'unchanged' }],
      missingTools: [{ name: 'other', reason: 'failed' }],
    });
  });

  it('reports a tool that only the newer scan has', () => {
    const { changes, missingTools } = diffReports(report(finding()), base);
    expect(changes.map((change) => change.status).sort()).toEqual(['new', 'unchanged']);
    expect(missingTools).toEqual([{ name: 'other', scan: 'base', reason: 'absent', skipped: 0 }]);
  });
});

it('lists the most severe changes first', () => {
  const after = [
    finding({ severity: 'low', line: 1 }),
    finding({ severity: 'critical', line: 2, path: 'z.ts' }),
    finding({ severity: 'critical', line: 3, path: 'a.ts' }),
  ];
  expect(statuses([], after).map(([, line]) => line)).toEqual([3, 2, 1]);
});
