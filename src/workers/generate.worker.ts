import { generateRated } from '../core/generator';
import { ratingScore } from '../core/rating';
import { serializeLevel } from '../core/serialize';
import type { SolverTier } from '../core/solver';

export type Difficulty = 'easy' | 'tricky' | 'hard' | 'expert';

export interface AttemptRequest {
  readonly type: 'attempt';
  readonly id: number;
  readonly size: number;
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly maxWork?: number;
}

export interface AttemptResult {
  readonly type: 'attempt';
  readonly id: number;
  readonly seed: number;
  readonly status: 'found' | 'failed';
  readonly text?: string;
  readonly rating?: string;
  readonly work: number;
  readonly reason?: string;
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

const scope = self as unknown as {
  postMessage: (message: unknown) => void;
  onmessage: ((event: MessageEvent<AttemptRequest>) => void) | null;
};

scope.onmessage = (event) => {
  const request = event.data;
  const result = generateRated({
    size: request.size,
    seed: request.seed,
    targetTier: TARGET_TIER[request.difficulty],
    rateResult: true,
    ...(request.maxWork === undefined ? {} : { maxWork: request.maxWork }),
  });
  const work = result.metrics.work ?? 0;
  let found =
    result.status === 'found' && result.level !== undefined && result.rating !== undefined;
  let reason = result.reason;
  if (found && result.rating !== undefined) {
    const score = ratingScore(result.rating);
    if (score > MAX_TIER[request.difficulty] && !result.rating.max) {
      found = false;
      reason = `rating ${score} is above the selected difficulty`;
    }
  }
  if (found && result.level !== undefined && result.rating !== undefined) {
    const id = `generated-${request.size}-${request.difficulty}-${request.seed}`;
    const response: AttemptResult = {
      type: 'attempt',
      id: request.id,
      seed: request.seed,
      status: 'found',
      text: serializeLevel(result.level, id),
      rating: result.rating.max ? 'max' : String(result.rating.rating),
      work,
    };
    scope.postMessage(response);
  } else {
    const response: AttemptResult = {
      type: 'attempt',
      id: request.id,
      seed: request.seed,
      status: 'failed',
      work,
      ...(reason === undefined ? {} : { reason }),
    };
    scope.postMessage(response);
  }
};
