import type { Finding, Report } from './finding.ts';
import { pairClosest } from './pairing.ts';
import { compareSeverity } from './severity.ts';

/** How a finding was recognised in both scans, from the strongest evidence to the weakest. */
export type MatchedBy = 'fingerprint' | 'location' | 'code' | 'message' | 'moved file';

export type Status = 'new' | 'fixed' | 'unchanged' | 'suppressed';

export interface Change {
  status: Status;
  /** The finding as the newer scan reports it, or the older one if it is fixed. */
  finding: Finding;
  /** The finding in the older scan, when it was recognised there. */
  previous?: Finding;
  matchedBy?: MatchedBy;
}

/** A tool whose results can't be compared, because one of the scans lacks them. */
export interface MissingTool {
  name: string;
  scan: 'base' | 'head';
  reason: 'absent' | 'failed';
  /** Findings of the base scan that were left out of the comparison. */
  skipped: number;
}

export interface Diff {
  changes: Change[];
  missingTools: MissingTool[];
}

export interface DiffOptions {
  /**
   * How many lines a finding may move within its file when only its message
   * identifies it. Further away, it counts as a different finding.
   */
  maxDrift?: number;
  /** New paths of files that were renamed since the base scan, by their old path. */
  renames?: ReadonlyMap<string, string>;
}

export const DEFAULT_MAX_DRIFT = 100;

/** Compares two scans of the same code, "base" being the older one. */
export function diffReports(base: Report, head: Report, options: DiffOptions = {}): Diff {
  const maxDrift = options.maxDrift ?? DEFAULT_MAX_DRIFT;
  const renames = options.renames ?? new Map<string, string>();
  const missingTools = findMissingTools(base, head);
  // Without a complete newer run, a finding that is gone may be anything but fixed.
  const incomplete = new Set(missingTools.filter((t) => t.scan === 'head').map((t) => t.name));

  const headGroups = groupByKeys(head.findings, ruleKey);
  const baseGroups = groupByKeys(base.findings, ruleKey);
  const changes: Change[] = [];

  for (const key of new Set([...headGroups.keys(), ...baseGroups.keys()])) {
    const after = headGroups.get(key) ?? [];
    const before = baseGroups.get(key) ?? [];
    const matches = matchFindings(before, after, maxDrift, renames);

    for (const finding of after) {
      const change = describe(finding, matches.get(finding));
      if (change !== undefined) changes.push(change);
    }
    const matched = new Set([...matches.values()].map((match) => match.previous));
    for (const finding of before) {
      if (!matched.has(finding) && !finding.suppressed && !incomplete.has(finding.tool)) {
        changes.push({ status: 'fixed', finding });
      }
    }
  }
  return { changes: changes.sort(compareChanges), missingTools };
}

function describe(finding: Finding, match: Match | undefined): Change | undefined {
  const wasActive = match !== undefined && !match.previous.suppressed;
  // Suppressed before as well, or from the start: nobody has to look at it.
  if (finding.suppressed && !wasActive) return undefined;
  return {
    // A finding whose suppression was lifted needs attention like a new one.
    status: finding.suppressed ? 'suppressed' : wasActive ? 'unchanged' : 'new',
    finding,
    ...match,
  };
}

function findMissingTools(base: Report, head: Report): MissingTool[] {
  const missing: MissingTool[] = [];
  for (const name of new Set([...base.tools, ...head.tools].map((tool) => tool.name))) {
    for (const [scan, report] of [
      ['base', base],
      ['head', head],
    ] as const) {
      const runs = report.tools.filter((tool) => tool.name === name);
      if (runs.length > 0 && runs.every((run) => run.successful)) continue;
      const skipped =
        scan === 'head' ? base.findings.filter((f) => f.tool === name && !f.suppressed).length : 0;
      missing.push({ name, scan, reason: runs.length === 0 ? 'absent' : 'failed', skipped });
    }
  }
  return missing;
}

interface Match {
  previous: Finding;
  matchedBy: MatchedBy;
}

/** Lists the keys of a finding. The path is the one its file has in the newer scan. */
type KeysOf = (finding: Finding, path: string) => string[];

/**
 * Pairs the findings of one rule, each at most once. Every pass uses weaker
 * evidence than the one before it and only sees what is still unpaired.
 */
function matchFindings(
  before: readonly Finding[],
  after: readonly Finding[],
  maxDrift: number,
  renames: ReadonlyMap<string, string>,
): Map<Finding, Match> {
  const matches = new Map<Finding, Match>();
  const taken = new Set<Finding>();

  const pass = (matchedBy: MatchedBy, keysOf: KeysOf, limit = Infinity) => {
    const candidates = groupByKeys(
      before.filter((f) => !taken.has(f)),
      (f) => keysOf(f, renames.get(f.path) ?? f.path),
    );
    const open = groupByKeys(
      after.filter((f) => !matches.has(f)),
      (f) => keysOf(f, f.path),
    );
    for (const [key, findings] of open) {
      // One finding can be listed under several keys, so check again.
      const older = (candidates.get(key) ?? []).filter((f) => !taken.has(f));
      const newer = findings.filter((f) => !matches.has(f));
      for (const [previous, finding] of pairClosest(older, newer, (f) => f.line ?? 0, limit)) {
        matches.set(finding, { previous, matchedBy });
        taken.add(previous);
      }
    }
  };

  const prints = (f: Finding) => Object.entries(f.fingerprints).map((entry) => key(...entry));
  pass('fingerprint', (f, path) => prints(f).map((print) => key(path, print)));
  pass('fingerprint', prints);

  // Where the tool fingerprints this rule in both scans, its verdict is final:
  // a finding without a counterpart is a different one, however similar it looks.
  const older = new Set(before.flatMap((f) => Object.keys(f.fingerprints)));
  const settled = new Set(
    after.flatMap((f) => Object.keys(f.fingerprints)).filter((name) => older.has(name)),
  );
  const weak =
    (keyOf: (f: Finding, path: string) => string | undefined): KeysOf =>
    (f, path) => {
      if (Object.keys(f.fingerprints).some((name) => settled.has(name))) return [];
      const found = keyOf(f, path);
      return found === undefined ? [] : [found];
    };
  const sameMessage = weak((f, path) => key(path, f.message));
  pass('location', sameMessage, 0);
  pass(
    'code',
    weak((f, path) => (hasCode(f) ? key(path, code(f)) : undefined)),
  );
  pass('message', sameMessage, maxDrift);
  pass(
    'moved file',
    weak((f, path) => (hasCode(f) ? key(fileName(path), code(f), f.message) : undefined)),
  );
  return matches;
}

function compareChanges(a: Change, b: Change): number {
  return (
    compareSeverity(a.finding.severity, b.finding.severity) ||
    compareText(a.finding.path, b.finding.path) ||
    (a.finding.line ?? 0) - (b.finding.line ?? 0) ||
    compareText(a.finding.ruleId, b.finding.ruleId)
  );
}

/** Compares by code unit, so that the order doesn't depend on the machine's locale. */
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const ruleKey = (f: Finding) => [key(f.tool, f.ruleId)];
const code = (f: Finding) => (f.snippet ?? '').replace(/\s+/g, ' ').trim();
const hasCode = (f: Finding) => code(f) !== '';
const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** Joins parts without letting ("a", "b c") and ("a b", "c") collide. */
function key(...parts: string[]): string {
  return JSON.stringify(parts);
}

function groupByKeys(
  findings: readonly Finding[],
  keysOf: (f: Finding) => string[],
): Map<string, Finding[]> {
  const groups = new Map<string, Finding[]>();
  for (const finding of findings) {
    for (const key of keysOf(finding)) {
      const group = groups.get(key);
      if (group === undefined) groups.set(key, [finding]);
      else group.push(finding);
    }
  }
  return groups;
}
