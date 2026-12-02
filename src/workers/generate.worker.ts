import { generateRated } from '../core/generator';
import { ratingScore } from '../core/rating';
import { serializeLevel } from '../core/serialize';
import type { SolverTier } from '../core/solver';

export type Difficulty = 'easy' | 'tricky' | 'hard' | 'expert';

export interface GenerateRequest {
  readonly size: number;
  readonly difficulty: Difficulty;
  readonly seed?: number;
}

export interface GenerateProgress {
  readonly type: 'progress';
  readonly attempt: number;
  readonly seed: number;
  readonly elapsedMs: number;
}

export interface GenerateDone {
  readonly type: 'done';
  readonly text: string;
  readonly rating: string;
  readonly seed: number;
  readonly attempts: number;
}

export interface GenerateFailed {
  readonly type: 'failed';
  readonly reason: string;
  readonly attempts: number;
}

const TARGET_TIER: Record<Difficulty, SolverTier> = {
  easy: 0,
  tricky: 3,
  hard: 5,
  expert: 7,
};

const MAX_TIER: Record<Difficulty, number> = {
  easy: 2,
  tricky: 4,
  hard: 6,
  expert: 9,
};

const BUDGET_MS: Record<Difficulty, number> = {
  easy: 30_000,
  tricky: 60_000,
  hard: 180_000,
  expert: 600_000,
};

const scope = self as unknown as {
  postMessage: (message: unknown) => void;
  onmessage: ((event: MessageEvent<GenerateRequest>) => void) | null;
};

scope.onmessage = (event) => {
  const request = event.data;
  const started = performance.now();
  const baseSeed = request.seed ?? Math.floor(Math.random() * 1_000_000) + 1;
  const budget = BUDGET_MS[request.difficulty];
  let attempts = 0;

  for (let index = 0; ; index += 1) {
    const elapsed = performance.now() - started;
    if (elapsed > budget) {
      const failed: GenerateFailed = {
        type: 'failed',
        reason: `No ${request.difficulty} level found within ${Math.round(budget / 1000)}s.`,
        attempts,
      };
      scope.postMessage(failed);
      return;
    }
    attempts += 1;
    const seed = baseSeed + index * 1009;
    const progress: GenerateProgress = {
      type: 'progress',
      attempt: attempts,
      seed,
      elapsedMs: elapsed,
    };
    scope.postMessage(progress);

    const result = generateRated({
      size: request.size,
      seed,
      targetTier: TARGET_TIER[request.difficulty],
      rateResult: true,
    });
    if (result.status !== 'found' || result.level === undefined || result.rating === undefined) {
      continue;
    }
    const score = ratingScore(result.rating);
    if (score > MAX_TIER[request.difficulty] && !result.rating.max) {
      continue;
    }
    const id = `generated-${request.size}-${request.difficulty}-${seed}`;
    const done: GenerateDone = {
      type: 'done',
      text: serializeLevel(result.level, id),
      rating: result.rating.max ? 'max' : String(result.rating.rating),
      seed,
      attempts,
    };
    scope.postMessage(done);
    return;
  }
};
