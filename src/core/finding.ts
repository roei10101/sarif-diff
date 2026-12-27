import type { Severity } from './severity.ts';

/** One result of a scan, reduced to what comparing and displaying it needs. */
export interface Finding {
  tool: string;
  ruleId: string;
  /** Readable rule name, when the tool gives one. */
  ruleName?: string;
  severity: Severity;
  message: string;
  /** Path relative to the scanned root, or an empty string without a location. */
  path: string;
  line?: number;
  column?: number;
  snippet?: string;
  /** `fingerprints` and `partialFingerprints` of the result, merged. */
  fingerprints: Readonly<Record<string, string>>;
  suppressed: boolean;
  /** Which entry of the report's logs this finding was read from. */
  origin: Origin;
  /** What the rule is about, as plain text. */
  help?: string;
  /** Link to the rule's documentation. Always http or https. */
  helpUri?: string;
}

/** The place of a result in the SARIF logs of a report. */
export interface Origin {
  /** Index of the run, counted over all files of the report. */
  run: number;
  /** Index in the "results" of that run. */
  result: number;
}

/** A tool that ran, whether or not it found anything. */
export interface ToolRun {
  name: string;
  version?: string;
  /** False if the tool itself reported that it did not finish. */
  successful: boolean;
}

export interface Report {
  /** One entry per run, in the order of the files. */
  tools: ToolRun[];
  findings: Finding[];
}
