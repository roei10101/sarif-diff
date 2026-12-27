import type { Change, MatchedBy } from '../core/diff.ts';
import { place } from '../core/format.ts';
import { dedent } from './view.ts';

const EVIDENCE: Record<MatchedBy, string> = {
  fingerprint: 'The tool gave both findings the same fingerprint.',
  location: 'Same rule, file, line and message.',
  code: 'Same rule and code in the same file.',
  message: 'Same rule and message in the same file, a few lines away.',
  'moved file': 'Same rule, code and message in a file of the same name.',
};

/**
 * Everything about one finding. All text is rendered as text: the report is
 * someone else's data, so none of its markup is interpreted.
 */
export function Details({ change }: { change: Change }) {
  const { finding, previous, matchedBy, status } = change;
  const before = previous && place(previous);
  return (
    <article className="details" aria-label="Finding">
      <p className="meta">
        <span className="dot" data-severity={finding.severity} /> {finding.severity} · {status}
      </p>
      <h2>{finding.message || finding.ruleId}</h2>
      <dl>
        <dt>Rule</dt>
        <dd>
          <code>{finding.ruleId}</code>
          {finding.ruleName && ` ${finding.ruleName}`}
        </dd>
        <dt>Tool</dt>
        <dd>{finding.tool}</dd>
        <dt>Location</dt>
        <dd>
          <code>{place(finding)}</code>
          {before && before !== place(finding) && (
            <>
              {' '}
              was <code>{before}</code>
            </>
          )}
        </dd>
        {matchedBy && (
          <>
            <dt>Matched by</dt>
            <dd>{EVIDENCE[matchedBy]}</dd>
          </>
        )}
      </dl>
      {finding.snippet && (
        <pre tabIndex={0} aria-label="Code">
          <code>{dedent(finding.snippet)}</code>
        </pre>
      )}
      {finding.help && <p className="help">{finding.help}</p>}
      {finding.helpUri && (
        <a href={finding.helpUri} target="_blank" rel="noopener noreferrer">
          About this rule
        </a>
      )}
    </article>
  );
}
