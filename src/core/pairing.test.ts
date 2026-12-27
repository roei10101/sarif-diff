import { expect, it } from 'vitest';
import { pairClosest } from './pairing.ts';

const pair = (older: number[], newer: number[], limit = Infinity) =>
  pairClosest(older, newer, (n) => n, limit).sort((a, b) => a[0] - b[0]);

it('pairs the closest items', () => {
  expect(pair([10, 50], [12, 14, 54])).toEqual([
    [10, 12],
    [50, 54],
  ]);
});

it('pairs across items that are already paired', () => {
  expect(pair([1, 10], [11, 30])).toEqual([
    [1, 30],
    [10, 11],
  ]);
});

it('respects the limit', () => {
  expect(pair([1, 100], [6, 106], 5)).toEqual([[1, 6]]);
});

it('gives the same result as comparing every pair', () => {
  // A small linear congruential generator keeps the test repeatable.
  let state = 7;
  const random = (max: number) => (state = (state * 48271) % 2147483647) % max;
  const total = (pairs: [number, number][]) => pairs.map(([a, b]) => Math.abs(a - b)).sort();

  for (let round = 0; round < 300; round++) {
    // Distinct distances, so that there is only one right answer.
    const list = () => Array.from({ length: random(8) }, () => random(1e9));
    const [older, newer, limit] = [list(), list(), random(1e9)];
    const expected: [number, number][] = [];
    const all = older
      .flatMap((a) => newer.map((b): [number, number] => [a, b]))
      .sort((x, y) => Math.abs(x[0] - x[1]) - Math.abs(y[0] - y[1]));
    for (const [a, b] of all) {
      if (Math.abs(a - b) > limit || expected.some(([x, y]) => x === a || y === b)) continue;
      expected.push([a, b]);
    }
    expect(total(pair(older, newer, limit))).toEqual(total(expected));
  }
});

it('stays fast when thousands of items could pair with each other', () => {
  const lines = Array.from({ length: 20_000 }, (_, i) => i);
  const start = performance.now();
  expect(pair(lines, lines)).toHaveLength(20_000);
  expect(performance.now() - start).toBeLessThan(2000);
});
