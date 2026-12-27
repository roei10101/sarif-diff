import { expect, it } from 'vitest';
import { diffReports } from './diff.ts';
import type { Json } from './json.ts';
import { mergeReports, readLog } from './parse.ts';
import { toSarif } from './sarif.ts';

const accepted = [{ kind: 'external' }];

/** A log with one run of the tool "scanner". */
function log(results: unknown, properties: Json = {}): Json {
  return {
    version: '2.1.0',
    runs: [{ tool: { driver: { name: 'scanner' } }, results }],
    ...properties,
  };
}

function result(ruleId: string, properties: Json = {}): Json {
  return { ruleId, message: { text: 'A problem' }, ...properties };
}

/** Compares two scans and returns the newer one as written, parsed again. */
function compare(base: Json[], head: Json[]) {
  const [before, after] = [base, head].map((logs) => mergeReports(logs.map(readLog)));
  return JSON.parse(toSarif(diffReports(before!, after!), head)) as Json & {
    runs: { results: (Json | null)[] | null }[];
  };
}

/** Rule and state of every result, per run. */
function states(base: Json[], head: Json[]) {
  return compare(base, head).runs.map((run) =>
    run.results?.map((r) => [r?.ruleId, r?.baselineState]),
  );
}

it('marks results as new or unchanged and leaves out the fixed ones', () => {
  const base = log([result('kept'), result('fixed')]);
  const head = log([result('added'), result('kept')]);
  expect(states([base], [head])).toEqual([
    [
      ['added', 'new'],
      ['kept', 'unchanged'],
    ],
  ]);
});

it('keeps everything else in the log', () => {
  const head = log([result('R1', { properties: { tags: ['x'] } })], {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    properties: { team: 'web' },
  });
  expect(compare([head], [head])).toEqual({
    ...head,
    runs: [
      {
        tool: { driver: { name: 'scanner' } },
        results: [result('R1', { properties: { tags: ['x'] }, baselineState: 'unchanged' })],
      },
    ],
  });
});

it('assigns the states to the right run when there are several files', () => {
  const base = [log([result('A')]), log([result('B')])];
  const head = [log([result('A')]), log([result('C'), result('B')])];
  expect(states(base, head)).toEqual([
    [['A', 'unchanged']],
    [
      ['C', 'new'],
      ['B', 'unchanged'],
    ],
  ]);
});

it('collects the external properties of all files', () => {
  const file = (guid: string) => log([], { inlineExternalProperties: [{ guid }] });
  expect(compare([log([])], [file('a'), file('b')]).inlineExternalProperties).toEqual([
    { guid: 'a' },
    { guid: 'b' },
  ]);
});

it('marks a finding that is suppressed now as updated', () => {
  const head = log([result('R1', { suppressions: accepted })]);
  expect(states([log([result('R1')])], [head])).toEqual([[['R1', 'updated']]]);
});

it('gives no state to results that were not compared', () => {
  const head = log([
    result('passed', { kind: 'pass' }),
    result('suppressed', { suppressions: accepted }),
    null,
  ]);
  expect(states([log([])], [head])).toEqual([
    [
      ['passed', undefined],
      ['suppressed', undefined],
      [undefined, undefined],
    ],
  ]);
});

it('replaces the states of an earlier comparison', () => {
  const head = log([
    result('gone', { baselineState: 'absent' }),
    result('passed', { kind: 'pass', baselineState: 'new' }),
    result('kept', { baselineState: 'new' }),
  ]);
  expect(states([log([result('kept')])], [head])).toEqual([
    [
      ['passed', undefined],
      ['kept', 'unchanged'],
    ],
  ]);
});

it('keeps the missing results of a tool that failed', () => {
  expect(compare([log([])], [log(null)]).runs[0]?.results).toBeNull();
});
