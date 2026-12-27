import type { Finding, Report } from './finding.ts';

/** Builds a finding for a test, with only the properties the test is about. */
export function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    tool: 'scanner',
    ruleId: 'R1',
    severity: 'medium',
    message: 'A problem',
    path: 'src/app.ts',
    line: 10,
    fingerprints: {},
    suppressed: false,
    origin: { run: 0, result: 0 },
    ...overrides,
  };
}

/** Builds a report whose tools all finished. */
export function report(...findings: Finding[]): Report {
  const names = new Set(['scanner', ...findings.map((f) => f.tool)]);
  return { tools: [...names].map((name) => ({ name, successful: true })), findings };
}
