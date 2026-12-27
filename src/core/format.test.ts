import { describe, expect, it } from 'vitest';
import { diffReports } from './diff.ts';
import { summary, toJson, toMarkdown, toText } from './format.ts';
import { finding, report } from './testing.ts';

const diff = diffReports(
  report(finding({ line: 1 }), finding({ ruleId: 'R2', line: 2 })),
  report(finding({ line: 4 }), finding({ ruleId: 'R3', line: 3, severity: 'high' })),
);

it('sums up a diff', () => {
  expect(summary(diff)).toBe('1 new, 1 fixed, 1 unchanged');
});

describe('toText', () => {
  it('lists what is new and what is fixed', () => {
    expect(toText(diff)).toBe(
      [
        'New',
        '  + high     src/app.ts:3  scanner/R3',
        '      A problem',
        '',
        'Fixed',
        '  - medium   src/app.ts:2  scanner/R2',
        '      A problem',
        '',
        '1 new, 1 fixed, 1 unchanged',
        '',
      ].join('\n'),
    );
  });

  it('keeps control characters of a report off the terminal', () => {
    const hostile = finding({ message: 'a\u001b[2Jb\nNew\u202e', path: 'x\u0007.ts' });
    const text = toText(diffReports(report(), report(hostile)));
    for (const c of ['\u001b', '\u0007', '\u202e']) expect(text).not.toContain(c);
    expect(text).toContain('a\ufffd[2Jb New\ufffd');
  });

  it('warns about an incomplete scan', () => {
    const text = toText(diffReports(report(finding({ tool: 'other' })), report()));
    expect(text).toContain('warning: other did not run in the head scan. 1 finding of the base');
  });
});

describe('toMarkdown', () => {
  it('writes a table per status', () => {
    const markdown = toMarkdown(diff);
    expect(markdown).toContain('**1 new, 1 fixed, 1 unchanged**');
    expect(markdown).toContain('| high | scanner/R3 | src/app.ts:3 | A problem |');
    expect(markdown).toContain('<summary>Fixed (1)</summary>');
  });

  it('escapes markup, links, mentions and table cells', () => {
    const message = '<img src=x> | [a](b) ![c](d) @someone #12 https://x.io www.x.io `e`\n\n# f';
    const markdown = toMarkdown(diffReports(report(), report(finding({ message }))));
    expect(markdown).not.toMatch(/@someone|#12/);
    expect(markdown.replaceAll('\u200b', '')).toContain(
      String.raw`&lt;img src=x&gt; \| \[a\]\(b\) !\[c\]\(d\) @someone #12 https&#58;//x.io www&#46;x.io \`e\` # f`,
    );
  });

  it('limits the number of rows', () => {
    const many = Array.from({ length: 60 }, (_, line) => finding({ line }));
    expect(toMarkdown(diffReports(report(), report(...many)))).toContain('and 10 more.');
  });
});

it('toJson writes counts and changes', () => {
  expect(JSON.parse(toJson(diff))).toMatchObject({
    formatVersion: 1,
    summary: { new: 1, fixed: 1, unchanged: 1, suppressed: 0, newBySeverity: { high: 1, low: 0 } },
    changes: [
      { status: 'new', ruleId: 'R3', path: 'src/app.ts', line: 3 },
      { status: 'fixed', ruleId: 'R2' },
      { status: 'unchanged', line: 4, previousLine: 1, matchedBy: 'message' },
    ],
  });
});
