import { useMemo, useState, type KeyboardEvent } from 'react';
import type { Change } from '../core/diff.ts';
import { groupChanges, type Grouping } from './view.ts';

/** Rows added at a time. Rendering tens of thousands at once would block the page. */
const PAGE = 200;

interface Props {
  changes: readonly Change[];
  grouping: Grouping;
  selected: Change | undefined;
  onSelect: (change: Change) => void;
}

export function ChangeList({ changes, grouping, selected, onSelect }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const groups = useMemo(
    () => groupChanges(changes, grouping).map((group, id) => ({ ...group, id })),
    [changes, grouping],
  );

  // Rows count across groups, so a group may be cut or left out entirely.
  const pages: typeof groups = [];
  let room = limit;
  for (const group of groups) {
    if (room <= 0) break;
    pages.push({ ...group, changes: group.changes.slice(0, room) });
    room -= group.changes.length;
  }

  return (
    <div className="list" onKeyDown={moveFocus}>
      {pages.map((group) => (
        <section key={group.id} aria-label={group.title || 'Findings'}>
          {group.title && (
            <h2>
              {group.title} <span>{groups[group.id]?.changes.length}</span>
            </h2>
          )}
          <ul>
            {group.changes.map((change, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="row"
                  aria-current={change === selected}
                  onClick={() => {
                    onSelect(change);
                  }}
                >
                  <Row change={change} grouping={grouping} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {changes.length > limit && (
        <button
          type="button"
          className="more"
          onClick={() => {
            setLimit(limit + PAGE);
          }}
        >
          Show {Math.min(PAGE, changes.length - limit)} more of{' '}
          {(changes.length - limit).toLocaleString('en')}
        </button>
      )}
    </div>
  );
}

function Row({ change: { finding }, grouping }: { change: Change; grouping: Grouping }) {
  const line = finding.line === undefined ? '' : `:${finding.line}`;
  return (
    <>
      <span className="dot" data-severity={finding.severity} />
      <span className="severity">{finding.severity}</span>
      <span className="message">{finding.message}</span>
      <span className="where">
        {grouping !== 'rule' && <span>{finding.ruleId}</span>}
        <span>
          {grouping === 'file' ? line && `line ${finding.line ?? ''}` : finding.path + line}
        </span>
      </span>
    </>
  );
}

/** Lets the arrow keys move between rows. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step === undefined) return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('.row')];
  const next = rows[rows.indexOf(document.activeElement as HTMLElement) + step];
  if (next === undefined) return;
  event.preventDefault();
  next.focus();
}
