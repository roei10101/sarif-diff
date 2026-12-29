import type { Change, Diff, MissingTool, Status } from './diff.ts';
import type { Finding } from './finding.ts';
import { SEVERITIES, type Severity } from './severity.ts';

export type Counts = Record<Status, number>;

export function countByStatus(diff: Diff): Counts {
  const counts: Counts = { new: 0, fixed: 0, unchanged: 0, suppressed: 0 };
  for (const change of diff.changes) counts[change.status]++;
  return counts;
}

export function withStatus(diff: Diff, status: Status): Change[] {
  return diff.changes.filter((change) => change.status === status);
}

export function summary(diff: Diff): string {
  const counts = countByStatus(diff);
  const parts = [`${counts.new} new`, `${counts.fixed} fixed`, `${counts.unchanged} unchanged`];
  if (counts.suppressed > 0) parts.push(`${counts.suppressed} suppressed`);
  return parts.join(', ');
}

/** Where a finding is, as path:line. */
export function place(finding: Finding): string {
  if (finding.path === '') return '(no location)';
  return finding.line === undefined ? finding.path : `${finding.path}:${finding.line}`;
}

export function describeMissing(tool: MissingTool): string {
  const what = tool.reason === 'absent' ? 'did not run' : 'did not finish';
  if (tool.scan === 'base') {
    return `${tool.name} ${what} in the base scan, so all of its findings may show up as new.`;
  }
  const left = `${tool.skipped} ${tool.skipped === 1 ? 'finding' : 'findings'} of the base scan`;
  return `${tool.name} ${what} in the head scan. ${left} may still be there and can't be called fixed.`;
}

/** Formats a diff for a terminal: what is new, what is fixed, and the totals. */
export function toText(diff: Diff): string {
  const lines: string[] = [];
  for (const [status, sign] of [
    ['new', '+'],
    ['fixed', '-'],
  ] as const) {
    const changes = withStatus(diff, status);
    if (changes.length === 0) continue;
    lines.push(status === 'new' ? 'New' : 'Fixed');
    for (const { finding } of changes) {
      const rule = `${finding.tool}/${finding.ruleId}`;
      const where = printable(place(finding));
      lines.push(`  ${sign} ${finding.severity.padEnd(8)} ${where}  ${printable(rule)}`);
      lines.push(`      ${printable(finding.message)}`);
    }
    lines.push('');
  }
  for (const tool of diff.missingTools) {
    lines.push(`warning: ${printable(describeMissing(tool))}`);
  }
  lines.push(summary(diff));
  return lines.join('\n') + '\n';
}

/** The largest table that toMarkdown writes, to stay within GitHub's comment size. */
const MAX_ROWS = 50;

/** Formats a diff for a pull request comment or a job summary. */
export function toMarkdown(diff: Diff): string {
  const lines = ['### Security scan changes', '', `**${summary(diff)}**`, ''];
  for (const tool of diff.missingTools) {
    lines.push(`> **Incomplete:** ${markdownText(describeMissing(tool))}`, '');
  }
  const added = withStatus(diff, 'new');
  if (added.length > 0) lines.push('#### New', '', ...table(added), '');
  const fixed = withStatus(diff, 'fixed');
  if (fixed.length > 0) {
    lines.push('<details>', `<summary>Fixed (${fixed.length})</summary>`, '');
    lines.push(...table(fixed), '', '</details>', '');
  }
  return lines.join('\n');
}

function table(changes: readonly Change[]): string[] {
  const rows = changes.slice(0, MAX_ROWS).map(({ finding }) => {
    const cells = [
      finding.severity,
      markdownText(`${finding.tool}/${finding.ruleId}`),
      markdownText(place(finding)),
      markdownText(truncate(finding.message, 300)),
    ];
    return `| ${cells.join(' | ')} |`;
  });
  const rest = changes.length - rows.length;
  return [
    '| Severity | Rule | Location | Message |',
    '| --- | --- | --- | --- |',
    ...rows,
    ...(rest > 0 ? ['', `and ${rest} more.`] : []),
  ];
}

/** Formats a diff as JSON for other programs. */
export function toJson(diff: Diff): string {
  const bySeverity = Object.fromEntries(
    SEVERITIES.map((severity) => [
      severity,
      withStatus(diff, 'new').filter((change) => change.finding.severity === severity).length,
    ]),
  ) as Record<Severity, number>;
  const output = {
    formatVersion: 1,
    summary: { ...countByStatus(diff), newBySeverity: bySeverity },
    missingTools: diff.missingTools,
    changes: diff.changes.map(({ status, finding, previous, matchedBy }) => ({
      status,
      tool: finding.tool,
      ruleId: finding.ruleId,
      severity: finding.severity,
      message: finding.message,
      path: finding.path,
      line: finding.line,
      previousPath: previous?.path,
      previousLine: previous?.line,
      matchedBy,
    })),
  };
  return JSON.stringify(output, null, 2) + '\n';
}

/**
 * Escapes text from a report, so that it can't add markup, links, images,
 * mentions or table cells to the comment it ends up in.
 */
function markdownText(text: string): string {
  return (
    printable(text)
      .replace(/[\\`*_{}[\]()|~]/g, '\\$&')
      // GitHub links mentions and issue references after parsing, so escaping
      // doesn't stop it. An invisible gap does.
      .replace(/[@#](?=\w)/g, '$&\u200b')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      // Entities keep the Markdown parser from linking bare addresses.
      .replaceAll('://', '&#58;//')
      .replace(/\bwww\./gi, (match) => `${match.slice(0, 3)}&#46;`)
  );
}

function truncate(text: string, length: number): string {
  if (text.length <= length) return text;
  // Don't cut a character that takes two code units in half.
  return `${text.slice(0, length).replace(/[\ud800-\udbff]$/, '')}…`;
}

/**
 * Puts text from a report on one line, without the control and bidirectional
 * characters that could rewrite a terminal or disguise what is on screen.
 */
export function printable(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '\ufffd');
}
