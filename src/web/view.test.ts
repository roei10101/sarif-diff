import { describe, expect, it } from 'vitest';
import type { Change } from '../core/diff.ts';
import type { Finding } from '../core/finding.ts';
import { finding } from '../core/testing.ts';
import { countSeverities, dedent, filterChanges, groupChanges, type Filter } from './view.ts';

const added = (overrides: Partial<Finding>): Change => ({
  status: 'new',
  finding: finding(overrides),
});

const changes: Change[] = [
  added({ path: 'b.ts', severity: 'high', message: 'SQL injection' }),
  added({ path: 'a.ts', severity: 'medium', ruleId: 'R2' }),
  added({ path: 'b.ts', severity: 'low', ruleId: 'R2' }),
  { status: 'fixed', finding: finding({ path: 'c.ts' }) },
];

describe('filterChanges', () => {
  const paths = (filter: Partial<Filter>) =>
    filterChanges(changes, { status: 'new', severities: new Set(), query: '', ...filter }).map(
      (change) => change.finding.path,
    );

  it('filters by status and severity', () => {
    expect(paths({})).toEqual(['b.ts', 'a.ts', 'b.ts']);
    expect(paths({ status: 'fixed' })).toEqual(['c.ts']);
    expect(paths({ severities: new Set(['medium', 'low']) })).toEqual(['a.ts', 'b.ts']);
  });

  it('searches for every word, in any order and case', () => {
    expect(paths({ query: 'INJECTION b.ts' })).toEqual(['b.ts']);
    expect(paths({ query: 'injection a.ts' })).toEqual([]);
  });
});

describe('groupChanges', () => {
  const titles = (grouping: 'file' | 'rule' | 'none') =>
    groupChanges(changes, grouping).map((group) => [group.title, group.changes.length]);

  it('keeps the order of the changes', () => {
    expect(titles('file')).toEqual([
      ['b.ts', 2],
      ['a.ts', 1],
      ['c.ts', 1],
    ]);
    expect(titles('rule')).toEqual([
      ['scanner/R1', 2],
      ['scanner/R2', 2],
    ]);
    expect(titles('none')).toEqual([['', 4]]);
  });
});

it('countSeverities counts one status only', () => {
  expect([...countSeverities(changes, 'new')]).toEqual([
    ['high', 1],
    ['medium', 1],
    ['low', 1],
  ]);
});

it('dedent keeps the relative indentation', () => {
  expect(dedent('\n    if (x) {\n\n      y();\n    }\n')).toBe('if (x) {\n\n  y();\n}');
  expect(dedent('  \n')).toBe('');
});
