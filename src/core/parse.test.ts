import { describe, expect, it } from 'vitest';
import type { Finding } from './finding.ts';
import { mergeReports, parseSarif, relativeTo, SarifError } from './parse.ts';
import { finding, report } from './testing.ts';

const parse = (run: object) => parseSarif(JSON.stringify({ version: '2.1.0', runs: [run] }));

/** Parses one result, with optional extra properties on the run and its driver. */
function parseOne(result: object, run: object = {}, driver: object = {}): Finding {
  const { findings } = parse({
    tool: { driver: { name: 'scanner', ...driver } },
    results: [{ message: { text: 'A problem' }, ...result }],
    ...run,
  });
  expect(findings).toHaveLength(1);
  return findings[0]!;
}

const at = (artifactLocation: object, region: object = {}) => ({
  locations: [{ physicalLocation: { artifactLocation, region } }],
});

describe('files that are not SARIF 2.1.0', () => {
  it.each([
    ['{', 'not valid JSON'],
    ['[]', 'no "runs"'],
    ['{"version":"2.1.0"}', 'no "runs"'],
    ['{"version":"2.0.0","runs":[]}', 'version 2.0.0'],
    ['{"runs":[]}', 'no version'],
  ])('rejects %s', (text, message) => {
    expect(() => parseSarif(text)).toThrow(SarifError);
    expect(() => parseSarif(text)).toThrow(message);
  });

  it('accepts a byte order mark', () => {
    expect(parseSarif('\uFEFF{"version":"2.1.0","runs":[]}').findings).toEqual([]);
  });

  it('survives properties of the wrong type', () => {
    const report = parse({
      tool: { driver: { name: 7, rules: 'none' } },
      results: [null, 3, { message: 'text', locations: {}, ruleIndex: -1, suppressions: 'yes' }],
    });
    expect(report.tools).toEqual([{ name: 'unknown tool', successful: true }]);
    expect(report.findings).toHaveLength(3);
    expect(report.findings[2]).toMatchObject({ ruleId: 'unknown rule', message: '', path: '' });
  });
});

describe('tool runs', () => {
  it('reports a run without results as unsuccessful', () => {
    expect(parse({ tool: { driver: { name: 'a' } } }).tools[0]?.successful).toBe(false);
  });

  it('reports a run whose invocation failed as unsuccessful', () => {
    const run = {
      tool: { driver: { name: 'a', version: '1.2' } },
      results: [],
      invocations: [{ executionSuccessful: true }, { executionSuccessful: false }],
    };
    expect(parse(run).tools).toEqual([{ name: 'a', version: '1.2', successful: false }]);
  });
});

describe('which results count', () => {
  const results = (...list: object[]) => parse({ results: list }).findings.length;

  it('leaves out results that are not problems', () => {
    expect(results({ kind: 'pass' }, { kind: 'notApplicable' }, { kind: 'informational' })).toBe(0);
    expect(results({ kind: 'fail' }, { kind: 'review' }, { kind: 'open' }, {})).toBe(4);
  });

  it('leaves out results that an earlier baseline marked as absent', () => {
    expect(results({ baselineState: 'absent' }, { baselineState: 'unchanged' })).toBe(1);
  });
});

describe('rules', () => {
  const rule = {
    id: 'R1',
    name: 'NoProblem',
    helpUri: 'https://example.com/r1',
    fullDescription: { text: 'Problems are bad.' },
    defaultConfiguration: { level: 'note' },
  };

  it.each([
    ['an index', { ruleIndex: 0 }],
    ['an ID', { ruleId: 'R1' }],
    ['a reference', { rule: { index: 0 } }],
    ['a hierarchical ID', { ruleId: 'R1/2' }],
  ])('finds the rule by %s', (_, result) => {
    expect(parseOne(result, {}, { rules: [rule] })).toMatchObject({
      ruleName: 'NoProblem',
      severity: 'low',
      help: 'Problems are bad.',
      helpUri: 'https://example.com/r1',
    });
  });

  it('finds a rule that a plugin of the tool defines', () => {
    const run = {
      tool: { driver: { name: 'a', rules: [{ id: 'other' }] }, extensions: [{ rules: [rule] }] },
    };
    const result = { rule: { index: 0, toolComponent: { index: 0 } } };
    expect(parseOne(result, run)).toMatchObject({ ruleId: 'R1', ruleName: 'NoProblem' });
  });

  it('prefers the security-severity over the level', () => {
    const scored = { ...rule, properties: { 'security-severity': '9.8' } };
    expect(parseOne({ ruleIndex: 0, level: 'note' }, {}, { rules: [scored] }).severity).toBe(
      'critical',
    );
  });

  it('prefers the level of the result over the default of the rule', () => {
    expect(parseOne({ ruleIndex: 0, level: 'error' }, {}, { rules: [rule] }).severity).toBe('high');
  });

  it.each(['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', '//example.com'])(
    'drops the link %s',
    (helpUri) => {
      const finding = parseOne({ ruleIndex: 0 }, {}, { rules: [{ id: 'R1', helpUri }] });
      expect(finding).not.toHaveProperty('helpUri');
    },
  );

  it('does not mistake an ID for a built-in property', () => {
    expect(parseOne({ ruleId: '__proto__' }).ruleId).toBe('__proto__');
    expect(parseOne({ ruleId: 'constructor' })).not.toHaveProperty('ruleName');
  });
});

describe('messages', () => {
  const message = (value: object, driver: object = {}) =>
    parseOne({ message: value, ruleIndex: 0 }, {}, driver).message;

  it('fills in arguments', () => {
    const text = '{0} calls {1}, {{0}} stays, {2} is missing';
    expect(message({ text, arguments: ['a', '$&'] })).toBe('a calls $&, {0} stays, {2} is missing');
  });

  it('looks up a message by its ID', () => {
    const rules = [{ messageStrings: { found: { text: 'Found {0}' } } }];
    expect(message({ id: 'found', arguments: ['x'] }, { rules })).toBe('Found x');
    const globalMessageStrings = { found: { text: 'Global {0}' } };
    expect(message({ id: 'found', arguments: ['x'] }, { globalMessageStrings })).toBe('Global x');
  });

  it('keeps only the text of embedded links', () => {
    expect(message({ text: 'Depends on [user input](1).' })).toBe('Depends on user input.');
    expect(message({ text: String.raw`a \[b\](1) and [c\]d](2)` })).toBe('a [b](1) and c]d');
  });

  it('falls back to the description of the rule', () => {
    expect(message({}, { rules: [{ shortDescription: { text: 'Bad' } }] })).toBe('Bad');
  });
});

describe('paths', () => {
  const path = (location: object, run: object = {}) => parseOne(at(location), run).path;

  it.each([
    ['src/a.ts', 'src/a.ts'],
    ['./src/a.ts', 'src/a.ts'],
    ['src/my%20file.ts', 'src/my file.ts'],
    ['src/100%.ts', 'src/100%.ts'],
    ['src\\a.ts', 'src/a.ts'],
    ['file:///work/a.ts', '/work/a.ts'],
    ['file:///C:/work/a.ts', 'C:/work/a.ts'],
  ])('normalises %s', (uri, expected) => {
    expect(path({ uri })).toBe(expected);
  });

  it('makes a path relative to the root that the run declares', () => {
    const originalUriBaseIds = {
      WORK: { uri: 'file:///home/ci/' },
      SRC: { uri: 'file:///home/ci/project/' },
    };
    expect(path({ uri: 'file:///home/ci/project/a.ts' }, { originalUriBaseIds })).toBe('a.ts');
  });

  it('looks up a location in the list of artifacts', () => {
    const artifacts = [{ location: { uri: 'x.ts' } }, { location: { uri: 'y.ts' } }];
    expect(path({ index: 1 }, { artifacts })).toBe('y.ts');
  });
});

describe('relativeTo', () => {
  const path = (from: string, ...roots: string[]) =>
    relativeTo(report(finding({ path: from })), roots).findings[0]?.path;

  it.each([
    ['/work/base/a.ts', ['/work/base'], 'a.ts'],
    ['/work/base/a.ts', ['/work/', '/work/base/'], 'a.ts'],
    ['C:/work/a.ts', ['C:\\work'], 'a.ts'],
    ['/work/baseline/a.ts', ['/work/base'], '/work/baseline/a.ts'],
    ['src/a.ts', ['/work'], 'src/a.ts'],
  ])('%s below %j is %s', (from, roots, expected) => {
    expect(path(from, ...roots)).toBe(expected);
  });
});

it('reads the position, the code and the fingerprints', () => {
  const result = {
    ...at({ uri: 'a.ts' }, { startLine: 3, startColumn: 5, snippet: { text: 'eval(x)' } }),
    partialFingerprints: { 'hash/v1': 'abc', broken: 1 },
    fingerprints: { id: 'def' },
  };
  expect(parseOne(result)).toMatchObject({
    line: 3,
    column: 5,
    snippet: 'eval(x)',
    fingerprints: { 'hash/v1': 'abc', id: 'def' },
  });
});

describe('suppressions', () => {
  it.each([
    [[], false],
    [[{ kind: 'inSource' }], true],
    [[{ status: 'accepted' }], true],
    [[{ status: 'accepted' }, { status: 'underReview' }], false],
    [[{ status: 'rejected' }], false],
  ])('%j gives %s', (suppressions, expected) => {
    expect(parseOne({ suppressions }).suppressed).toBe(expected);
  });
});

it('remembers which run and result a finding came from', () => {
  const file = (...runs: object[][]) =>
    parseSarif(JSON.stringify({ version: '2.1.0', runs: runs.map((results) => ({ results })) }));
  // Skipped results still count, so that the index fits the file.
  const merged = mergeReports([file([], [{ kind: 'pass' }, {}]), file([{}])]);
  expect(merged.findings.map(({ origin }) => origin)).toEqual([
    { run: 1, result: 1 },
    { run: 2, result: 0 },
  ]);
});
