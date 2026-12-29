import { describe, expect, it } from 'vitest';
import { acceptsDifficultyRating } from '../../src/workers/difficulty';
import type { RatingResult } from '../../src/core/rating';

function rating(value: RatingResult['rating'], max = false): RatingResult {
  return {
    status: 'rated',
    rating: value,
    max,
    steps: [],
    uniqueness: 'unique',
    version: 1,
  };
}

describe('acceptsDifficultyRating', () => {
  it('enforces each difficulty range', () => {
    expect(acceptsDifficultyRating('easy', rating(0))).toBe(true);
    expect(acceptsDifficultyRating('easy', rating(2))).toBe(true);
    expect(acceptsDifficultyRating('easy', rating(3))).toBe(false);
    expect(acceptsDifficultyRating('easy', rating('max', true))).toBe(false);

    expect(acceptsDifficultyRating('tricky', rating(3))).toBe(true);
    expect(acceptsDifficultyRating('tricky', rating(4))).toBe(true);
    expect(acceptsDifficultyRating('tricky', rating(5))).toBe(false);

    expect(acceptsDifficultyRating('hard', rating(5))).toBe(true);
    expect(acceptsDifficultyRating('hard', rating(6))).toBe(true);
    expect(acceptsDifficultyRating('hard', rating('D8.1'))).toBe(false);
    expect(acceptsDifficultyRating('hard', rating('max', true))).toBe(false);
  });

  it('treats Expert as D7 and above', () => {
    expect(acceptsDifficultyRating('expert', rating(6))).toBe(false);
    expect(acceptsDifficultyRating('expert', rating(7))).toBe(true);
    expect(acceptsDifficultyRating('expert', rating('D8.1'))).toBe(true);
    expect(acceptsDifficultyRating('expert', rating('D8.2'))).toBe(true);
    expect(acceptsDifficultyRating('expert', rating('max', true))).toBe(true);
  });

  it('rejects unrated or unknown ratings', () => {
    expect(
      acceptsDifficultyRating('easy', {
        status: 'unknown',
        rating: null,
        max: false,
        steps: [],
        uniqueness: 'unknown',
        version: 1,
      }),
    ).toBe(false);
    expect(
      acceptsDifficultyRating('expert', {
        status: 'unrated',
        rating: null,
        max: false,
        steps: [],
        uniqueness: 'multiple',
        version: 1,
      }),
    ).toBe(false);
  });
});
