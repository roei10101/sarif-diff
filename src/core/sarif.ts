import type { Diff, Status } from './diff.ts';
import { array, get, isObject, type Json } from './json.ts';

/** The states of SARIF's "baselineState" that a result of the newer scan can have. */
type BaselineState = 'new' | 'unchanged' | 'updated';

const STATES: Readonly<Record<Exclude<Status, 'fixed'>, BaselineState>> = {
  new: 'new',
  unchanged: 'unchanged',
  // Still there, but no longer active.
  suppressed: 'updated',
};

/**
 * Writes the newer scan as SARIF, with the outcome of the comparison in the
 * "baselineState" of its results. Several logs become one with all their runs.
 *
 * Fixed findings are left out. SARIF would call them "absent", but a viewer
 * that ignores the property would show them as open problems.
 */
export function toSarif(diff: Diff, logs: readonly Json[]): string {
  const states = new Map<string, BaselineState>();
  for (const { status, finding } of diff.changes) {
    if (status === 'fixed') continue;
    states.set(key(finding.origin.run, finding.origin.result), STATES[status]);
  }

  const runs = logs
    .flatMap((log) => array(log, 'runs'))
    .map((run, runIndex) => {
      // Also keeps "results: null", which says that the tool failed.
      if (!isObject(run) || !Array.isArray(run.results)) return run;
      const results = array(run, 'results').flatMap((result, resultIndex) => {
        // Left over from an earlier comparison: not part of this scan.
        if (get(result, 'baselineState') === 'absent') return [];
        return [withState(result, states.get(key(runIndex, resultIndex)))];
      });
      return { ...run, results };
    });

  // Runs may refer to these by GUID, so they have to come along.
  const external = logs.flatMap((log) => array(log, 'inlineExternalProperties'));
  const log = {
    ...logs[0],
    runs,
    ...(external.length > 0 && { inlineExternalProperties: external }),
  };
  return JSON.stringify(log, null, 2) + '\n';
}

/** Sets the state of a result, or removes one that refers to another baseline. */
function withState(result: unknown, state: BaselineState | undefined): unknown {
  if (!isObject(result)) return result;
  const labelled: Record<string, unknown> = { ...result };
  delete labelled.baselineState;
  if (state !== undefined) labelled.baselineState = state;
  return labelled;
}

function key(run: number, result: number): string {
  return `${run}/${result}`;
}
