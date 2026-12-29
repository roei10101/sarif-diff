import { expect, it } from 'vitest';
import { parseRenames, RenamesError } from './renames.ts';

const parse = (...lines: string[]) => [...parseRenames(lines.join('\n'))];

it('keeps the renamed files and skips other changes', () => {
  const lines = ['M\ta.ts', 'R087\told.ts\tlib/new.ts', 'C100\ta.ts\tb.ts', 'D\tc.ts', ''];
  expect(parse(...lines)).toEqual([['old.ts', 'lib/new.ts']]);
});

it('accepts a diff without changes', () => {
  expect(parse('')).toEqual([]);
});

it.each([
  ['spaces', 'my file.ts', 'my file.ts'],
  ['octal bytes', '"caf\\303\\251.ts"', 'café.ts'],
  ['unescaped characters next to a quote', '"é\\".ts"', 'é".ts'],
  ['a tab and a backslash', '"a\\tb\\\\c.ts"', 'a\tb\\c.ts'],
])('reads a path with %s', (_, written, expected) => {
  expect(parse(`R100\t${written}\tx.ts`)).toEqual([[expected, 'x.ts']]);
});

it.each([
  ['a list of names', ['a.ts'], 'line 1 is not in the format'],
  ['a patch', ['M\ta.ts', 'diff --git a/a.ts b/a.ts'], 'line 2 is not in the format'],
  ['a rename without a target', ['R100\ta.ts'], 'line 1 lacks the new path'],
])('rejects %s', (_, lines, message) => {
  expect(() => parse(...lines)).toThrow(RenamesError);
  expect(() => parse(...lines)).toThrow(message);
});
