import { generateRated } from '../core/generator';
import type { GrowthMode, TargetedSeedMode } from '../core/generator';
import { ratingScore } from '../core/rating';
import type { RatingResult } from '../core/rating';
import { serializeLevel } from '../core/serialize';
import { acceptsDifficultyRating, TARGET_TIER } from './difficulty';
import type { Difficulty } from './difficulty';

export type { Difficulty } from './difficulty';

export interface AttemptRequest {
  readonly type: 'attempt';
  readonly id: number;
  readonly size: number;
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly maxWork?: number;
  readonly seedMode?: TargetedSeedMode;
  readonly growthMode?: GrowthMode;
}

export interface AttemptResult {
  readonly type: 'attempt';
  readonly id: number;
  readonly seed: number;
  readonly status: 'found' | 'failed';
  readonly text?: string;
  readonly rating?: RatingResult;
  readonly work: number;
  readonly reason?: string;
}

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
    ...(request.seedMode === undefined ? {} : { seedMode: request.seedMode }),
    ...(request.growthMode === undefined ? {} : { growthMode: request.growthMode }),
  });
  const work = result.metrics.work ?? 0;
  let found =
    result.status === 'found' && result.level !== undefined && result.rating !== undefined;
  let reason = result.reason;
  if (
    found &&
    result.rating !== undefined &&
    !acceptsDifficultyRating(request.difficulty, result.rating)
  ) {
    found = false;
    reason = `rating ${ratingScore(result.rating)} is outside the selected difficulty`;
  }
  if (found && result.level !== undefined && result.rating !== undefined) {
    const id = `generated-${request.size}-${request.difficulty}-${request.seed}`;
    const response: AttemptResult = {
      type: 'attempt',
      id: request.id,
      seed: request.seed,
      status: 'found',
      text: serializeLevel(result.level, id),
      rating: result.rating,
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
