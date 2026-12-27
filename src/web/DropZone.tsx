import { useId, useState, type DragEvent } from 'react';
import { readScan, type Scan } from './scan.ts';

interface Props {
  title: string;
  hint: string;
  scan: Scan | undefined;
  onScan: (scan: Scan) => void;
}

/** Takes the files of one scan, by drag and drop or through the file dialog. */
export function DropZone({ title, hint, scan, onScan }: Props) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string>();
  const id = useId();

  const read = async (files: File[]) => {
    if (files.length === 0) return;
    setError(undefined);
    try {
      onScan(await readScan(files));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void read([...event.dataTransfer.files]);
  };

  return (
    <div
      className="zone"
      data-over={over}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={drop}
    >
      <label htmlFor={id}>
        <strong>{title}</strong>
        <span>{hint}</span>
      </label>
      <input
        id={id}
        type="file"
        accept=".sarif,.json"
        multiple
        aria-describedby={`${id}-status`}
        onChange={(event) => {
          void read([...(event.target.files ?? [])]);
          // Choosing the same file again should read it again.
          event.target.value = '';
        }}
      />
      <p id={`${id}-status`} role="status" className={error ? 'error' : 'loaded'}>
        {error ??
          (scan ? `${scan.source}: ${count(scan.report.findings.length)}` : 'or drop files here')}
      </p>
    </div>
  );
}

function count(findings: number): string {
  return `${findings} ${findings === 1 ? 'finding' : 'findings'}`;
}
