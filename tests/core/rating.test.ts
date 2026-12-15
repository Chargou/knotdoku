import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { RATING_VERSION, rate, ratingLabel } from '../../src/core/rating';

function level(path: string) {
  return parseLevel(readFileSync(path, 'utf8'));
}

describe('rate', () => {
  it('rates the example at D0', () => {
    const result = rate(level('levels/example-5.kdoku').puzzle);

    expect(result.status).toBe('rated');
    expect(result.rating).toBe(0);
    expect(result.max).toBe(false);
    expect(result.uniqueness).toBe('unique');
    expect(result.version).toBe(RATING_VERSION);
    expect(ratingLabel(result)).toBe('D0');
  });

  it('rates generated levels by their required tier', () => {
    expect(rate(level('tests/fixtures/generated-d1-8.kdoku').puzzle).rating).toBe(1);
    expect(rate(level('tests/fixtures/generated-d3-8.kdoku').puzzle).rating).toBe(3);
    expect(rate(level('tests/fixtures/generated-d6-8.kdoku').puzzle).rating).toBe(6);
  });

  it('does not rate a multi-solution fixture', () => {
    const result = rate(level('tests/fixtures/multi-solution-5.kdoku').puzzle);

    expect(result.status).toBe('unrated');
    expect(result.rating).toBeNull();
    expect(result.uniqueness).toBe('multiple');
  });
});
