import { deriveSeed } from '../core/generator';
import type { GrowthMode, TargetedSeedMode } from '../core/generator';
import type { RatingResult } from '../core/rating';
import type { AttemptRequest, AttemptResult, Difficulty } from '../workers/generate.worker';

export type { Difficulty };

export interface GeneratedLevel {
  readonly text: string;
  readonly rating: RatingResult;
  readonly seed: number;
  readonly attempts: number;
}

export interface GenerationProgress {
  readonly type: 'progress';
  readonly attempt: number;
  readonly seed: number;
  readonly elapsedMs: number;
}

export type GenerationResume =
  | {
      readonly mode: 'random';
      readonly baseSeed: number;
      readonly streamAttempts: readonly number[];
    }
  | { readonly mode: 'explicit'; readonly baseSeed: number; readonly round: number };

export interface GenerationOptions {
  readonly size: number;
  readonly difficulty: Difficulty;
  readonly seed?: number;
  readonly explicit?: boolean;
  readonly resume?: GenerationResume;
  readonly onProgress?: (progress: GenerationProgress) => void;
}

export interface GenerationHandle {
  readonly promise: Promise<GeneratedLevel>;
  readonly cancel: () => void;
  readonly snapshot: () => GenerationResume;
}

const HEDGE_DELAY_MS = 1_500;
const EXPLICIT_STREAMS = 2;
const TARGET_RANDOM_WORKERS = 4;
const PROGRESS_INTERVAL_MS = 250;

interface GenerationStrategy {
  readonly seedMode: TargetedSeedMode;
  readonly growthMode: GrowthMode;
}

const STREAM_STRATEGIES: Record<Difficulty, readonly GenerationStrategy[]> = {
  easy: [
    { seedMode: 'connected', growthMode: 'varied' },
    { seedMode: 'connected', growthMode: 'uniform' },
    { seedMode: 'sprawl', growthMode: 'varied' },
    { seedMode: 'path', growthMode: 'varied' },
  ],
  tricky: [
    { seedMode: 'connected', growthMode: 'varied' },
    { seedMode: 'connected', growthMode: 'uniform' },
    { seedMode: 'sprawl', growthMode: 'varied' },
    { seedMode: 'path', growthMode: 'varied' },
  ],
  hard: [
    { seedMode: 'connected', growthMode: 'varied' },
    { seedMode: 'sprawl', growthMode: 'extreme' },
    { seedMode: 'maze', growthMode: 'varied' },
    { seedMode: 'path', growthMode: 'varied' },
  ],
  expert: [
    { seedMode: 'connected', growthMode: 'varied' },
    { seedMode: 'maze', growthMode: 'varied' },
    { seedMode: 'path', growthMode: 'varied' },
    { seedMode: 'sprawl', growthMode: 'extreme' },
  ],
};

function strategyFor(difficulty: Difficulty, streamIndex: number): GenerationStrategy {
  const strategies = STREAM_STRATEGIES[difficulty];
  return strategies[streamIndex % strategies.length] ?? strategies[0]!;
}

// Scaled after solver internals were added to the deterministic work counter.
const SIZE_WORK_BASE: Record<number, number> = {
  5: 150_000,
  6: 300_000,
  7: 750_000,
  8: 1_500_000,
  9: 3_000_000,
  10: 6_000_000,
  11: 18_000_000,
  12: 54_000_000,
  13: 135_000_000,
  14: 360_000_000,
};

const DIFFICULTY_WORK_FACTOR: Record<Difficulty, number> = {
  easy: 1,
  tricky: 1,
  hard: 1.5,
  expert: 2,
};

function sizeWorkBase(size: number): number {
  const exact = SIZE_WORK_BASE[size];
  if (exact !== undefined) {
    return exact;
  }
  if (size < 5) return 50_000;
  return 360_000_000 * Math.pow(size / 14, 3);
}

/** Deterministic work budget per attempt; escalates slowly for later attempts. */
export function workBudgetFor(size: number, difficulty: Difficulty, phase: number): number {
  const base = sizeWorkBase(size) * DIFFICULTY_WORK_FACTOR[difficulty];
  return Math.round(base * (1 + Math.floor(Math.max(0, phase) / 3)));
}

function randomWorkers(): number {
  const cores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : TARGET_RANDOM_WORKERS;
  return Math.max(1, Math.min(TARGET_RANDOM_WORKERS, cores));
}

export function generateLevel(options: GenerationOptions): GenerationHandle {
  const resume = options.resume;
  const explicit =
    resume !== undefined
      ? resume.mode === 'explicit'
      : options.explicit === true && options.seed !== undefined;
  const baseSeed =
    resume !== undefined
      ? resume.baseSeed
      : options.seed !== undefined
        ? options.seed
        : Math.floor(Math.random() * 1_000_000) + 1;

  interface RandomStream {
    readonly streamIndex: number;
    nextAttempt: number;
  }
  const initialAttempts = resume?.mode === 'random' ? resume.streamAttempts : [];
  const randomStreams: RandomStream[] = Array.from(
    { length: TARGET_RANDOM_WORKERS },
    (_, streamIndex) => ({
      streamIndex,
      nextAttempt: initialAttempts[streamIndex] ?? 0,
    }),
  );
  let nextStreamCursor = 0;

  const snapshot = (): GenerationResume => {
    if (explicit) {
      return { mode: 'explicit', baseSeed, round: nextRound };
    }
    return {
      mode: 'random',
      baseSeed,
      streamAttempts: randomStreams.map((stream) => stream.nextAttempt),
    };
  };

  let settled = false;
  let attemptsStarted = 0;
  let lastSeed = baseSeed;
  let nextId = 1;
  const workers: Worker[] = [];
  const pending = new Map<number, { worker: Worker; handle: (result: AttemptResult) => void }>();
  const timers: number[] = [];
  let intervalTimer: number | null = null;

  let resolvePromise!: (value: GeneratedLevel) => void;
  let rejectPromise!: (reason: Error) => void;
  const promise = new Promise<GeneratedLevel>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  let nextRound = 0;

  if (typeof Worker === 'undefined') {
    return {
      promise: Promise.reject(new Error('This browser does not support background generation.')),
      cancel: () => undefined,
      snapshot,
    };
  }

  const startedAt = performance.now();

  const reportProgress = (): void => {
    if (settled) return;
    options.onProgress?.({
      type: 'progress',
      attempt: attemptsStarted,
      seed: lastSeed,
      elapsedMs: performance.now() - startedAt,
    });
  };

  const clearTimers = (): void => {
    while (timers.length > 0) {
      const timer = timers.pop();
      if (timer !== undefined) window.clearTimeout(timer);
    }
    if (intervalTimer !== null) {
      window.clearInterval(intervalTimer);
      intervalTimer = null;
    }
  };

  const terminateWorkers = (): void => {
    for (const worker of workers) {
      worker.terminate();
    }
    workers.length = 0;
    pending.clear();
  };

  const finishFound = (text: string, rating: RatingResult, seed: number): void => {
    if (settled) return;
    settled = true;
    clearTimers();
    terminateWorkers();
    resolvePromise({ text, rating, seed, attempts: attemptsStarted });
  };

  const fail = (reason: string): void => {
    if (settled) return;
    settled = true;
    clearTimers();
    terminateWorkers();
    rejectPromise(new Error(reason));
  };

  const spawnWorker = (): Worker => {
    const worker = new Worker(new URL('../workers/generate.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener('message', (event: MessageEvent<unknown>) => {
      const message = event.data as AttemptResult;
      if (message === null || typeof message !== 'object' || message.type !== 'attempt') return;
      const entry = pending.get(message.id);
      if (entry === undefined || entry.worker !== worker) return;
      pending.delete(message.id);
      entry.handle(message);
    });
    worker.addEventListener('error', (event) => {
      if (settled) return;
      fail(event.message || 'Level generation failed.');
    });
    workers.push(worker);
    return worker;
  };

  const sendAttempt = (
    worker: Worker,
    seed: number,
    maxWork: number,
    handle: (result: AttemptResult) => void,
    strategy: GenerationStrategy,
  ): void => {
    const id = nextId;
    nextId += 1;
    attemptsStarted += 1;
    lastSeed = seed;
    pending.set(id, { worker, handle });
    const request: AttemptRequest = {
      type: 'attempt',
      id,
      size: options.size,
      difficulty: options.difficulty,
      seed,
      maxWork,
      seedMode: strategy.seedMode,
      growthMode: strategy.growthMode,
    };
    worker.postMessage(request);
    // Defer the first report until generateLevel has returned its handle.
    queueMicrotask(() => reportProgress());
  };

  if (options.onProgress !== undefined) {
    intervalTimer = window.setInterval(reportProgress, PROGRESS_INTERVAL_MS);
  }

  if (explicit) {
    const startRound = resume?.mode === 'explicit' ? resume.round : 0;
    let round = startRound;
    // Snapshot the in-flight round: continue re-runs it with the same seeds and
    // work budget, so cancel/resume cannot skip a pair or change the result.
    nextRound = startRound;
    const roundWorkers = Array.from({ length: EXPLICIT_STREAMS }, () => spawnWorker());

    const runRound = (): void => {
      if (settled) return;
      const currentRound = round;
      const maxWork = workBudgetFor(options.size, options.difficulty, currentRound);
      const results = new Map<number, AttemptResult>();
      const seeds = roundWorkers.map((_, index) => deriveSeed(baseSeed, index, currentRound));
      const resolveRound = (): void => {
        for (let index = 0; index < roundWorkers.length; index += 1) {
          const result = results.get(index);
          if (result === undefined) {
            return;
          }
          if (
            result.status === 'found' &&
            result.text !== undefined &&
            result.rating !== undefined
          ) {
            finishFound(result.text, result.rating, result.seed);
            return;
          }
        }
        round = currentRound + 1;
        nextRound = round;
        runRound();
      };
      roundWorkers.forEach((worker, index) => {
        const seed = seeds[index] ?? baseSeed;
        sendAttempt(
          worker,
          seed,
          maxWork,
          (result) => {
            if (settled) return;
            results.set(index, result);
            resolveRound();
          },
          strategyFor(options.difficulty, index),
        );
      });
    };

    runRound();
  } else {
    const maxWorkers = randomWorkers();
    let spawnedWorkers = 0;

    const nextRandomStream = (): RandomStream => {
      const stream = randomStreams[nextStreamCursor % randomStreams.length];
      nextStreamCursor = (nextStreamCursor + 1) % randomStreams.length;
      if (stream === undefined) {
        throw new Error('No logical generation stream is available.');
      }
      return stream;
    };

    const runRandomAttempt = (worker: Worker): void => {
      if (settled) return;
      const stream = nextRandomStream();
      const attemptIndex = stream.nextAttempt;
      stream.nextAttempt += 1;
      const seed = deriveSeed(baseSeed, stream.streamIndex, attemptIndex);
      const maxWork = workBudgetFor(options.size, options.difficulty, attemptIndex);
      sendAttempt(
        worker,
        seed,
        maxWork,
        (result) => {
          if (settled) return;
          if (
            result.status === 'found' &&
            result.text !== undefined &&
            result.rating !== undefined
          ) {
            finishFound(result.text, result.rating, result.seed);
            return;
          }
          runRandomAttempt(worker);
        },
        strategyFor(options.difficulty, stream.streamIndex),
      );
    };

    const spawnRandomWorker = (): void => {
      if (settled || spawnedWorkers >= maxWorkers) return;
      spawnedWorkers += 1;
      const worker = spawnWorker();
      runRandomAttempt(worker);
    };

    const hedge = (): void => {
      if (settled) return;
      if (spawnedWorkers < maxWorkers) {
        spawnRandomWorker();
      }
      if (spawnedWorkers < maxWorkers) {
        timers.push(window.setTimeout(hedge, HEDGE_DELAY_MS));
      }
    };

    spawnRandomWorker();
    if (spawnedWorkers < maxWorkers) {
      timers.push(window.setTimeout(hedge, HEDGE_DELAY_MS));
    }
  }
  return {
    promise,
    cancel: () => {
      if (settled) return;
      settled = true;
      clearTimers();
      terminateWorkers();
      rejectPromise(new Error('Generation cancelled.'));
    },
    snapshot,
  };
}
