import { describe, expect, it } from 'vitest';
import { atLeast, fromLevel, fromScore } from './severity.ts';

describe('fromScore', () => {
  it.each([
    ['10.0', 'critical'],
    ['9.0', 'critical'],
    ['8.9', 'high'],
    ['7.0', 'high'],
    ['6.9', 'medium'],
    ['4.0', 'medium'],
    ['3.9', 'low'],
    [0.1, 'low'],
  ])('maps %s to %s', (score, severity) => {
    expect(fromScore(score)).toBe(severity);
  });

  it.each(['0.0', '10.1', '-1', 'high', '', null, undefined])('ignores %s', (score) => {
    expect(fromScore(score)).toBeUndefined();
  });
});

describe('fromLevel', () => {
  it.each([
    ['error', 'high'],
    ['warning', 'medium'],
    ['note', 'low'],
    ['none', 'info'],
    [undefined, 'medium'],
  ])('maps %s to %s', (level, severity) => {
    expect(fromLevel(level)).toBe(severity);
  });
});

it('atLeast includes the threshold itself', () => {
  expect(atLeast('critical', 'high')).toBe(true);
  expect(atLeast('high', 'high')).toBe(true);
  expect(atLeast('medium', 'high')).toBe(false);
});
