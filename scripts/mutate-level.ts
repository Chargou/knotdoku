import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseLevel } from '../src/core/level';
import { solveExhaustiveFast } from '../src/core/exhaustive';
import { rate, ratingLabel, ratingScore } from '../src/core/rating';
import type { Level, Puzzle } from '../src/core/model';
import type { SolverTier } from '../src/core/solver';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const randomInt = (rng: Rng, limit: number): number => Math.floor(rng() * limit);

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

function keyOf(level: Level): string {
  return level.puzzle.colors.map((row) => row.join(',')).join('|');
}

function serialize(size: number, level: Level): string {
  const colors = level.puzzle.colors
    .map((row) => row.map((color) => LETTERS[color] ?? '?').join(''))
    .join('\n');
  const solution = level.solution;
  if (solution === undefined) {
    throw new Error('mutated level is missing its solution');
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
  const input = args[0];
  if (input === undefined) {
    throw new Error('usage: mutate-level <input> <target> <count> <outDir> <maxSteps> <seed>');
  }
  const requestedTarget = Number(args[1] ?? 7);
  const target = (
    Number.isFinite(requestedTarget) ? Math.max(0, Math.min(8, Math.floor(requestedTarget))) : 7
  ) as SolverTier;
  const count = Math.max(1, Number(args[2] ?? 10));
  const outDir = args[3] ?? 'analysis/generated-hard/mutated';
  const maxSteps = Math.max(1, Number(args[4] ?? 3));
  const seed = Number(args[5] ?? 1);
  mkdirSync(outDir, { recursive: true });

  let current = parseLevel(readFileSync(input, 'utf8'));
  const size = current.puzzle.size;
  const rng = mulberry32(seed);
  const seen = new Set<string>([keyOf(current)]);
  const saved: { level: Level; rating: string }[] = [];
  let attempts = 0;

  while (saved.length < count && attempts < count * 200) {
    attempts += 1;
    const steps = 1 + randomInt(rng, maxSteps);
    const next = mutate(current, steps, rng);
    if (next === undefined) continue;
    const rating = rate(next.puzzle, { assumeUnique: true });
    const label = ratingLabel(rating);
    const isTarget = ratingScore(rating) === target && !rating.max;
    if (isTarget) {
      const key = keyOf(next);
      if (!seen.has(key)) {
        seen.add(key);
        saved.push({ level: next, rating: label });
        const id = `mutated-${target}-n${size}-s${seed}-${String(saved.length).padStart(2, '0')}`;
        const file = `${outDir}/${id}.kdoku`;
        const header = [
          '# generated by mutating a known hard level',
          `# target: D${target}`,
          `# rating: ${label}`,
          `# source: ${input}`,
          `# seed: ${seed}`,
          `# steps: ${steps}`,
          '',
          'format knotdoku-level',
          'version 1',
          `id ${id}`,
          `size ${size}`,
          'regions connected4',
          '',
        ].join('\n');
        writeFileSync(file, `${header}${serialize(size, next)}`, 'utf8');
        console.log(JSON.stringify({ ok: true, id, rating: label, steps, file }));
      }
      current = next;
    } else if (rng() < 0.15) {
      current = next;
    }
  }

  console.log(
    JSON.stringify({
      ok: saved.length >= count,
      requested: count,
      saved: saved.length,
      attempts,
      outDir,
    }),
  );
  if (saved.length < count) {
    process.exitCode = 2;
  }
}

main();
