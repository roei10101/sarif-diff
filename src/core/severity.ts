/** Severities from most to least severe. */
export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;

export type Severity = (typeof SEVERITIES)[number];

export function isSeverity(value: string): value is Severity {
  return (SEVERITIES as readonly string[]).includes(value);
}

/** Reports whether severity is as severe as threshold, or more. */
export function atLeast(severity: Severity, threshold: Severity): boolean {
  return SEVERITIES.indexOf(severity) <= SEVERITIES.indexOf(threshold);
}

/** Orders the most severe first. */
export function compareSeverity(a: Severity, b: Severity): number {
  return SEVERITIES.indexOf(a) - SEVERITIES.indexOf(b);
}

/**
 * Maps the `security-severity` rule property to a severity, using the CVSS
 * bands that GitHub code scanning uses too. Returns undefined for anything
 * that isn't a score in (0, 10], so that the caller falls back to the level.
 */
export function fromScore(score: unknown): Severity | undefined {
  const value =
    typeof score === 'number' ? score : typeof score === 'string' ? Number.parseFloat(score) : NaN;
  if (!(value > 0 && value <= 10)) return undefined;
  if (value >= 9) return 'critical';
  if (value >= 7) return 'high';
  if (value >= 4) return 'medium';
  return 'low';
}

/** Maps a SARIF level. An unknown level counts as the format's default, "warning". */
export function fromLevel(level: string | undefined): Severity {
  switch (level) {
    case 'error':
      return 'high';
    case 'note':
      return 'low';
    case 'none':
      return 'info';
    default:
      return 'medium';
  }
}
