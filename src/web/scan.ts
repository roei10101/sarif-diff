import type { Report } from '../core/finding.ts';
import { mergeReports, parseSarif, SarifError } from '../core/parse.ts';
import { parseRenames, RenamesError } from '../core/renames.ts';

/** One side of the comparison, as loaded by the user. */
export interface Scan {
  /** File names, for display. */
  source: string;
  report: Report;
}

/** Reads the files of one scan. Rejects with a message for the user. */
export async function readScan(files: readonly File[]): Promise<Scan> {
  const reports = await Promise.all(
    files.map(async (file) => parseFile(file.name, await file.text())),
  );
  return { source: files.map((file) => file.name).join(', '), report: mergeReports(reports) };
}

/** The files that were renamed between the scans, as loaded by the user. */
export interface Renames {
  source: string;
  /** New paths by their old path. */
  paths: ReadonlyMap<string, string>;
}

/** Reads the output of `git diff --name-status`. Rejects with a message for the user. */
export async function readRenames(file: File): Promise<Renames> {
  try {
    return { source: file.name, paths: parseRenames(await file.text()) };
  } catch (error) {
    if (error instanceof RenamesError) {
      throw new Error(`${file.name}: ${error.message}`, { cause: error });
    }
    throw error;
  }
}

/** Loads the example scans, which are a separate chunk of the build. */
export async function readExample(): Promise<{ base: Scan; head: Scan }> {
  const { base, head } = await import('./example.ts');
  const scan = (files: Record<string, string>): Scan => ({
    source: Object.keys(files).join(', '),
    report: mergeReports(Object.entries(files).map(([name, text]) => parseFile(name, text))),
  });
  return { base: scan(base), head: scan(head) };
}

function parseFile(name: string, text: string): Report {
  try {
    return parseSarif(text);
  } catch (error) {
    if (error instanceof SarifError) throw new Error(`${name}: ${error.message}`, { cause: error });
    throw error;
  }
}
