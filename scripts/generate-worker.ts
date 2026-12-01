import { parentPort, workerData } from 'node:worker_threads';
import { generateRated, generateTargeted } from '../src/core/generator';
import type { GrowthMode, TargetedSeedMode } from '../src/core/generator';
import { ratingLabel, ratingScore } from '../src/core/rating';
import type { SolverTier } from '../src/core/solver';

interface WorkerOptions {
  readonly target: SolverTier;
  readonly size: number;
  readonly strategy: 'rated' | 'pool';
  readonly seedMode: TargetedSeedMode;
  readonly growthMode: GrowthMode;
  readonly oldSearch: boolean;
  readonly seedStart: number;
  readonly seedStride: number;
  readonly budgetMs: number;
}

function main(): void {
  const options = workerData as WorkerOptions;
  const started = performance.now();
  const tiers: Record<string, number> = {};
  let attempts = 0;

  for (
    let seed = options.seedStart;
    performance.now() - started < options.budgetMs;
    seed += options.seedStride
  ) {
    attempts += 1;
    const result =
      options.strategy === 'rated'
        ? generateRated({
            size: options.size,
            seed,
            targetTier: options.target,
            seedMode: options.seedMode,
            growthMode: options.growthMode,
            rateResult: true,
            ...(options.oldSearch
              ? { lookahead: 1, warmRestarts: 0, maxHillMoves: 300, maxCandidates: 1 }
              : {}),
          })
        : generateTargeted({
            size: options.size,
            seed,
            maxAttempts: 6,
            maxMoves: 120,
            seedMode: options.seedMode,
            growthMode: options.growthMode,
            rateResult: true,
          });

    if (result.status !== 'found' || result.rating === undefined || result.level === undefined) {
      tiers.failed = (tiers.failed ?? 0) + 1;
      continue;
    }
    const label = ratingLabel(result.rating);
    tiers[label] = (tiers[label] ?? 0) + 1;
    if (result.rating.max || ratingScore(result.rating) !== options.target) {
      continue;
    }
    const solution = result.level.solution;
    if (solution === undefined) {
      continue;
    }
    parentPort?.postMessage({
      type: 'success',
      seed,
      attempts,
      elapsedMs: performance.now() - started,
      rating: label,
      size: options.size,
      colors: result.level.puzzle.colors,
      solution,
    });
    return;
  }

  parentPort?.postMessage({
    type: 'done',
    attempts,
    elapsedMs: performance.now() - started,
    tiers,
  });
}

main();
