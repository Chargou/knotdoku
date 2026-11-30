import { readdirSync, readFileSync } from 'node:fs';
import { parseLevel } from '../src/core/level';
import { rate, ratingLabel } from '../src/core/rating';
import type { Puzzle } from '../src/core/model';

type Cell = [row: number, column: number];

interface LevelStats {
  readonly file: string;
  readonly id: string;
  readonly n: number;
  readonly rating: string;
  readonly sizes: readonly number[];
  readonly min: number;
  readonly median: number;
  readonly max: number;
  readonly line2: number;
  readonly line3: number;
  readonly line4: number;
  readonly t: number;
  readonly l: number;
  readonly s: number;
  readonly i: number;
  readonly square: number;
  readonly single: number;
  readonly domino: number;
  readonly trio: number;
  readonly tetro: number;
}

function cellsFor(puzzle: Puzzle, color: number): Cell[] {
  const cells: Cell[] = [];
  for (let row = 0; row < puzzle.size; row += 1) {
    for (let column = 0; column < puzzle.size; column += 1) {
      if (puzzle.colors[row]?.[column] === color) {
        cells.push([row, column]);
      }
    }
  }
  return cells;
}

function normalize(cells: readonly Cell[]): string {
  const minRow = Math.min(...cells.map(([row]) => row));
  const minColumn = Math.min(...cells.map(([, column]) => column));
  return cells
    .map(([row, column]) => [row - minRow, column - minColumn] as Cell)
    .sort((left, right) => left[0] - right[0] || left[1] - right[1])
    .map(([row, column]) => `${row},${column}`)
    .join(';');
}

function transforms(base: readonly Cell[]): Set<string> {
  const result = new Set<string>();
  for (const mirrored of [false, true]) {
    for (let rotation = 0; rotation < 4; rotation += 1) {
      const cells = base.map(([row, column]) => {
        let x = mirrored ? column : row;
        let y = mirrored ? row : column;
        for (let turn = 0; turn < rotation; turn += 1) {
          const previous = x;
          x = y;
          y = -previous;
        }
        return [x, y] as Cell;
      });
      result.add(normalize(cells));
    }
  }
  return result;
}

const T = transforms([
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 1],
]);
const L = transforms([
  [0, 0],
  [1, 0],
  [2, 0],
  [2, 1],
]);
const S = transforms([
  [0, 1],
  [0, 2],
  [1, 0],
  [1, 1],
]);
const I = transforms([
  [0, 0],
  [0, 1],
  [0, 2],
  [0, 3],
]);
const SQUARE = transforms([
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
]);

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0;
  }
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function collect(): LevelStats[] {
  const levels: LevelStats[] = [];
  const files = readdirSync('levels')
    .filter((file) => file.endsWith('.kdoku'))
    .sort();

  for (const file of files) {
    const level = parseLevel(readFileSync(`levels/${file}`, 'utf8'));
    const puzzle = level.puzzle;
    const sizes = Array.from({ length: puzzle.size }, (_, color) => cellsFor(puzzle, color).length);
    let line2 = 0;
    let line3 = 0;
    let line4 = 0;
    let t = 0;
    let l = 0;
    let s = 0;
    let i = 0;
    let square = 0;

    for (let color = 0; color < puzzle.size; color += 1) {
      const cells = cellsFor(puzzle, color);
      const sameRow = cells.every(([row]) => row === cells[0]?.[0]);
      const sameColumn = cells.every(([, column]) => column === cells[0]?.[1]);
      const line = sameRow || sameColumn;
      if (line && cells.length >= 2) {
        line2 += 1;
      }
      if (line && cells.length >= 3) {
        line3 += 1;
      }
      if (line && cells.length >= 4) {
        line4 += 1;
      }
      const shape = normalize(cells);
      if (T.has(shape)) {
        t += 1;
      }
      if (L.has(shape)) {
        l += 1;
      }
      if (S.has(shape)) {
        s += 1;
      }
      if (I.has(shape)) {
        i += 1;
      }
      if (SQUARE.has(shape)) {
        square += 1;
      }
    }

    levels.push({
      file,
      id: puzzle.id ?? '',
      n: puzzle.size,
      rating: ratingLabel(rate(puzzle)),
      sizes,
      min: Math.min(...sizes),
      median: median(sizes),
      max: Math.max(...sizes),
      line2,
      line3,
      line4,
      t,
      l,
      s,
      i,
      square,
      single: sizes.filter((size) => size === 1).length,
      domino: sizes.filter((size) => size === 2).length,
      trio: sizes.filter((size) => size === 3).length,
      tetro: sizes.filter((size) => size === 4).length,
    });
  }
  return levels;
}

function aggregate(name: string, levels: readonly LevelStats[]): void {
  const sizes = levels.flatMap((level) => level.sizes);
  const minSizes = levels.map((level) => level.min);
  const maxSizes = levels.map((level) => level.max / level.n);
  const sum = (get: (level: LevelStats) => number): number =>
    levels.reduce((total, level) => total + get(level), 0);

  console.log(
    name,
    JSON.stringify({
      levels: levels.length,
      colors: levels.reduce((total, level) => total + level.n, 0),
      sizes: {
        count: sizes.length,
        min: Math.min(...sizes),
        max: Math.max(...sizes),
        mean: sizes.reduce((total, size) => total + size, 0) / sizes.length,
        median: median(sizes),
      },
      perLevel: {
        minMean: minSizes.reduce((total, size) => total + size, 0) / levels.length,
        minMedian: median(minSizes),
        medianOfMedians: median(levels.map((level) => level.median)),
        maxMeanNormalized: maxSizes.reduce((total, size) => total + size, 0) / levels.length,
      },
      patterns: {
        line2: sum((level) => level.line2),
        line2Levels: levels.filter((level) => level.line2 > 0).length,
        line3: sum((level) => level.line3),
        line3Levels: levels.filter((level) => level.line3 > 0).length,
        line4: sum((level) => level.line4),
        t: sum((level) => level.t),
        tLevels: levels.filter((level) => level.t > 0).length,
        l: sum((level) => level.l),
        lLevels: levels.filter((level) => level.l > 0).length,
        s: sum((level) => level.s),
        i: sum((level) => level.i),
        square: sum((level) => level.square),
        single: sum((level) => level.single),
        domino: sum((level) => level.domino),
        trio: sum((level) => level.trio),
        tetro: sum((level) => level.tetro),
      },
    }),
  );
}

const levels = collect();
console.log('PER LEVEL');
for (const level of levels) {
  console.log(JSON.stringify(level));
}

const ratedLevels = levels.filter(
  (level) => level.rating !== 'unrated' && level.rating !== 'unknown',
);
const hard4 = ratedLevels.filter(
  (level) =>
    level.rating === 'D4' ||
    level.rating === 'D5' ||
    level.rating === 'D6' ||
    level.rating === 'D7' ||
    level.rating.startsWith('D8') ||
    level.rating.startsWith('max'),
);
const hard3 = ratedLevels.filter((level) => hard4.includes(level) || level.rating === 'D3');
console.log('AGGREGATES');
aggregate('ALL_RATED', ratedLevels);
aggregate('D3PLUS', hard3);
aggregate('D4PLUS', hard4);
