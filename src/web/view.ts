import type { Change, Status } from '../core/diff.ts';
import type { Severity } from '../core/severity.ts';

export const GROUPINGS = ['file', 'rule', 'none'] as const;
export type Grouping = (typeof GROUPINGS)[number];

export interface Filter {
  status: Status;
  /** Severities to show. An empty set shows all of them. */
  severities: ReadonlySet<Severity>;
  query: string;
}

export interface Group {
  title: string;
  changes: Change[];
}

/** Keeps the changes that match the filter. Every word of the query has to occur. */
export function filterChanges(changes: readonly Change[], filter: Filter): Change[] {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  return changes.filter(({ status, finding }) => {
    if (status !== filter.status) return false;
    if (filter.severities.size > 0 && !filter.severities.has(finding.severity)) return false;
    if (words.length === 0) return true;
    const text = [finding.path, finding.tool, finding.ruleId, finding.ruleName, finding.message]
      .join('\n')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Groups changes in order of their first appearance, so the most severe group leads. */
export function groupChanges(changes: readonly Change[], grouping: Grouping): Group[] {
  const groups = new Map<string, Change[]>();
  for (const change of changes) {
    const { path, tool, ruleId } = change.finding;
    const title =
      grouping === 'none'
        ? ''
        : grouping === 'file'
          ? path || '(no location)'
          : `${tool}/${ruleId}`;
    const group = groups.get(title);
    if (group === undefined) groups.set(title, [change]);
    else group.push(change);
  }
  return [...groups].map(([title, list]) => ({ title, changes: list }));
}

/** Counts changes per severity, for the filter buttons. */
export function countSeverities(
  changes: readonly Change[],
  status: Status,
): ReadonlyMap<Severity, number> {
  const counts = new Map<Severity, number>();
  for (const change of changes) {
    if (change.status !== status) continue;
    counts.set(change.finding.severity, (counts.get(change.finding.severity) ?? 0) + 1);
  }
  return counts;
}

/** Removes the indentation that all lines share, and blank lines around the code. */
export function dedent(code: string): string {
  const lines = code.replace(/^(?:[ \t]*\r?\n)+|\s+$/g, '').split(/\r?\n/);
  const indents = lines.filter((l) => l.trim() !== '').map((l) => l.search(/\S/));
  const shared = Math.min(...indents);
  return lines.map((line) => line.slice(shared)).join('\n');
}
