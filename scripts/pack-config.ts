import type { GrowthMode, TargetedSeedMode } from '../src/core/generator';
import type { SolverTier } from '../src/core/solver';
import type { Difficulty } from '../src/workers/difficulty';

export type PackPool = 'tricky' | 'd6' | 'd7' | 'outliers' | 'the100' | 'd8';

export interface ModeSpec {
  readonly seedMode: TargetedSeedMode;
  readonly growthMode: GrowthMode;
}

export interface BucketSpec {
  readonly id: string;
  readonly pool: PackPool;
  readonly size: number;
  readonly targetTier: SolverTier;
  readonly difficulty: Difficulty;
  readonly modes: readonly ModeSpec[];
  readonly strategy?: 'rated' | 'pool';
  readonly maxScore?: number;
  readonly budgetFactor?: number;
}

const TRICKY_MODES: readonly ModeSpec[] = [
  { seedMode: 'connected', growthMode: 'varied' },
  { seedMode: 'connected', growthMode: 'uniform' },
  { seedMode: 'sprawl', growthMode: 'varied' },
  { seedMode: 'path', growthMode: 'varied' },
];

const D6_MODES: readonly ModeSpec[] = [
  { seedMode: 'connected', growthMode: 'varied' },
  { seedMode: 'sprawl', growthMode: 'extreme' },
  { seedMode: 'maze', growthMode: 'varied' },
  { seedMode: 'path', growthMode: 'varied' },
];

const D7_MODES: readonly ModeSpec[] = [
  { seedMode: 'maze', growthMode: 'varied' },
  { seedMode: 'path', growthMode: 'varied' },
  { seedMode: 'connected', growthMode: 'varied' },
  { seedMode: 'sprawl', growthMode: 'extreme' },
];

export const BUCKETS: readonly BucketSpec[] = [
  ...[8, 9, 10, 11, 12].map((size): BucketSpec => ({
    id: `tricky-${size}`,
    pool: 'tricky',
    size,
    targetTier: 3,
    maxScore: 4,
    difficulty: 'tricky',
    modes: TRICKY_MODES,
  })),
  ...[9, 10, 11, 12, 13, 14].map((size): BucketSpec => ({
    id: `d6-${size}`,
    pool: 'd6',
    size,
    targetTier: 6,
    difficulty: 'hard',
    modes: D6_MODES,
  })),
  ...[11, 12, 13].map((size): BucketSpec => ({
    id: `d7-${size}`,
    pool: 'd7',
    size,
    targetTier: 7,
    difficulty: 'expert',
    modes: D7_MODES,
    budgetFactor: size >= 13 ? 2 : 1,
  })),
  ...[
    { id: 't100-5', size: 5, targetTier: 0, maxScore: 2, difficulty: 'easy' as Difficulty },
    { id: 't100-6', size: 6, targetTier: 1, maxScore: 3, difficulty: 'easy' as Difficulty },
    { id: 't100-7', size: 7, targetTier: 2, maxScore: 4, difficulty: 'tricky' as Difficulty },
    { id: 't100-8', size: 8, targetTier: 3, maxScore: 4, difficulty: 'tricky' as Difficulty },
    { id: 't100-9', size: 9, targetTier: 3, maxScore: 5, difficulty: 'tricky' as Difficulty },
    { id: 't100-10', size: 10, targetTier: 5, maxScore: 6, difficulty: 'hard' as Difficulty },
    { id: 't100-11', size: 11, targetTier: 5, maxScore: 6, difficulty: 'hard' as Difficulty },
    { id: 't100-12', size: 12, targetTier: 6, maxScore: 7, difficulty: 'hard' as Difficulty },
    {
      id: 't100-12d7',
      size: 12,
      targetTier: 7,
      maxScore: 7,
      difficulty: 'expert' as Difficulty,
      budgetFactor: 2,
    },
    {
      id: 't100-13',
      size: 13,
      targetTier: 7,
      maxScore: 7,
      difficulty: 'expert' as Difficulty,
      budgetFactor: 2,
    },
    {
      id: 't100-14',
      size: 14,
      targetTier: 7,
      maxScore: 7,
      difficulty: 'expert' as Difficulty,
      budgetFactor: 4,
    },
  ].map((spec): BucketSpec => ({
    id: spec.id,
    pool: 'the100',
    size: spec.size,
    targetTier: spec.targetTier as SolverTier,
    maxScore: spec.maxScore,
    difficulty: spec.difficulty,
    modes:
      spec.size <= 6
        ? TRICKY_MODES
        : spec.size <= 9
          ? TRICKY_MODES
          : spec.size <= 11
            ? D6_MODES
            : D7_MODES,
    ...(spec.budgetFactor === undefined ? {} : { budgetFactor: spec.budgetFactor }),
  })),
  {
    id: 'outlier-d6-15',
    pool: 'outliers',
    size: 15,
    targetTier: 6,
    difficulty: 'hard',
    modes: D6_MODES,
    budgetFactor: 6,
  },
  {
    id: 'outlier-d4-16',
    pool: 'outliers',
    size: 16,
    targetTier: 4,
    maxScore: 4,
    difficulty: 'tricky',
    modes: TRICKY_MODES,
    budgetFactor: 4,
  },
  {
    id: 'outlier-d3-17',
    pool: 'outliers',
    size: 17,
    targetTier: 3,
    difficulty: 'tricky',
    modes: TRICKY_MODES,
    budgetFactor: 4,
  },
  {
    id: 'outlier-d2-18',
    pool: 'outliers',
    size: 18,
    targetTier: 0,
    difficulty: 'easy',
    modes: TRICKY_MODES,
    budgetFactor: 4,
  },
  ...[17, 18, 19, 20, 22, 24].map((size): BucketSpec => ({
    id: `outlier-${size}-sprawl`,
    pool: 'outliers',
    size,
    targetTier: 0,
    difficulty: 'easy',
    modes: [{ seedMode: 'sprawl', growthMode: 'extreme' }],
    budgetFactor: 1.5,
  })),
  ...[16, 17, 18, 19, 20, 22].map((size): BucketSpec => ({
    id: `outlier-${size}-plus`,
    pool: 'outliers',
    size,
    targetTier: 0,
    difficulty: 'easy',
    modes: TRICKY_MODES,
    budgetFactor: 0.5,
  })),
];

export const DEFAULT_QUOTAS: Readonly<Record<string, number>> = {
  tricky: 1000,
  d6: 250,
  d7: 83,
  outliers: 20,
  the100: 100,
  /** Research pool: keep collecting D8+ accidents, no practical cap. */
  d8: 100_000,
};
