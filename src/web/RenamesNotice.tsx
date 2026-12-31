import { useRef, useState } from 'react';
import { readRenames, type Renames } from './scan.ts';

interface Props {
  renames: Renames | undefined;
  onRenames: (renames: Renames | undefined) => void;
}

/** Offers to follow findings into renamed files, and says when that is done. */
export function RenamesNotice({ renames, onRenames }: Props) {
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(undefined);
    try {
      onRenames(await readRenames(file));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <div className="notice" role="note">
      {renames ? (
        <p>
          Findings are followed into {count(renames.paths.size)} from <code>{renames.source}</code>.
        </p>
      ) : (
        <p>
          Some files may have been renamed. To follow their findings, add the output of{' '}
          <code>git diff --name-status -M</code> between the two versions.
        </p>
      )}
      {renames ? (
        <button
          type="button"
          onClick={() => {
            onRenames(undefined);
          }}
        >
          Ignore renames
        </button>
      ) : (
        <button type="button" onClick={() => input.current?.click()}>
          Add renames
        </button>
      )}
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Renames"
        onChange={(event) => {
          void read(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <p role="alert" className="error">
        {error}
      </p>
    </div>
  );
}

function count(files: number): string {
  return `${files} renamed ${files === 1 ? 'file' : 'files'}`;
}
