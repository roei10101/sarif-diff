import type { Report } from './finding.ts';

/** The directory that each scan ran in. */
export interface Roots {
  base: string;
  head: string;
}

/**
 * Looks for the directories to strip when two scans of different checkouts
 * have absolute paths. Of all pairs of parent directories, it takes the one
 * below which the scans have the most files in common.
 *
 * Returns undefined if there is nothing to gain: a scan without absolute
 * paths, the same checkout twice, or no file in common.
 */
export function findRoots(base: Report, head: Report): Roots | undefined {
  const before = absolutePaths(base);
  const after = absolutePaths(head);
  const afterRoots = parents(after).map((root) => ({ root, files: new Set(below(after, root)) }));

  let best: Roots | undefined;
  let most = countShared(before, new Set(after));
  // The shortest roots come first and win a tie, which keeps as much of the
  // path as possible: "src/a.ts" says more than "a.ts".
  for (const root of parents(before)) {
    const files = below(before, root);
    for (const candidate of afterRoots) {
      const shared = countShared(files, candidate.files);
      if (shared > most) {
        most = shared;
        best = { base: root, head: candidate.root };
      }
    }
  }
  return best;
}

function absolutePaths(report: Report): string[] {
  const paths = new Set(report.findings.map((finding) => finding.path));
  return [...paths].filter((path) => /^(?:\/|[A-Za-z]:\/)/.test(path));
}

/** Directories that contain all of the paths, from the top down, with a trailing slash. */
function parents(paths: readonly string[]): string[] {
  const [first = '', ...others] = paths;
  const roots: string[] = [];
  for (let end = first.indexOf('/'); end !== -1; end = first.indexOf('/', end + 1)) {
    const root = first.slice(0, end + 1);
    if (!others.every((path) => path.startsWith(root))) break;
    roots.push(root);
  }
  return roots;
}

function below(paths: readonly string[], root: string): string[] {
  return paths.map((path) => path.slice(root.length));
}

function countShared(paths: readonly string[], others: ReadonlySet<string>): number {
  return paths.filter((path) => others.has(path)).length;
}
