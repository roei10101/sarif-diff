import { useDeferredValue, useMemo, useState } from 'react';
import type { Change, Diff, Status } from '../core/diff.ts';
import { countByStatus, describeMissing, toMarkdown } from '../core/format.ts';
import { SEVERITIES, type Severity } from '../core/severity.ts';
import { ChangeList } from './ChangeList.tsx';
import { Details } from './Details.tsx';
import { countSeverities, filterChanges, GROUPINGS, type Grouping } from './view.ts';

const STATUSES: readonly Status[] = ['new', 'fixed', 'unchanged', 'suppressed'];

export function Results({ diff }: { diff: Diff }) {
  const [status, setStatus] = useState<Status>('new');
  const [severities, setSeverities] = useState<ReadonlySet<Severity>>(new Set());
  const [query, setQuery] = useState('');
  const [grouping, setGrouping] = useState<Grouping>('file');
  const [selected, setSelected] = useState<Change>();
  // Typing stays responsive while a long list catches up.
  const deferredQuery = useDeferredValue(query);

  const counts = useMemo(() => countByStatus(diff), [diff]);
  const severityCounts = useMemo(() => countSeverities(diff.changes, status), [diff, status]);
  const visible = useMemo(
    () => filterChanges(diff.changes, { status, severities, query: deferredQuery }),
    [diff, status, severities, deferredQuery],
  );
  const shown = selected && visible.includes(selected) ? selected : visible[0];

  const toggleSeverity = (severity: Severity) => {
    const next = new Set(severities);
    if (!next.delete(severity)) next.add(severity);
    setSeverities(next);
  };

  return (
    <>
      {diff.missingTools.map((tool) => (
        <p key={`${tool.scan} ${tool.name}`} className="warning" role="note">
          {describeMissing(tool)}
        </p>
      ))}
      <div className="tabs" role="group" aria-label="Status">
        {STATUSES.filter((name) => name !== 'suppressed' || counts.suppressed > 0).map((name) => (
          <button
            key={name}
            type="button"
            className="tab"
            data-status={name}
            aria-pressed={status === name}
            onClick={() => {
              setStatus(name);
              setSeverities(new Set());
            }}
          >
            <span className="count">{counts[name].toLocaleString('en')}</span> {name}
          </button>
        ))}
      </div>
      <div className="filters">
        <input
          type="search"
          placeholder="Search file, rule or message"
          aria-label="Search file, rule or message"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        <div className="chips" role="group" aria-label="Severity">
          {SEVERITIES.filter((severity) => severityCounts.has(severity)).map((severity) => (
            <button
              key={severity}
              type="button"
              className="chip"
              aria-pressed={severities.has(severity)}
              onClick={() => {
                toggleSeverity(severity);
              }}
            >
              <span className="dot" data-severity={severity} /> {severity}{' '}
              {severityCounts.get(severity)}
            </button>
          ))}
        </div>
        <label className="grouping">
          Group by{' '}
          <select
            value={grouping}
            onChange={(event) => {
              setGrouping(event.target.value as Grouping);
            }}
          >
            {GROUPINGS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <CopyButton diff={diff} />
      </div>
      {visible.length === 0 ? (
        <p className="empty">
          {counts[status] === 0 ? `No ${status} findings.` : 'No finding matches the filter.'}
        </p>
      ) : (
        <div className="split">
          <ChangeList
            // Starts at the first page again whenever the list is a different one.
            key={`${status} ${grouping} ${deferredQuery} ${[...severities].join()}`}
            changes={visible}
            grouping={grouping}
            selected={shown}
            onSelect={setSelected}
          />
          {shown && <Details change={shown} />}
        </div>
      )}
    </>
  );
}

function CopyButton({ diff }: { diff: Diff }) {
  const [result, setResult] = useState<'copied' | 'failed'>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toMarkdown(diff));
      setResult('copied');
    } catch {
      setResult('failed');
    }
  };
  const label = { copied: 'Copied', failed: 'Copying was blocked' };
  return (
    <button type="button" onClick={() => void copy()}>
      <span aria-live="polite">{result ? label[result] : 'Copy as Markdown'}</span>
    </button>
  );
}
