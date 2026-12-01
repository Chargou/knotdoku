import { mkdirSync, writeFileSync } from 'node:fs';
import { generateRated } from '../src/core/generator';
import type { GrowthMode, TargetedSeedMode } from '../src/core/generator';
import { ratingLabel } from '../src/core/rating';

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
  { label: 'wavy-varied', seedMode: 'wavy', growthMode: 'varied' },
  { label: 'maze-varied', seedMode: 'maze', growthMode: 'varied' },
  { label: 'maze-extreme', seedMode: 'maze', growthMode: 'extreme' },
];

interface Entry {
  readonly file: string;
  readonly id: string;
  readonly size: number;
  readonly rating: string;
  readonly seed: number;
  readonly mode: string;
  readonly sizes: readonly number[];
  readonly min: number;
  readonly median: number;
  readonly max: number;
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
  const count = Number(args[0] ?? 16);
  const outDir = args[1] ?? 'analysis/generated-hard/11x11-d6';
  const maxSeeds = Number(args[2] ?? 120);
  mkdirSync(outDir, { recursive: true });
  const entries: Entry[] = [];

  for (let seed = 1; seed <= maxSeeds && entries.length < count; seed += 1) {
    const mode = MODES[(seed - 1) % MODES.length];
    if (mode === undefined) {
      continue;
    }
    const started = performance.now();
    const result = generateRated({
      size: 11,
      seed,
      targetTier: 6,
      maxCandidates: 4,
      maxHillMoves: 300,
      growthMode: mode.growthMode,
      seedMode: mode.seedMode,
      rateResult: true,
    });
    const ms = Math.round(performance.now() - started);
    if (result.status !== 'found' || result.level === undefined || result.rating === undefined) {
      continue;
    }
    if (ratingLabel(result.rating) !== 'D6') {
      continue;
    }
    const solution = result.level.solution;
    if (solution === undefined) {
      continue;
    }
    const sizes = Array.from(
      { length: 11 },
      (_, color) =>
        result.level!.puzzle.colors.flat().filter((cellColor) => cellColor === color).length,
    );
    const id = `gen11-d6-${String(seed).padStart(3, '0')}-${mode.label}`;
    const file = `${id}.kdoku`;
    const header = [
      '# generated D6 11x11 sample',
      '# rating: D6',
      `# seed: ${seed}`,
      `# mode: ${mode.label}`,
      `# sizes: ${sizes.join(',')}`,
      '',
      'format knotdoku-level',
      'version 1',
      `id ${id}`,
      'size 11',
      'regions connected4',
      '',
    ].join('\n');
    writeFileSync(`${outDir}/${file}`, `${header}${serialize(11, result.level)}`, 'utf8');
    const entry: Entry = {
      file,
      id,
      size: 11,
      rating: 'D6',
      seed,
      mode: mode.label,
      sizes,
      min: Math.min(...sizes),
      median: median(sizes),
      max: Math.max(...sizes),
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
    `${JSON.stringify({ generatedAt: new Date().toISOString(), requested: count, target: 'D6', levels: entries }, null, 2)}\n`,
    'utf8',
  );
  console.log(`wrote ${entries.length} D6 11x11 levels to ${outDir}`);
  if (entries.length < count) {
    process.exitCode = 1;
  }
}

main();
