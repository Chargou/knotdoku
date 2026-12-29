import { createEmptyState } from './model';
import type { Puzzle } from './model';
import { solveExhaustiveFast } from './exhaustive';
import type { UniquenessStatus } from './exhaustive';
import { solve } from './solver';
import type { SolverTier, SolverWork, Step } from './solver';

export const RATING_VERSION = 1;

export type RatingValue = SolverTier | 'D8.1' | 'D8.2' | 'max';

export type RatingStatus = 'rated' | 'unrated' | 'unknown';

export interface RatingResult {
  readonly status: RatingStatus;
  readonly rating: RatingValue | null;
  readonly max: boolean;
  readonly steps: readonly Step[];
  readonly uniqueness: UniquenessStatus;
  readonly version: number;
}

export interface RatingOptions {
  readonly assumeUnique?: boolean;
  readonly maxNodes?: number;
  readonly work?: SolverWork;
}

function highestNumericTier(steps: readonly Step[]): SolverTier {
  let tier: SolverTier = 0;
  for (const step of steps) {
    if (step.tier > tier) {
      tier = step.tier;
    }
  }
  return tier;
}

function usesTechnique(steps: readonly Step[], technique: Step['technique']): boolean {
  return steps.some((step) => step.technique === technique);
}

/**
 * Rates a puzzle by the human solver.
 *
 * Maximum means: exactly one solution, but the solver cannot finish with
 * D0–D7/D8.1/D8.2. An exact D8.3+ depth is not required to label it maximum.
 */
export function rate(puzzle: Puzzle, options: RatingOptions = {}): RatingResult {
  const uniquenessOptions = options.maxNodes === undefined ? {} : { maxNodes: options.maxNodes };
  const uniqueness: UniquenessStatus = options.assumeUnique
    ? 'unique'
    : solveExhaustiveFast(puzzle, { maxSolutions: 2, ...uniquenessOptions }).status;

  if (uniqueness === 'multiple' || uniqueness === 'none') {
    return {
      status: 'unrated',
      rating: null,
      max: false,
      steps: [],
      uniqueness,
      version: RATING_VERSION,
    };
  }
  if (uniqueness === 'unknown') {
    return {
      status: 'unknown',
      rating: null,
      max: false,
      steps: [],
      uniqueness,
      version: RATING_VERSION,
    };
  }

  const result = solve(puzzle, createEmptyState(puzzle.size), {
    maxTier: 8,
    maxD8Depth: 2,
    ...(options.work === undefined ? {} : { work: options.work }),
  });

  if (result.status === 'solved') {
    let rating: RatingValue;
    if (usesTechnique(result.steps, 'D8.2')) {
      rating = 'D8.2';
    } else if (usesTechnique(result.steps, 'D8.1')) {
      rating = 'D8.1';
    } else {
      rating = highestNumericTier(result.steps);
    }
    return {
      status: 'rated',
      rating,
      max: false,
      steps: result.steps,
      uniqueness,
      version: RATING_VERSION,
    };
  }

  if (result.status === 'stuck') {
    return {
      status: 'rated',
      rating: 'max',
      max: true,
      steps: result.steps,
      uniqueness,
      version: RATING_VERSION,
    };
  }

  return {
    status: result.status === 'unknown' ? 'unknown' : 'unrated',
    rating: null,
    max: false,
    steps: result.steps,
    uniqueness,
    version: RATING_VERSION,
  };
}

export function ratingLabel(rating: RatingResult): string {
  if (rating.rating === null) {
    return rating.status;
  }
  if (rating.rating === 'max') {
    return 'max (D8.3+)';
  }
  if (rating.rating === 'D8.1' || rating.rating === 'D8.2') {
    return rating.rating;
  }
  return `D${rating.rating}`;
}

export function ratingScore(rating: RatingResult): number {
  if (rating.rating === null) {
    return -1;
  }
  if (rating.rating === 'max') {
    return 9;
  }
  if (rating.rating === 'D8.1') {
    return 8.1;
  }
  if (rating.rating === 'D8.2') {
    return 8.2;
  }
  return rating.rating;
}
