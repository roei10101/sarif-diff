/** The text is not a list of renames. The message is meant for the user. */
export class RenamesError extends Error {
  override name = 'RenamesError';
}

/**
 * Reads which files were renamed from the output of `git diff --name-status`,
 * as a map from the old path to the new one. Other changes are skipped: a
 * copied file, for one, is still in its old place.
 */
export function parseRenames(text: string): Map<string, string> {
  const renames = new Map<string, string>();
  text.split(/\r?\n/).forEach((line, i) => {
    if (line === '') return;
    const [status = '', from, to] = line.split('\t');
    // Ignoring a line of some other format would silently change the result.
    if (!/^[A-Z]\d*$/.test(status) || from === undefined) {
      throw new RenamesError(`line ${i + 1} is not in the format of "git diff --name-status"`);
    }
    if (!status.startsWith('R')) return;
    if (to === undefined) throw new RenamesError(`line ${i + 1} lacks the new path`);
    renames.set(unquote(from), unquote(to));
  });
  return renames;
}

const ESCAPES: Readonly<Record<string, number>> = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  '\\': 92,
};

/**
 * Undoes Git's quoting. Unless core.quotePath is off, a path with a character
 * outside of ASCII is written as a C string with its bytes in octal.
 */
function unquote(path: string): string {
  if (!/^".*"$/.test(path)) return path;
  const bytes: number[] = [];
  for (const [part, octal, letter] of path.slice(1, -1).matchAll(/\\([0-7]{3})|\\(.)|[^\\]+/g)) {
    if (octal !== undefined) bytes.push(parseInt(octal, 8));
    else if (letter !== undefined) bytes.push(ESCAPES[letter] ?? letter.charCodeAt(0));
    else bytes.push(...new TextEncoder().encode(part));
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}
