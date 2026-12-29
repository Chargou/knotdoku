import { generateRated, deriveSeed } from '../src/core/generator';
import type {
  GeneratorPhase,
  GrowthMode,
  TargetedSeedMode,
  WorkBreakdown,
} from '../src/core/generator';
import { ratingLabel } from '../src/core/rating';
import { acceptsDifficultyRating } from '../src/workers/difficulty';
import type { Difficulty } from '../src/workers/difficulty';
import { workBudgetFor } from '../src/ui/generate-client';

const TARGET_TIER: Record<Difficulty, 0 | 3 | 5 | 7> = {
  easy: 0,
  tricky: 3,
  hard: 5,
  expert: 7,
};

interface Options {
  readonly sizes: number[];
  readonly difficulties: Difficulty[];
  readonly trials: number;
  readonly timeoutMs: number;
  readonly budgetFactor: number;
  readonly seedMode?: TargetedSeedMode;
  readonly growthMode?: GrowthMode;
  readonly json: boolean;
}

function parseArgs(argv: string[]): Options {
  const get = (name: string, fallback: string): string => {
    const prefix = `--${name}=`;
    const match = argv.find((arg) => arg.startsWith(prefix));
    return match === undefined ? fallback : match.slice(prefix.length);
  };
  const seedMode = get('seed-mode', '');
  const growthMode = get('growth-mode', '');
  return {
    sizes: get('sizes', '9')
      .split(',')
      .map(Number)
      .filter((value) => Number.isInteger(value) && value >= 5),
    difficulties: get('difficulties', 'tricky')
      .split(',')
      .filter((value): value is Difficulty => ['easy', 'tricky', 'hard', 'expert'].includes(value)),
    trials: Math.max(1, Number(get('trials', '5'))),
    timeoutMs: Math.max(1000, Number(get('timeout-ms', '300000'))),
    budgetFactor: Math.max(0.05, Number(get('budget-factor', '1'))),
    ...(seedMode.length > 0 ? { seedMode: seedMode as TargetedSeedMode } : {}),
    ...(growthMode.length > 0 ? { growthMode: growthMode as GrowthMode } : {}),
    json: argv.includes('--json'),
  };
}

function percentile(sorted: readonly number[], quantile: number): number {
  if (sorted.length === 0) return 0;
  const position = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor((sorted.length - 1) * quantile)),
  );
  return sorted[position] ?? 0;
}

function emptyBreakdown(): WorkBreakdown {
  return {
    oracleNodes: 0,
    oracleCalls: 0,
    solverAnalyses: 0,
    solverAnalysisCells: 0,
    solverPropagations: 0,
    solverHypotheses: 0,
    solverClusterMasks: 0,
    solverD8Nodes: 0,
    solverSteps: 0,
    solverCalls: 0,
  };
}

function addBreakdown(target: WorkBreakdown, source: WorkBreakdown | undefined): void {
  if (source === undefined) return;
  target.oracleNodes += source.oracleNodes;
  target.oracleCalls += source.oracleCalls;
  target.solverAnalyses += source.solverAnalyses;
  target.solverAnalysisCells += source.solverAnalysisCells;
  target.solverPropagations += source.solverPropagations;
  target.solverHypotheses += source.solverHypotheses;
  target.solverClusterMasks += source.solverClusterMasks;
  target.solverD8Nodes += source.solverD8Nodes;
  target.solverSteps += source.solverSteps;
  target.solverCalls += source.solverCalls;
}

interface ShapeStats {
  readonly min: number;
  readonly median: number;
  readonly maxSize: number;
  readonly small: number;
  readonly perimeterPerCell: number;
  readonly leafRatio: number;
  readonly sizeEntropy: number;
  readonly cycleRank: number;
}

interface TrialResult {
  readonly size: number;
  readonly difficulty: Difficulty;
  readonly wallMs: number;
  readonly attempts: number;
  readonly work: number;
  readonly success: boolean;
  readonly rating: string;
  readonly phases: Record<GeneratorPhase, number>;
  readonly breakdown: WorkBreakdown;
  readonly shape?: ShapeStats;
}

function medianValue(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function shapeStats(level: NonNullable<ReturnType<typeof generateRated>['level']>): ShapeStats {
  const puzzle = level.puzzle;
  const size = puzzle.size;
  const sizes = Array.from(
    { length: size },
    (_, color) => puzzle.colors.flat().filter((cellColor) => cellColor === color).length,
  );
  let perimeter = 0;
  let leafCells = 0;
  const adjacency = Array.from({ length: size }, () => new Set<number>());
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const color = puzzle.colors[row]?.[column];
      if (color === undefined) continue;
      const neighbours = [
        [row - 1, column],
        [row + 1, column],
        [row, column - 1],
        [row, column + 1],
      ] as const;
      let same = 0;
      for (const [nr, nc] of neighbours) {
        if (nr < 0 || nc < 0 || nr >= size || nc >= size) {
          perimeter += 1;
          continue;
        }
        const other = puzzle.colors[nr]?.[nc];
        if (other === color) {
          same += 1;
        } else {
          perimeter += 1;
          if (other !== undefined) adjacency[color]?.add(other);
        }
      }
      if (same === 1) leafCells += 1;
    }
  }
  const seen = new Set<number>();
  let components = 0;
  for (let color = 0; color < size; color += 1) {
    if (seen.has(color)) continue;
    components += 1;
    const stack = [color];
    seen.add(color);
    while (stack.length > 0) {
      const current = stack.pop();
      if (current === undefined) continue;
      for (const next of adjacency[current] ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
  }
  const edges = adjacency.reduce((sum, set) => sum + set.size, 0) / 2;
  const total = size * size;
  const probabilities = sizes.map((sizeValue) => sizeValue / total);
  const entropy = -probabilities.reduce((sum, p) => sum + (p > 0 ? p * Math.log(p) : 0), 0);
  return {
    min: Math.min(...sizes),
    median: medianValue(sizes),
    maxSize: Math.max(...sizes),
    small: sizes.filter((sizeValue) => sizeValue <= 3).length,
    perimeterPerCell: perimeter / total,
    leafRatio: leafCells / total,
    sizeEntropy: entropy,
    cycleRank: edges - size + components,
  };
}

function emptyPhases(): Record<GeneratorPhase, number> {
  return { seed: 0, repair: 0, oracle: 0, solver: 0, rating: 0 };
}

function runTrial(
  size: number,
  difficulty: Difficulty,
  trial: number,
  options: Options,
): TrialResult {
  const baseSeed = 1000 + trial;
  const started = performance.now();
  let attempts = 0;
  let work = 0;
  const phases = emptyPhases();
  const breakdown = emptyBreakdown();
  let success = false;
  let rating = 'failed';
  let shape: ShapeStats | undefined;
  const targetTier = TARGET_TIER[difficulty];

  while (performance.now() - started < options.timeoutMs) {
    const attemptIndex = attempts;
    attempts += 1;
    const attemptStart = performance.now();
    const result = generateRated({
      size,
      seed: deriveSeed(baseSeed, 0, attemptIndex),
      targetTier,
      rateResult: true,
      maxWork: workBudgetFor(size, difficulty, attemptIndex) * options.budgetFactor,
      profile: (phase, elapsedMs) => {
        phases[phase] += elapsedMs;
      },
    });
    work += result.metrics.work ?? 0;
    addBreakdown(breakdown, result.metrics.workBreakdown);
    if (
      result.status === 'found' &&
      result.rating !== undefined &&
      acceptsDifficultyRating(difficulty, result.rating)
    ) {
      success = true;
      rating = ratingLabel(result.rating);
      if (result.level !== undefined) shape = shapeStats(result.level);
      break;
    }
    if (performance.now() - attemptStart > options.timeoutMs) {
      break;
    }
  }

  return {
    size,
    difficulty,
    wallMs: performance.now() - started,
    attempts,
    work,
    success,
    rating,
    phases,
    breakdown,
    ...(shape === undefined ? {} : { shape }),
  };
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const results: TrialResult[] = [];
  for (const size of options.sizes) {
    for (const difficulty of options.difficulties) {
      for (let trial = 0; trial < options.trials; trial += 1) {
        results.push(runTrial(size, difficulty, trial, options));
      }
    }
  }

  if (options.json) {
    console.log(JSON.stringify({ options, results }, null, 2));
    return;
  }

  const buckets = new Map<string, TrialResult[]>();
  for (const result of results) {
    const key = `${result.size}x${result.size} ${result.difficulty}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(result);
    buckets.set(key, bucket);
  }

  console.log(
    '| bucket | found | median ms | mean ms | p90 ms | p99 ms | max ms | >10x median | attempts (mean) | work (mean) |',
  );
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const [key, bucket] of buckets) {
    const times = bucket.map((trial) => trial.wallMs).sort((a, b) => a - b);
    const found = bucket.filter((trial) => trial.success).length;
    const median = percentile(times, 0.5);
    const outliers = times.filter((time) => time > 10 * median).length;
    const mean = times.reduce((sum, time) => sum + time, 0) / Math.max(1, times.length);
    console.log(
      `| ${key} | ${found}/${bucket.length} | ${median.toFixed(0)} | ${mean.toFixed(0)} | ${percentile(times, 0.9).toFixed(0)} | ${percentile(times, 0.99).toFixed(0)} | ${Math.max(...times).toFixed(0)} | ${outliers}/${bucket.length} | ${(bucket.reduce((sum, trial) => sum + trial.attempts, 0) / bucket.length).toFixed(1)} | ${(bucket.reduce((sum, trial) => sum + trial.work, 0) / bucket.length).toFixed(0)} |`,
    );
  }
  console.log('');
  console.log(
    '| bucket | success | min (med) | max (med) | <=3 (med) | perimeter/cell | leaf ratio | size entropy | cycle rank |',
  );
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const [key, bucket] of buckets) {
    const shapes = bucket
      .map((trial) => trial.shape)
      .filter((value): value is ShapeStats => value !== undefined);
    const med = (pick: (shape: ShapeStats) => number): string =>
      shapes.length === 0 ? '—' : medianValue(shapes.map(pick)).toFixed(2);
    console.log(
      `| ${key} | ${shapes.length}/${bucket.length} | ${med((shape) => shape.min)} | ${med((shape) => shape.maxSize)} | ${med((shape) => shape.small)} | ${med((shape) => shape.perimeterPerCell)} | ${med((shape) => shape.leafRatio)} | ${med((shape) => shape.sizeEntropy)} | ${med((shape) => shape.cycleRank)} |`,
    );
  }
  console.log('');
  const phaseTotals = emptyPhases();
  const breakdownTotals = emptyBreakdown();
  let totalWall = 0;
  for (const result of results) {
    totalWall += result.wallMs;
    for (const phase of Object.keys(phaseTotals) as GeneratorPhase[]) {
      phaseTotals[phase] += result.phases[phase];
    }
    addBreakdown(breakdownTotals, result.breakdown);
  }
  const share = (value: number): string =>
    totalWall === 0 ? '0%' : `${((value / totalWall) * 100).toFixed(1)}%`;
  console.log(
    `Phases: seed ${share(phaseTotals.seed)}, repair ${share(phaseTotals.repair)}, oracle ${share(phaseTotals.oracle)}, solver ${share(phaseTotals.solver)}, rating ${share(phaseTotals.rating)}; total ${totalWall.toFixed(0)} ms`,
  );
  console.log('Raw work breakdown:', JSON.stringify(breakdownTotals));
}

main();
