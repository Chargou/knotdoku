import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { RATING_VERSION, rate, ratingLabel } from '../../src/core/rating';

function level(name: string) {
  return parseLevel(readFileSync(`levels/${name}`, 'utf8'));
}

describe('rate', () => {
  it('rates the example at D0', () => {
    const result = rate(level('example-5.kdoku').puzzle);

    expect(result.status).toBe('rated');
    expect(result.rating).toBe(0);
    expect(result.max).toBe(false);
    expect(result.uniqueness).toBe('unique');
    expect(result.version).toBe(RATING_VERSION);
    expect(ratingLabel(result)).toBe('D0');
  });

  it('rates translated levels by their required tier', () => {
    expect(rate(level('meow1.kdoku').puzzle).rating).toBe(3);
    expect(rate(level('meow5.kdoku').puzzle).rating).toBe(3);
    expect(rate(level('meow7correct.kdoku').puzzle).rating).toBe(6);
  });

  it('does not rate a multi-solution fixture', () => {
    const result = rate(level('meow7.kdoku').puzzle);

    expect(result.status).toBe('unrated');
    expect(result.rating).toBeNull();
    expect(result.uniqueness).toBe('multiple');
  });
});
