import { ratingScore } from '../core/rating';
import type { RatingResult } from '../core/rating';
import type { SolverTier } from '../core/solver';

export type Difficulty = 'easy' | 'tricky' | 'hard' | 'expert';

export const TARGET_TIER: Record<Difficulty, SolverTier> = {
  easy: 0,
  tricky: 3,
  hard: 5,
  expert: 7,
};

// Expert is the "D7 and above" bucket (D7, D8.1, D8.2, and max).
export const MAX_TIER: Record<Difficulty, number> = {
  easy: 2,
  tricky: 4,
  hard: 6,
  expert: 9,
};

export function acceptsDifficultyRating(difficulty: Difficulty, rating: RatingResult): boolean {
  if (rating.status !== 'rated' || rating.rating === null) {
    return false;
  }
  const score = ratingScore(rating);
  return score >= TARGET_TIER[difficulty] && score <= MAX_TIER[difficulty];
}
