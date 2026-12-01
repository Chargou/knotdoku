import { mkdirSync, writeFileSync } from 'node:fs';
import { generateRated } from '../src/core/generator';
import type { SolverTier } from '../src/core/solver';
import { ratingLabel } from '../src/core/rating';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

interface Entry {
  file: string;
  id: string;
  size: number;
  rating: string;
  seed: number;
  sizes: number[];
  min: number;
  median: number;
  max: number;
  attempts: number;
  moves: number;
  oracleNodes: number;
  ms: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function serialize(
  size: number,
  result: NonNullable<ReturnType<typeof generateRated>['level']>,
): string {
  const colors = result.puzzle.colors
    .map((row) => row.map((color) => LETTERS[color] ?? '?').join(''))
    .join('\n');
  const solution = result.solution;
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
  const targetTier = Number(args[1] ?? 4) as SolverTier;
  const count = Number(args[2] ?? 4);
  const outDir = args[3] ?? 'analysis/generated-hard';
  const maxSeeds = Number(args[4] ?? count * 20);
  mkdirSync(outDir, { recursive: true });

  const entries: Entry[] = [];
  for (let seed = 1; seed <= maxSeeds && entries.length < count; seed += 1) {
    const t = performance.now();
    const result = generateRated({
      size,
      seed,
      targetTier,
      maxCandidates: 4,
      maxHillMoves: 300,
      rateResult: true,
      growthMode: 'extreme',
      seedMode: seed % 3 === 0 ? 'sprawl' : 'connected',
    });
    const ms = performance.now() - t;
    if (result.status !== 'found' || result.level === undefined || result.rating === undefined) {
      continue;
    }
    const solution = result.level.solution;
    if (solution === undefined) {
      continue;
    }
    const sizes = Array.from(
      { length: size },
      (_, color) =>
        result.level!.puzzle.colors.flat().filter((cellColor) => cellColor === color).length,
    );
    const rating = ratingLabel(result.rating);
    const id = `generated-${size}-${rating.replace(/[^A-Za-z0-9.]+/g, '-')}-${seed}`;
    const file = `${id}.kdoku`;
    const header = [
      '# generated hard-level sample',
      `# rating: ${rating}`,
      `# seed: ${seed}`,
      `# method: targeted rated (${seed % 3 === 0 ? 'sprawl' : 'connected'}, extreme)`,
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
    entries.push({
      file,
      id,
      size,
      rating,
      seed,
      sizes,
      min: Math.min(...sizes),
      median: median(sizes),
      max: Math.max(...sizes),
      attempts: result.metrics.attempts,
      moves: result.metrics.moves,
      oracleNodes: result.metrics.oracleNodes ?? 0,
      ms: Math.round(ms),
    });
    console.log(JSON.stringify(entries[entries.length - 1]));
  }

  writeFileSync(
    `${outDir}/manifest.json`,
    `${JSON.stringify({ generatedAt: new Date().toISOString(), targetTier, requested: count, levels: entries }, null, 2)}\n`,
    'utf8',
  );
  console.log(`wrote ${entries.length} levels to ${outDir}`);
  if (entries.length < count) {
    process.exitCode = 1;
  }
}

main();
