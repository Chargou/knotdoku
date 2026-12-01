import { mkdirSync, writeFileSync } from 'node:fs';
import { generateRated } from '../src/core/generator';
import type { GrowthMode, TargetedSeedMode } from '../src/core/generator';
import { ratingLabel, ratingScore } from '../src/core/rating';
import type { SolverTier } from '../src/core/solver';
import { validateLevel } from '../src/core/validation';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

interface Mode {
  readonly label: string;
  readonly seedMode: TargetedSeedMode;
  readonly growthMode: GrowthMode;
}

const MODES: readonly Mode[] = [
  { label: 'connected-varied', seedMode: 'connected', growthMode: 'varied' },
  { label: 'connected-extreme', seedMode: 'connected', growthMode: 'extreme' },
  { label: 'sprawl-extreme', seedMode: 'sprawl', growthMode: 'extreme' },
  { label: 'maze-varied', seedMode: 'maze', growthMode: 'varied' },
  { label: 'maze-extreme', seedMode: 'maze', growthMode: 'extreme' },
  { label: 'path-varied', seedMode: 'path', growthMode: 'varied' },
  { label: 'spiral-varied', seedMode: 'spiral', growthMode: 'varied' },
  { label: 'wavy-varied', seedMode: 'wavy', growthMode: 'varied' },
];

interface Entry {
  readonly file: string;
  readonly id: string;
  readonly size: number;
  readonly rating: string;
  readonly score: number;
  readonly seed: number;
  readonly mode: string;
  readonly bucket: string;
  readonly sizes: readonly number[];
  readonly min: number;
  readonly median: number;
  readonly maxSize: number;
  readonly small: number;
  readonly attempts: number;
  readonly moves: number;
  readonly oracleNodes: number;
  readonly ms: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function bucketOf(sizes: readonly number[]): string {
  const small = sizes.filter((size) => size <= 3).length;
  const minBucket = sizes.some((size) => size === 1)
    ? 'one'
    : sizes.some((size) => size === 2)
      ? 'two'
      : 'wide';
  const maxBucket = Math.max(...sizes) >= 30 ? 'big' : Math.max(...sizes) >= 20 ? 'mid' : 'flat';
  return `${minBucket}-${maxBucket}-s${Math.min(small, 4)}`;
}

function serialize(
  size: number,
  level: NonNullable<ReturnType<typeof generateRated>['level']>,
): string {
  const colors = level.puzzle.colors
    .map((row) => row.map((color) => LETTERS[color] ?? '?').join(''))
    .join('\n');
  const solution = level.solution;
  if (solution === undefined) {
    throw new Error('generated level has no solution');
  }
  const pins = solution
    .map((column) => {
      const cells = Array<string>(size).fill('.');
      cells[column] = '*';
      return cells.join('');
    })
    .join('\n');
  return `colors\n${colors}\n\npins\n${pins}\n`;
}

function main(): void {
  const args = process.argv.slice(2);
  const size = Number(args[0] ?? 11);
  const requestedTier = Number(args[1] ?? 6);
  const minTier = (
    Number.isFinite(requestedTier) ? Math.max(0, Math.min(8, Math.floor(requestedTier))) : 6
  ) as SolverTier;
  const count = Number(args[2] ?? 12);
  const outDir = args[3] ?? 'analysis/generated-hard/diverse';
  const maxSeeds = Number(args[4] ?? 200);
  mkdirSync(outDir, { recursive: true });
  const entries: Entry[] = [];
  const buckets = new Set<string>();

  for (let seed = 1; seed <= maxSeeds && entries.length < count; seed += 1) {
    const mode = MODES[(seed - 1) % MODES.length];
    if (mode === undefined) {
      continue;
    }
    const started = performance.now();
    const result = generateRated({
      size,
      seed,
      targetTier: minTier,
      growthMode: mode.growthMode,
      seedMode: mode.seedMode,
      rateResult: true,
    });
    const ms = Math.round(performance.now() - started);
    if (result.status !== 'found' || result.level === undefined || result.rating === undefined) {
      continue;
    }
    const score = ratingScore(result.rating);
    if (score < minTier) {
      continue;
    }
    const sizes = Array.from(
      { length: size },
      (_, color) =>
        result.level!.puzzle.colors.flat().filter((cellColor) => cellColor === color).length,
    );
    const bucket = `${mode.label}-${bucketOf(sizes)}`;
    if (buckets.has(bucket)) {
      continue;
    }
    const validation = validateLevel(result.level);
    if (!validation.ok || validation.uniqueness?.status !== 'unique') {
      continue;
    }
    buckets.add(bucket);
    const id = `diverse-${size}-${String(seed).padStart(3, '0')}-${mode.label}`;
    const file = `${id}.kdoku`;
    const header = [
      '# generated diverse hard-level sample',
      `# rating: ${ratingLabel(result.rating)}`,
      `# seed: ${seed}`,
      `# mode: ${mode.label}`,
      `# bucket: ${bucket}`,
      `# sizes: ${sizes.join(',')}`,
      '',
      'format knotdoku-level',
      'version 1',
      `id ${id}`,
      `size ${size}`,
      'regions connected4',
      '',
    ].join('\n');
    writeFileSync(`${outDir}/${file}`, `${header}${serialize(size, result.level)}`, 'utf8');
    const entry: Entry = {
      file,
      id,
      size,
      rating: ratingLabel(result.rating),
      score,
      seed,
      mode: mode.label,
      bucket,
      sizes,
      min: Math.min(...sizes),
      median: median(sizes),
      maxSize: Math.max(...sizes),
      small: sizes.filter((value) => value <= 3).length,
      attempts: result.metrics.attempts,
      moves: result.metrics.moves,
      oracleNodes: result.metrics.oracleNodes ?? 0,
      ms,
    };
    entries.push(entry);
    console.log(JSON.stringify(entry));
  }

  writeFileSync(
    `${outDir}/manifest.json`,
    `${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        size,
        minTier,
        requested: count,
        levels: entries,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  console.log(`wrote ${entries.length} diverse levels to ${outDir}`);
  if (entries.length < count) {
    process.exitCode = 1;
  }
}

main();
