import type { Level, Puzzle } from '../src/core/model';
import { serializeLevel } from '../src/core/serialize';

export type PackOrder = 'ordered' | 'unordered';

export interface PackLevelEntry {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly rating: string;
  readonly tags?: readonly string[];
  readonly text: string;
}

export interface KnotdokuPack {
  readonly format: 'knotdoku-pack';
  readonly version: 1;
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly order: PackOrder;
  readonly license: 'GPL-3.0-or-later';
  readonly generator?: {
    readonly version?: string;
    readonly createdAt?: string;
  };
  readonly levels: readonly PackLevelEntry[];
}

export interface ShapeStats {
  readonly min: number;
  readonly median: number;
  readonly maxSize: number;
  readonly small: number;
  readonly perimeterPerCell: number;
  readonly leafRatio: number;
  readonly sizeEntropy: number;
  readonly cycleRank: number;
  readonly sizes: readonly number[];
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

export function shapeStats(level: Level): ShapeStats {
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
  const probabilities = sizes.map((value) => value / total);
  const entropy = -probabilities.reduce((sum, p) => sum + (p > 0 ? p * Math.log(p) : 0), 0);
  return {
    min: Math.min(...sizes),
    median: median(sizes),
    maxSize: Math.max(...sizes),
    small: sizes.filter((value) => value <= 3).length,
    perimeterPerCell: perimeter / total,
    leafRatio: leafCells / total,
    sizeEntropy: entropy,
    cycleRank: edges - size + components,
    sizes,
  };
}

function canonicalColors(colors: readonly (readonly number[])[]): string {
  const size = colors.length;
  const mapping = new Map<number, number>();
  let next = 0;
  let out = '';
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const color = colors[row]?.[column] ?? -1;
      let id = mapping.get(color);
      if (id === undefined) {
        id = next;
        next += 1;
        mapping.set(color, id);
      }
      out += String.fromCharCode(65 + id);
    }
  }
  return out;
}

function transformColors(
  colors: readonly (readonly number[])[],
  transform: (row: number, column: number) => readonly [number, number],
): number[][] {
  const size = colors.length;
  const out = Array.from({ length: size }, () => Array<number>(size).fill(0));
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const [tr, tc] = transform(row, column);
      const color = colors[row]?.[column] ?? 0;
      const targetRow = out[tr];
      if (targetRow !== undefined) targetRow[tc] = color;
    }
  }
  return out;
}

/** Canonical partition key across color relabeling and all 8 grid symmetries. */
export function canonicalPartitionKey(puzzle: Puzzle): string {
  const colors = puzzle.colors;
  const n = puzzle.size;
  const transforms: ((r: number, c: number) => readonly [number, number])[] = [
    (r, c) => [r, c],
    (r, c) => [r, n - 1 - c],
    (r, c) => [n - 1 - r, c],
    (r, c) => [n - 1 - r, n - 1 - c],
    (r, c) => [c, r],
    (r, c) => [c, n - 1 - r],
    (r, c) => [n - 1 - c, r],
    (r, c) => [n - 1 - c, n - 1 - r],
  ];
  let best: string | undefined;
  for (const transform of transforms) {
    const key = canonicalColors(transformColors(colors, transform));
    if (best === undefined || key < best) best = key;
  }
  return best ?? '';
}

export function serializePackLevel(level: Level, id: string): string {
  return serializeLevel(level, id);
}

export function packFileText(pack: KnotdokuPack): string {
  return `${JSON.stringify(pack, null, 2)}\n`;
}
