import { readdirSync, readFileSync } from 'node:fs';
import { parseLevel } from '../src/core/level';
import { rate, ratingLabel } from '../src/core/rating';

function filesIn(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      out.push(...filesIn(path));
    } else if (entry.name.endsWith('.kdoku')) {
      out.push(path);
    }
  }
  return out;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function analyze(path: string): Record<string, unknown> {
  const puzzle = parseLevel(readFileSync(path, 'utf8')).puzzle;
  const n = puzzle.size;
  const sizes = Array.from(
    { length: n },
    (_, color) => puzzle.colors.flat().filter((cellColor) => cellColor === color).length,
  );
  let perimeter = 0;
  let internalBoundary = 0;
  let outerBoundary = 0;
  let leafCells = 0;
  let branchCells = 0;
  const adjacency = Array.from({ length: n }, () => new Set<number>());
  for (let row = 0; row < n; row += 1) {
    for (let column = 0; column < n; column += 1) {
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
        if (nr < 0 || nc < 0 || nr >= n || nc >= n) {
          outerBoundary += 1;
          perimeter += 1;
          continue;
        }
        const other = puzzle.colors[nr]?.[nc];
        if (other === color) {
          same += 1;
        } else {
          internalBoundary += 1;
          perimeter += 1;
          if (other !== undefined) {
            adjacency[color]?.add(other);
          }
        }
      }
      if (same === 1) leafCells += 1;
      if (same >= 3) branchCells += 1;
    }
  }

  // Region adjacency graph cycle rank, using connected components.
  const seen = new Set<number>();
  let components = 0;
  for (let color = 0; color < n; color += 1) {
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
  const cycleRank = edges - n + components;
  const total = n * n;
  const probabilities = sizes.map((size) => size / total);
  const entropy = -probabilities.reduce((sum, p) => sum + (p > 0 ? p * Math.log(p) : 0), 0);
  const rating = rate(puzzle);

  return {
    file: path,
    id: puzzle.id ?? '',
    n,
    rating: ratingLabel(rating),
    max: rating.max,
    sizes,
    min: Math.min(...sizes),
    median: median(sizes),
    maxSize: Math.max(...sizes),
    minRatio: Math.min(...sizes) / n,
    maxRatio: Math.max(...sizes) / n,
    sizeEntropy: entropy,
    perimeter,
    internalBoundary,
    outerBoundary,
    perimeterPerCell: perimeter / total,
    leafCells,
    branchCells,
    leafRatio: leafCells / total,
    adjacencyEdges: edges,
    adjacencyDegreeMean: (edges * 2) / n,
    cycleRank,
  };
}

const dirs = ['levels', 'analysis/generated-hard'];
const rows = dirs.flatMap((dir) => {
  try {
    return filesIn(dir).map(analyze);
  } catch {
    return [];
  }
});

const summary = process.argv.includes('--summary');
if (!summary) {
  for (const row of rows) console.log(JSON.stringify(row));
} else {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of rows) {
    const file = String(row.file ?? '');
    const group = file.startsWith('analysis/generated-hard/11x11-d6')
      ? 'hard n=11 D6'
      : file.startsWith('analysis/generated-hard')
        ? `hard corpus n=${row.n}`
        : `bundled n=${row.n}`;
    const bucket = groups.get(group) ?? [];
    bucket.push(row);
    groups.set(group, bucket);
  }
  const median = (values: number[]): number => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  };
  const number = (row: Record<string, unknown>, key: string): number =>
    typeof row[key] === 'number' ? row[key] : 0;
  console.log(
    '| group | levels | ratings | min size (median) | max size (median) | <=3 cells (median) | perimeter/cell | leaf ratio | size entropy |',
  );
  console.log('|---|---:|---|---:|---:|---:|---:|---:|---:|');
  for (const [group, bucket] of [...groups].sort()) {
    const ratings = bucket.reduce<Record<string, number>>((counts, row) => {
      const label = String(row.rating ?? '?');
      counts[label] = (counts[label] ?? 0) + 1;
      return counts;
    }, {});
    const ratingText = Object.entries(ratings)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, count]) => `${label}:${count}`)
      .join(' ');
    const small = bucket.map((row) => {
      const sizes = String(row.sizes ?? '')
        .split(',')
        .map(Number);
      return sizes.filter((size) => size <= 3).length;
    });
    console.log(
      `| ${group} | ${bucket.length} | ${ratingText} | ${median(bucket.map((row) => number(row, 'min')))} | ${median(bucket.map((row) => number(row, 'maxSize')))} | ${median(small)} | ${median(bucket.map((row) => number(row, 'perimeterPerCell'))).toFixed(2)} | ${median(bucket.map((row) => number(row, 'leafRatio'))).toFixed(2)} | ${median(bucket.map((row) => number(row, 'sizeEntropy'))).toFixed(2)} |`,
    );
  }
}
