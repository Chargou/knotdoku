import { solveExhaustive } from '../src/core/exhaustive';
import { rate, ratingLabel } from '../src/core/rating';
import type { Puzzle } from '../src/core/model';

type Mode = 'uniform' | 'balanced';

interface RunConfig {
  readonly size: number;
  readonly mode: Mode;
  readonly samples: number;
  readonly seed: number;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function randomGrid(size: number, mode: Mode, rng: () => number): number[][] {
  if (mode === 'balanced') {
    const pool: number[] = [];
    for (let color = 0; color < size; color += 1) {
      for (let count = 0; count < size; count += 1) {
        pool.push(color);
      }
    }
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(rng() * (index + 1));
      const current = pool[index];
      const other = pool[swap];
      if (current !== undefined && other !== undefined) {
        pool[index] = other;
        pool[swap] = current;
      }
    }
    return Array.from({ length: size }, (_, row) => pool.slice(row * size, (row + 1) * size));
  }

  for (;;) {
    const grid = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => Math.floor(rng() * size)),
    );
    if (new Set(grid.flat()).size === size) {
      return grid;
    }
  }
}

function run(config: RunConfig): void {
  const rng = mulberry32(config.seed);
  const ratings = new Map<string, number>();
  let unique = 0;
  let multiple = 0;
  let none = 0;
  let unknown = 0;
  const start = performance.now();

  for (let sample = 0; sample < config.samples; sample += 1) {
    const puzzle: Puzzle = {
      size: config.size,
      colors: randomGrid(config.size, config.mode, rng),
      connectivity: 'any',
    };
    const result = solveExhaustive(puzzle, { maxSolutions: 2, maxNodes: 10_000_000 });
    if (result.status === 'unique') {
      unique += 1;
      const rating = rate(puzzle, { assumeUnique: true });
      const label = ratingLabel(rating);
      ratings.set(label, (ratings.get(label) ?? 0) + 1);
    } else if (result.status === 'multiple') {
      multiple += 1;
    } else if (result.status === 'none') {
      none += 1;
    } else {
      unknown += 1;
    }
  }

  console.log(
    JSON.stringify({
      n: config.size,
      mode: config.mode,
      samples: config.samples,
      unique,
      multiple,
      none,
      unknown,
      uniqueRate: unique / config.samples,
      ms: Math.round(performance.now() - start),
      ratings: Object.fromEntries([...ratings.entries()].sort()),
    }),
  );
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.length >= 3) {
    const size = Number(args[0]);
    const mode = args[1] === 'balanced' ? 'balanced' : 'uniform';
    const samples = Number(args[2]);
    const seed = Number(args[3] ?? 1);
    if (!Number.isInteger(size) || !Number.isInteger(samples) || samples < 1) {
      console.error('usage: npm run stats:random -- <size> [uniform|balanced] <samples> [seed]');
      process.exitCode = 2;
      return;
    }
    run({ size, mode, samples, seed });
    return;
  }

  const matrix: RunConfig[] = [
    { size: 5, mode: 'uniform', samples: 5000, seed: 106 },
    { size: 5, mode: 'balanced', samples: 5000, seed: 206 },
    { size: 6, mode: 'uniform', samples: 5000, seed: 107 },
    { size: 6, mode: 'balanced', samples: 5000, seed: 207 },
    { size: 7, mode: 'uniform', samples: 1000, seed: 108 },
    { size: 7, mode: 'balanced', samples: 1000, seed: 208 },
    { size: 8, mode: 'uniform', samples: 5000, seed: 309 },
    { size: 8, mode: 'balanced', samples: 5000, seed: 409 },
    { size: 9, mode: 'uniform', samples: 5000, seed: 310 },
    { size: 9, mode: 'balanced', samples: 5000, seed: 410 },
    { size: 10, mode: 'uniform', samples: 1000, seed: 311 },
    { size: 10, mode: 'balanced', samples: 1000, seed: 411 },
  ];
  for (const config of matrix) {
    run(config);
  }
}

main();
