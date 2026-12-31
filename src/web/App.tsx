import { useEffect, useMemo, useState } from 'react';
import { diffReports } from '../core/diff.ts';
import { relativeTo } from '../core/parse.ts';
import { reverseRenames, suggestsRenames } from '../core/renames.ts';
import { findRoots } from '../core/roots.ts';
import { DropZone } from './DropZone.tsx';
import { RenamesNotice } from './RenamesNotice.tsx';
import { Results } from './Results.tsx';
import { readExample, type Renames, type Scan } from './scan.ts';
import { useTheme } from './theme.ts';

export function App() {
  const [base, setBase] = useState<Scan>();
  const [head, setHead] = useState<Scan>();
  const [relative, setRelative] = useState(false);
  const [renames, setRenames] = useState<Renames>();
  const roots = useMemo(() => base && head && findRoots(base.report, head.report), [base, head]);
  const diff = useMemo(() => {
    if (!base || !head) return undefined;
    const options = renames && { renames: renames.paths };
    if (!roots || !relative) return diffReports(base.report, head.report, options);
    return diffReports(
      relativeTo(base.report, [roots.base]),
      relativeTo(head.report, [roots.head]),
      options,
    );
  }, [base, head, roots, relative, renames]);
  const offerRenames = useMemo(() => diff && suggestsRenames(diff), [diff]);

  useEffect(() => {
    // A file dropped next to a drop zone would otherwise replace the page.
    const ignore = (event: DragEvent) => {
      event.preventDefault();
    };
    window.addEventListener('dragover', ignore);
    window.addEventListener('drop', ignore);
    return () => {
      window.removeEventListener('dragover', ignore);
      window.removeEventListener('drop', ignore);
    };
  }, []);

  const loadExample = async () => {
    const example = await readExample();
    setBase(example.base);
    setHead(example.head);
  };
  const reset = () => {
    setBase(undefined);
    setHead(undefined);
    setRelative(false);
    setRenames(undefined);
  };
  const swap = () => {
    setBase(head);
    setHead(base);
    if (renames) setRenames({ ...renames, paths: reverseRenames(renames.paths) });
  };

  return (
    <>
      <header className="topbar">
        <span className="brand">sarif-diff</span>
        <nav>
          <a href="https://github.com/roei10101/sarif-diff" rel="noreferrer">
            GitHub
          </a>
          <ThemeToggle />
        </nav>
      </header>
      {diff && base && head ? (
        <main className="results">
          <h1 className="visually-hidden">Scan comparison</h1>
          <section className="scans" aria-label="Compared scans">
            <p>
              <span className="label">Base</span> <span className="source">{base.source}</span>
            </p>
            <p>
              <span className="label">Head</span> <span className="source">{head.source}</span>
            </p>
            <div className="actions">
              <button type="button" onClick={swap}>
                Swap
              </button>
              <button type="button" onClick={reset}>
                Start over
              </button>
            </div>
          </section>
          {roots && (
            <div className="notice" role="note">
              <p>
                {relative ? 'Paths are relative to ' : 'The scans ran in different directories, '}
                <code>{roots.base}</code> and <code>{roots.head}</code>
                {relative ? '.' : ', so the same file has two paths.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setRelative(!relative);
                }}
              >
                {relative ? 'Show full paths' : 'Compare relative paths'}
              </button>
            </div>
          )}
          {(renames !== undefined || (offerRenames && (!roots || relative))) && (
            <RenamesNotice renames={renames} onRenames={setRenames} />
          )}
          <Results diff={diff} />
        </main>
      ) : (
        <main className="start">
          <h1>What changed between two scans?</h1>
          <p className="lead">
            Drop in the SARIF files of an older and a newer scan to see which findings are new,
            which are fixed and which were there all along.
          </p>
          <div className="zones">
            <DropZone title="Base" hint="The older scan" scan={base} onScan={setBase} />
            <DropZone title="Head" hint="The newer scan" scan={head} onScan={setHead} />
          </div>
          <p className="privacy">
            The files are compared on this page and are not uploaded: its security policy
            doesn&rsquo;t let it connect anywhere.{' '}
            <button type="button" className="link" onClick={() => void loadExample()}>
              Try it with an example
            </button>
          </p>
        </main>
      )}
    </>
  );
}

function ThemeToggle() {
  const [theme, toggle] = useTheme();
  return (
    <button type="button" aria-pressed={theme === 'dark'} onClick={toggle}>
      Dark mode
    </button>
  );
}
