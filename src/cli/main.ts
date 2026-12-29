import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_MAX_DRIFT, diffReports, type Diff } from '../core/diff.ts';
import { printable, toJson, toMarkdown, toText, withStatus } from '../core/format.ts';
import type { Json } from '../core/json.ts';
import { mergeReports, parseLog, readLog, relativeTo, SarifError } from '../core/parse.ts';
import { parseRenames, RenamesError } from '../core/renames.ts';
import { findRoots } from '../core/roots.ts';
import { toSarif } from '../core/sarif.ts';
import { atLeast, isSeverity, SEVERITIES, type Severity } from '../core/severity.ts';

const USAGE = `Usage: sarif-diff [options] <base> <head>

Compares two scans of the same code. <base> is the older one. Each is a SARIF
2.1.0 file, or a directory whose *.sarif files are read together.

Options:
  --fail-on <severity>    exit with 1 if a new finding is at least this severe:
                          ${SEVERITIES.join(', ')}
  --format <format>       text, markdown, json or sarif (default: text);
                          sarif is the head scan with a baselineState per result
  --output <file>         write the report to a file instead of standard output
  --root <dir>            make absolute paths below this directory relative, for
                          tools such as Ruff and ESLint; can be repeated, once
                          per checkout
  --renames <file>        follow findings into renamed files; <file> is the
                          output of "git diff --name-status -M <base> <head>"
  --max-drift <lines>     how far a finding that has neither a fingerprint nor a
                          code snippet may move (default: ${DEFAULT_MAX_DRIFT})
  --allow-missing-tools   don't exit with 2 if a tool of the base scan is missing
                          from the head scan or failed there
  --version               print the version
  --help                  print this help

Exit status:
  0  no new finding reaches --fail-on, or --fail-on is not set
  1  a new finding reaches --fail-on
  2  wrong usage, unreadable input, or a head scan that is incomplete
`;

/** Formats a comparison. The logs are those of the head scan. */
type Format = (diff: Diff, head: readonly Json[]) => string;

const FORMATS = {
  text: toText,
  markdown: toMarkdown,
  json: toJson,
  sarif: toSarif,
} satisfies Record<string, Format>;

export interface Output {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/** A mistake by the user or in an input file, reported without a stack trace. */
class UserError extends Error {}

/** Runs the command and returns its exit status. */
export function main(args: string[], version: string, output: Output): number {
  try {
    return run(args, version, output);
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    output.stderr(`sarif-diff: ${error.message}\n`);
    return 2;
  }
}

function run(args: string[], version: string, output: Output): number {
  const { values, positionals } = parse(args);
  if (values.help) {
    output.stdout(USAGE);
    return 0;
  }
  if (values.version) {
    output.stdout(`sarif-diff ${version}\n`);
    return 0;
  }

  const [base, head] = positionals;
  if (base === undefined || head === undefined || positionals.length > 2) {
    throw new UserError('expected two arguments, <base> and <head>. See --help.');
  }
  const failOn = severityOption(values['fail-on']);
  const format = formatOption(values.format);
  const maxDrift = lineOption(values['max-drift']);
  const renames = values.renames === undefined ? undefined : readFile(values.renames, parseRenames);

  const baseLogs = readLogs(base);
  const headLogs = readLogs(head);
  const baseReport = relativeTo(mergeReports(baseLogs.map(readLog)), values.root);
  const headReport = relativeTo(mergeReports(headLogs.map(readLog)), values.root);
  const roots = findRoots(baseReport, headReport);
  if (roots !== undefined) {
    const found = printable(`"${roots.base}" and "${roots.head}"`);
    output.stderr(`sarif-diff: the scans ran in ${found}, pass both with --root\n`);
  }
  const diff = diffReports(baseReport, headReport, {
    maxDrift,
    ...(renames && { renames }),
  });
  const report = format(diff, headLogs);
  if (values.output === undefined) output.stdout(report);
  else writeReport(values.output, report);

  // A new finding is a definite answer, so it wins over an incomplete scan.
  if (failOn !== undefined && hasNew(diff, failOn)) return 1;
  if (!values['allow-missing-tools'] && diff.missingTools.some((tool) => tool.scan === 'head')) {
    output.stderr('sarif-diff: the head scan is incomplete, see the report\n');
    return 2;
  }
  return 0;
}

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        'fail-on': { type: 'string' },
        format: { type: 'string', default: 'text' },
        output: { type: 'string' },
        root: { type: 'string', multiple: true, default: [] },
        renames: { type: 'string' },
        'max-drift': { type: 'string', default: String(DEFAULT_MAX_DRIFT) },
        'allow-missing-tools': { type: 'boolean', default: false },
        version: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    throw new UserError(`${messageOf(error)} See --help.`);
  }
}

function severityOption(value: string | undefined): Severity | undefined {
  if (value === undefined || isSeverity(value)) return value;
  throw new UserError(`--fail-on must be one of ${SEVERITIES.join(', ')}, not "${value}"`);
}

function formatOption(value: string): Format {
  if (Object.hasOwn(FORMATS, value)) return FORMATS[value as keyof typeof FORMATS];
  throw new UserError(`--format must be text, markdown, json or sarif, not "${value}"`);
}

function lineOption(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  throw new UserError(`--max-drift must be a number of lines, not "${value}"`);
}

function hasNew(diff: Diff, threshold: Severity): boolean {
  return withStatus(diff, 'new').some(({ finding }) => atLeast(finding.severity, threshold));
}

function readLogs(path: string): Json[] {
  let files = [path];
  try {
    if (statSync(path).isDirectory()) {
      files = readdirSync(path)
        .filter((name) => name.endsWith('.sarif'))
        .sort()
        .map((name) => join(path, name));
    }
  } catch (error) {
    throw new UserError(messageOf(error));
  }
  // An empty directory would otherwise pass as a scan that found nothing.
  if (files.length === 0) throw new UserError(`${path}: no .sarif files in this directory`);
  return files.map((file) => readFile(file, parseLog));
}

function readFile<T>(path: string, parse: (text: string) => T): T {
  try {
    return parse(readFileSync(path, 'utf8'));
  } catch (error) {
    if (error instanceof SarifError || error instanceof RenamesError || isSystemError(error)) {
      throw new UserError(`${path}: ${error.message}`);
    }
    throw error;
  }
}

function writeReport(path: string, report: string): void {
  try {
    writeFileSync(path, report);
  } catch (error) {
    throw new UserError(messageOf(error));
  }
}

function isSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
