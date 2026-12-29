import { parentPort } from 'node:worker_threads';
import { solveExhaustiveFast } from '../src/core/exhaustive';
import { generateRated, generateTargeted } from '../src/core/generator';
import type { GrowthMode, TargetedSeedMode } from '../src/core/generator';
import { parseLevel } from '../src/core/level';
import type { Level, Puzzle } from '../src/core/model';
import { rate, ratingLabel, ratingScore } from '../src/core/rating';
import { serializeLevel } from '../src/core/serialize';
import type { SolverTier } from '../src/core/solver';
import { canonicalPartitionKey, shapeStats } from './pack-utils';

export interface GenerateJob {
  readonly type: 'generate';
  readonly id: string;
  readonly levelId: string;
  readonly size: number;
  readonly seed: number;
  readonly targetTier: SolverTier;
  readonly strategy?: 'rated' | 'pool';
  readonly maxScore?: number;
  readonly seedMode?: TargetedSeedMode;
  readonly growthMode?: GrowthMode;
  readonly maxWork?: number;
}

export interface MutateJob {
  readonly type: 'mutate';
  readonly id: string;
  readonly levelId: string;
  readonly levelText: string;
  readonly steps: number;
  readonly seed: number;
}

export type PackWorkerJob = GenerateJob | MutateJob;

export interface PackWorkerResult {
  readonly type: 'result';
  readonly id: string;
  readonly status: 'found' | 'failed';
  readonly reason?: string;
  readonly ratingLabel?: string;
  readonly score?: number;
  readonly max?: boolean;
  readonly ratingStatus?: string;
  readonly work?: number;
  readonly ms: number;
  readonly text?: string;
  readonly canonical?: string;
  readonly shape?: ReturnType<typeof shapeStats>;
}

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function randomInt(rng: Rng, limit: number): number {
  return Math.floor(rng() * limit);
}

function neighbours(size: number, row: number, column: number): number[] {
  const out: number[] = [];
  if (row > 0) out.push((row - 1) * size + column);
  if (row + 1 < size) out.push((row + 1) * size + column);
  if (column > 0) out.push(row * size + column - 1);
  if (column + 1 < size) out.push(row * size + column + 1);
  return out;
}

function sourceStaysConnected(
  colors: readonly (readonly number[])[],
  size: number,
  row: number,
  column: number,
): boolean {
  const color = colors[row]?.[column];
  if (color === undefined) return false;
  let count = 0;
  let start = -1;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (colors[r]?.[c] === color && !(r === row && c === column)) {
        count += 1;
        if (start < 0) start = r * size + c;
      }
    }
  }
  if (count === 0 || start < 0) return false;
  const seen = new Set<number>([start]);
  const stack = [start];
  while (stack.length > 0) {
    const cell = stack.pop();
    if (cell === undefined) break;
    const r = Math.floor(cell / size);
    const c = cell % size;
    for (const next of neighbours(size, r, c)) {
      const nr = Math.floor(next / size);
      const nc = next % size;
      if (colors[nr]?.[nc] === color && !(nr === row && nc === column) && !seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return seen.size === count;
}

function mutate(level: Level, steps: number, rng: Rng): Level | undefined {
  const size = level.puzzle.size;
  const colors = level.puzzle.colors.map((row) => [...row]);
  const solution = level.solution;
  if (solution === undefined) return undefined;
  const stars = new Set(solution.map((column, row) => row * size + column));

  for (let step = 0; step < steps; step += 1) {
    const candidates: { row: number; column: number; color: number }[] = [];
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        if (stars.has(row * size + column)) continue;
        const from = colors[row]?.[column];
        if (from === undefined || !sourceStaysConnected(colors, size, row, column)) continue;
        for (const next of neighbours(size, row, column)) {
          const nr = Math.floor(next / size);
          const nc = next % size;
          const to = colors[nr]?.[nc];
          if (to !== undefined && to !== from) {
            candidates.push({ row, column, color: to });
          }
        }
      }
    }
    if (candidates.length === 0) return undefined;
    let applied = false;
    for (let attempt = 0; attempt < 16 && !applied; attempt += 1) {
      const move = candidates[randomInt(rng, candidates.length)];
      if (move === undefined) break;
      const previous = colors[move.row]?.[move.column];
      if (previous === undefined) continue;
      colors[move.row]![move.column] = move.color;
      const puzzle: Puzzle = { size, colors, connectivity: 'connected4' };
      const unique = solveExhaustiveFast(puzzle, { maxNodes: 5_000_000 });
      if (unique.status === 'unique') {
        applied = true;
      } else {
        colors[move.row]![move.column] = previous;
      }
    }
    if (!applied) return undefined;
  }

  return {
    puzzle: { size, colors, connectivity: 'connected4' },
    solution,
  };
}

function resultFromLevel(
  job: PackWorkerJob,
  level: Level,
  rating: ReturnType<typeof rate>,
  elapsedMs: number,
  work?: number,
): PackWorkerResult {
  const label = ratingLabel(rating);
  return {
    type: 'result',
    id: job.id,
    status: 'found',
    ratingLabel: label,
    score: ratingScore(rating),
    max: rating.max,
    ratingStatus: rating.status,
    ...(work === undefined ? {} : { work }),
    ms: elapsedMs,
    text: serializeLevel(level, job.levelId),
    canonical: canonicalPartitionKey(level.puzzle),
    shape: shapeStats(level),
  };
}

function handleJob(job: PackWorkerJob): PackWorkerResult {
  const started = performance.now();
  if (job.type === 'mutate') {
    const level = parseLevel(job.levelText);
    const mutated = mutate(level, job.steps, mulberry32(job.seed));
    if (mutated === undefined) {
      return {
        type: 'result',
        id: job.id,
        status: 'failed',
        reason: 'mutation failed',
        ms: performance.now() - started,
      };
    }
    const rating = rate(mutated.puzzle, { assumeUnique: true });
    return resultFromLevel(job, mutated, rating, performance.now() - started);
  }

  const common = {
    size: job.size,
    seed: job.seed,
    rateResult: true,
    ...(job.seedMode === undefined ? {} : { seedMode: job.seedMode }),
    ...(job.growthMode === undefined ? {} : { growthMode: job.growthMode }),
    ...(job.maxWork === undefined ? {} : { maxWork: job.maxWork }),
  };
  const result =
    job.strategy === 'pool'
      ? generateTargeted({
          ...common,
          maxAttempts: 6,
          maxMoves: 120,
        })
      : generateRated({
          ...common,
          targetTier: job.targetTier,
          ...(job.maxScore === undefined ? {} : { maxScore: job.maxScore }),
        });
  const elapsed = performance.now() - started;
  if (
    result.status !== 'found' ||
    result.level === undefined ||
    result.rating === undefined ||
    result.rating.status !== 'rated'
  ) {
    return {
      type: 'result',
      id: job.id,
      status: 'failed',
      ...(result.reason === undefined ? {} : { reason: result.reason }),
      ...(result.metrics.work === undefined ? {} : { work: result.metrics.work }),
      ms: elapsed,
    };
  }
  return resultFromLevel(job, result.level, result.rating, elapsed, result.metrics.work);
}

if (parentPort !== null) {
  parentPort.on('message', (job: PackWorkerJob) => {
    parentPort?.postMessage(handleJob(job));
  });
}
