import { generateRated } from '../src/core/generator';
import type { GrowthMode, RatedGeneratorOptions, TargetedSeedMode } from '../src/core/generator';
import { ratingLabel } from '../src/core/rating';
import type { SolverTier } from '../src/core/solver';

interface Method {
  readonly name: string;
  readonly seedMode: TargetedSeedMode;
  readonly growthMode: GrowthMode;
  readonly extra?: Partial<RatedGeneratorOptions>;
}

const METHODS: readonly Method[] = [
  { name: 'connected-varied', seedMode: 'connected', growthMode: 'varied' },
  { name: 'connected-extreme', seedMode: 'connected', growthMode: 'extreme' },
  { name: 'sprawl-extreme', seedMode: 'sprawl', growthMode: 'extreme' },
  { name: 'wavy-varied', seedMode: 'wavy', growthMode: 'varied' },
  { name: 'maze-varied', seedMode: 'maze', growthMode: 'varied' },
  { name: 'maze-extreme', seedMode: 'maze', growthMode: 'extreme' },
  { name: 'path-varied', seedMode: 'path', growthMode: 'varied' },
  { name: 'spiral-varied', seedMode: 'spiral', growthMode: 'varied' },
  {
    name: 'connected-varied + old search',
    seedMode: 'connected',
    growthMode: 'varied',
    extra: { lookahead: 1, warmRestarts: 0, maxHillMoves: 300, maxCandidates: 1 },
  },
  {
    name: 'connected-varied + no warm restarts',
    seedMode: 'connected',
    growthMode: 'varied',
    extra: { lookahead: 6, warmRestarts: 0, maxHillMoves: 30 },
  },
];

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function std(values: readonly number[]): number {
  if (values.length < 2) {
    return 0;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(
    values.reduce((sum, value) => sum + (value - mean) * (value - mean), 0) / (values.length - 1),
  );
}

function main(): void {
  const args = process.argv.slice(2);
  const size = Number(args[0] ?? 11);
  const requestedTarget = Number(args[1] ?? 6);
  const target = (
    Number.isFinite(requestedTarget) ? Math.max(0, Math.min(8, Math.floor(requestedTarget))) : 6
  ) as SolverTier;
  const seeds = Number(args[2] ?? 12);

  interface Row {
    method: string;
    exact: number;
    successRate: number;
    reliability: string;
    tiers: Record<string, number>;
    median: number;
    mean: number;
    max: number;
    std: number;
    d7: number;
  }
  const rows: Row[] = [];

  for (const method of METHODS) {
    const successTimes: number[] = [];
    const tiers: Record<string, number> = {};
    let exact = 0;
    let d7 = 0;
    for (let seed = 1; seed <= seeds; seed += 1) {
      const started = performance.now();
      const result = generateRated({
        size,
        seed,
        targetTier: target,
        seedMode: method.seedMode,
        growthMode: method.growthMode,
        rateResult: true,
        ...method.extra,
      });
      const elapsed = performance.now() - started;
      if (result.status === 'found' && result.rating !== undefined) {
        const label = ratingLabel(result.rating);
        tiers[label] = (tiers[label] ?? 0) + 1;
        if (
          result.rating.max ||
          (typeof result.rating.rating === 'number' && result.rating.rating >= 7)
        ) {
          d7 += 1;
        }
        if (
          typeof result.rating.rating === 'number' &&
          result.rating.rating === target &&
          !result.rating.max
        ) {
          exact += 1;
          successTimes.push(elapsed);
        }
      } else {
        tiers.failed = (tiers.failed ?? 0) + 1;
      }
    }
    const successRate = exact / seeds;
    rows.push({
      method: method.name,
      exact,
      successRate,
      reliability: successRate >= 0.8 ? 'works' : successRate >= 0.5 ? 'mixed' : 'often fails',
      tiers,
      median: median(successTimes),
      mean: successTimes.reduce((sum, value) => sum + value, 0) / Math.max(1, successTimes.length),
      max: successTimes.length > 0 ? Math.max(...successTimes) : 0,
      std: std(successTimes),
      d7,
    });
  }

  rows.sort((a, b) => a.median - b.median);
  console.log(`Size ${size}, target D${target}, ${seeds} seeds per method. Times in seconds.`);
  console.log('');
  console.log(
    '| method | D6 success | D6 median | D6 mean | D6 max | D6 std | D7 seen | reliability |',
  );
  console.log('|---|---:|---:|---:|---:|---:|---:|---|');
  for (const row of rows) {
    console.log(
      `| ${row.method} | ${row.exact}/${seeds} (${Math.round(row.successRate * 100)}%) | ${(row.median / 1000).toFixed(2)} | ${(row.mean / 1000).toFixed(2)} | ${(row.max / 1000).toFixed(2)} | ${(row.std / 1000).toFixed(2)} | ${row.d7} | ${row.reliability} |`,
    );
  }
}

main();
