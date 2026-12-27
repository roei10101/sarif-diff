import type { Finding, Report, ToolRun } from './finding.ts';
import { array, get, index, isObject, object, string, type Json } from './json.ts';
import { fromLevel, fromScore } from './severity.ts';

/** The file is not a SARIF 2.1.0 log. The message is meant for the user. */
export class SarifError extends Error {
  override name = 'SarifError';
}

/** Parses the text of a SARIF 2.1.0 file. */
export function parseSarif(text: string): Report {
  return readLog(parseLog(text));
}

/** Parses the text of a SARIF 2.1.0 file without interpreting its runs. */
export function parseLog(text: string): Json {
  let log: unknown;
  try {
    // Some Windows tools write a byte order mark, which JSON.parse rejects.
    log = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new SarifError('not valid JSON');
  }

  const version = get(log, 'version');
  if (!isObject(log) || !Array.isArray(get(log, 'runs'))) {
    throw new SarifError('not a SARIF file: it has no "runs"');
  }
  if (version !== '2.1.0') {
    const found = typeof version === 'string' ? `version ${version}` : 'no version';
    throw new SarifError(`only SARIF 2.1.0 is supported, this file has ${found}`);
  }

  return log;
}

/** Reads the tools and findings of a log that parseLog accepted. */
export function readLog(log: Json): Report {
  return mergeReports(array(log, 'runs').map(parseRun));
}

/** Combines several reports of the same code, such as one file per tool. */
export function mergeReports(reports: readonly Report[]): Report {
  const tools: ToolRun[] = [];
  const findings: Finding[] = [];
  for (const report of reports) {
    // Every run has one tool, so this is the number of runs before the report.
    const offset = tools.length;
    for (const finding of report.findings) {
      const { run, result } = finding.origin;
      findings.push({ ...finding, origin: { run: run + offset, result } });
    }
    tools.push(...report.tools);
  }
  return { tools, findings };
}

/**
 * Makes absolute paths below one of the roots relative to it. Tools that write
 * absolute paths would otherwise share no path between two checkouts.
 */
export function relativeTo(report: Report, roots: readonly string[]): Report {
  const prefixes = roots
    .map((root) => root.replaceAll('\\', '/').replace(/\/*$/, '/'))
    .sort((a, b) => b.length - a.length);
  const findings = report.findings.map((finding) => {
    const prefix = prefixes.find((candidate) => finding.path.startsWith(candidate));
    return prefix === undefined ? finding : { ...finding, path: finding.path.slice(prefix.length) };
  });
  return { ...report, findings };
}

function parseRun(run: unknown): Report {
  const driver = object(object(run, 'tool'), 'driver');
  const version = string(driver, 'semanticVersion') ?? string(driver, 'version');
  const failed = array(run, 'invocations').some((i) => get(i, 'executionSuccessful') === false);
  const tool: ToolRun = {
    name: string(driver, 'name') ?? 'unknown tool',
    ...(version !== undefined && { version }),
    // "results" is absent or null when the tool stopped before it had any.
    successful: !failed && Array.isArray(get(run, 'results')),
  };
  const rules = new RuleIndex(run);
  const findings = array(run, 'results').flatMap((result, position) =>
    isFinding(result)
      ? [{ ...parseResult(run, tool.name, rules, result), origin: { run: 0, result: position } }]
      : [],
  );
  return { tools: [tool], findings };
}

/**
 * Leaves out results that don't describe a problem in the scanned code:
 * passed checks, and results that an earlier comparison marked as gone.
 */
function isFinding(result: unknown): boolean {
  const kind = string(result, 'kind') ?? 'fail';
  return ['fail', 'review', 'open'].includes(kind) && get(result, 'baselineState') !== 'absent';
}

function parseResult(
  run: unknown,
  tool: string,
  rules: RuleIndex,
  result: unknown,
): Omit<Finding, 'origin'> {
  const rule = rules.find(result);
  const physical = object(array(result, 'locations')[0], 'physicalLocation');
  const region = object(physical, 'region');

  const ruleId =
    string(result, 'ruleId') ?? string(object(result, 'rule'), 'id') ?? string(rule, 'id');
  const ruleName = string(object(rule, 'shortDescription'), 'text') ?? string(rule, 'name');
  const line = index(region, 'startLine');
  const column = index(region, 'startColumn');
  const snippet = string(object(region, 'snippet'), 'text');
  const help =
    string(object(rule, 'help'), 'text') ?? string(object(rule, 'fullDescription'), 'text');
  const helpUri = webUrl(string(rule, 'helpUri'));

  return {
    tool,
    ruleId: ruleId ?? 'unknown rule',
    ...(ruleName !== undefined && { ruleName }),
    severity:
      fromScore(get(object(rule, 'properties'), 'security-severity')) ??
      fromLevel(string(result, 'level') ?? string(object(rule, 'defaultConfiguration'), 'level')),
    message: messageText(run, rule, object(result, 'message')),
    path: resolvePath(run, object(physical, 'artifactLocation')),
    ...(line !== undefined && { line }),
    ...(column !== undefined && { column }),
    ...(snippet !== undefined && { snippet }),
    fingerprints: {
      ...strings(object(result, 'partialFingerprints')),
      ...strings(object(result, 'fingerprints')),
    },
    suppressed: isSuppressed(array(result, 'suppressions')),
    ...(help !== undefined && { help }),
    ...(helpUri !== undefined && { helpUri }),
  };
}

/** Finds the metadata of a result's rule, in the tool itself or in one of its plugins. */
class RuleIndex {
  readonly #driver: readonly unknown[];
  readonly #extensions: readonly (readonly unknown[])[];
  readonly #byId = new Map<string, unknown>();

  constructor(run: unknown) {
    const tool = object(run, 'tool');
    this.#driver = array(object(tool, 'driver'), 'rules');
    this.#extensions = array(tool, 'extensions').map((extension) => array(extension, 'rules'));
    for (const rule of [this.#driver, ...this.#extensions].flat()) {
      const id = string(rule, 'id');
      if (id !== undefined && !this.#byId.has(id)) this.#byId.set(id, rule);
    }
  }

  find(result: unknown): Json {
    const reference = object(result, 'rule');
    const extension = index(object(reference, 'toolComponent'), 'index');
    const rules = extension === undefined ? this.#driver : (this.#extensions[extension] ?? []);
    const position = index(result, 'ruleIndex') ?? index(reference, 'index');
    const indexed = position === undefined ? undefined : rules[position];
    if (isObject(indexed)) return indexed;

    // A hierarchical ID such as "CA1000/1" is described by the rule "CA1000".
    let id = string(result, 'ruleId') ?? string(reference, 'id') ?? '';
    while (id !== '') {
      const rule = this.#byId.get(id);
      if (isObject(rule)) return rule;
      id = id.slice(0, Math.max(0, id.lastIndexOf('/')));
    }
    return {};
  }
}

function messageText(run: unknown, rule: Json, message: Json): string {
  const id = string(message, 'id');
  let text = string(message, 'text');
  if (text === undefined && id !== undefined) {
    const shared = object(object(object(run, 'tool'), 'driver'), 'globalMessageStrings');
    text =
      string(object(object(rule, 'messageStrings'), id), 'text') ??
      string(object(shared, id), 'text');
  }
  if (text === undefined) return string(object(rule, 'shortDescription'), 'text') ?? '';

  const values = array(message, 'arguments');
  return (
    text
      .replace(/\{\{|\}\}|\{(\d+)\}/g, (match, position?: string) => {
        if (position === undefined) return match.charAt(0);
        const value = values[Number(position)];
        return typeof value === 'string' ? value : match;
      })
      // Embedded links, "[text](1)", point at a related location: keep the text.
      .replace(/(?<!\\)\[((?:\\.|[^\\[\]])+)\]\([^()\s]*\)/g, '$1')
      .replace(/\\([\\[\]])/g, '$1')
  );
}

function resolvePath(run: unknown, location: Json): string {
  const position = index(location, 'index');
  const artifact =
    position === undefined ? {} : object(array(run, 'artifacts')[position], 'location');
  const uri = string(location, 'uri') ?? string(artifact, 'uri');
  if (uri === undefined) return '';

  let path = uri;
  for (const root of scanRoots(run)) {
    if (path.startsWith(root)) {
      path = path.slice(root.length);
      break;
    }
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    // Not percent-encoded after all: some tools write plain file names here.
  }
  return path
    .replace(/^file:\/\/(?:localhost)?(?:\/(?=[A-Za-z]:))?/, '')
    .replaceAll('\\', '/')
    .replace(/^(?:\.\/)+/, '');
}

/** Absolute URIs that the run declares as base directories, longest first. */
function scanRoots(run: unknown): string[] {
  const bases = Object.values(object(run, 'originalUriBaseIds'))
    .map((base) => string(base, 'uri'))
    .filter((uri) => uri?.endsWith('/') === true && uri !== '/' && uri !== 'file:///');
  return (bases as string[]).sort((a, b) => b.length - a.length);
}

/**
 * A result counts as suppressed only if nobody still has to approve the
 * suppression, and nobody turned it down (SARIF 2.1.0, "suppressions").
 */
function isSuppressed(suppressions: readonly unknown[]): boolean {
  return (
    suppressions.length > 0 &&
    suppressions.every((s) => (string(s, 'status') ?? 'accepted') === 'accepted')
  );
}

function strings(values: Json): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '',
    ),
  );
}

/** Drops links that would run script or open a local file when clicked. */
function webUrl(value: string | undefined): string | undefined {
  return value !== undefined && /^https?:\/\//i.test(value) ? value : undefined;
}
