import { expect, it } from 'vitest';
import { findRoots } from './roots.ts';
import { finding, report } from './testing.ts';

const scan = (...paths: string[]) => report(...paths.map((path) => finding({ path })));

it.each([
  [
    'two checkouts next to each other',
    ['/work/base/src/a.ts', '/work/base/lib/b.ts'],
    ['/work/head/src/a.ts', '/work/head/lib/b.ts'],
    { base: '/work/base/', head: '/work/head/' },
  ],
  [
    'checkouts at different depths',
    ['/home/dana/app/src/a.ts', '/home/dana/app/b.ts'],
    ['/builds/7/x/src/a.ts', '/builds/7/x/b.ts'],
    { base: '/home/dana/app/', head: '/builds/7/x/' },
  ],
  [
    'findings in one directory before and in several after',
    ['/base/src/api/a.ts', '/base/src/api/b.ts'],
    ['/head/src/api/a.ts', '/head/src/c.ts', '/head/test/d.ts'],
    { base: '/base/', head: '/head/' },
  ],
  [
    'the same file name in many directories',
    ['/base/x/index.ts', '/base/y/index.ts'],
    ['/head/x/index.ts', '/head/y/index.ts', '/head/index.ts'],
    { base: '/base/', head: '/head/' },
  ],
  ['a single file', ['/base/src/a.ts'], ['/head/src/a.ts'], { base: '/base/', head: '/head/' }],
  ['drives', ['C:/app/a.ts'], ['D:/app/a.ts'], { base: 'C:/', head: 'D:/' }],
  [
    'another tool with relative paths',
    ['/base/a.ts', 'src/z.ts', ''],
    ['/head/a.ts', 'src/z.ts'],
    { base: '/base/', head: '/head/' },
  ],
])('finds the roots of %s', (_, before, after, expected) => {
  expect(findRoots(scan(...before), scan(...after))).toEqual(expected);
});

it.each([
  ['the same checkout', ['/work/src/a.ts', '/work/b.ts'], ['/work/src/a.ts', '/work/c.ts']],
  ['relative paths', ['src/a.ts'], ['src/a.ts']],
  ['relative paths in one of the scans', ['/work/a.ts'], ['a.ts']],
  ['no file in common', ['/base/a.ts'], ['/head/b.ts']],
  ['an empty scan', [], ['/head/b.ts']],
])('suggests nothing for %s', (_, before, after) => {
  expect(findRoots(scan(...before), scan(...after))).toBeUndefined();
});
