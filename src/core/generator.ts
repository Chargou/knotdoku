import type { Level, Puzzle } from './model';
import { solveExhaustive } from './exhaustive';
import type { UniquenessStatus } from './exhaustive';
import { rate, ratingScore } from './rating';
import type { RatingResult } from './rating';
import type { SolverTier } from './solver';

export type GrowthMode = 'uniform' | 'varied' | 'extreme';
export type TargetedSeedMode = 'connected' | 'wavy' | 'sprawl' | 'maze';

export interface GeneratorOptions {
  readonly size: number;
  readonly seed?: number;
  readonly maxAttempts?: number;
  readonly maxMoves?: number;
  readonly maxPlacements?: number;
  readonly rateResult?: boolean;
}

export interface TargetedGeneratorOptions extends GeneratorOptions {
  readonly growthMode?: GrowthMode;
  readonly seedMode?: TargetedSeedMode;
}

export interface RatedGeneratorOptions extends TargetedGeneratorOptions {
  readonly targetTier?: SolverTier;
  readonly requireMax?: boolean;
  readonly maxCandidates?: number;
  readonly maxHillMoves?: number;
  readonly annealing?: boolean;
}

export type GeneratorStatus = 'found' | 'failed' | 'unsupported';

export interface GeneratorMetrics {
  readonly attempts: number;
  readonly moves: number;
  readonly placements: number;
  readonly initialRainbow: number;
  readonly finalRainbow: number;
  readonly oracleNodes?: number;
}

export interface GeneratorResult {
  readonly status: GeneratorStatus;
  readonly level?: Level;
  readonly rating?: RatingResult;
  readonly metrics: GeneratorMetrics;
  readonly reason?: string;
}

const DEFAULT_MAX_ATTEMPTS = 40;
const DEFAULT_MAX_MOVES = 2_000;
const DEFAULT_MAX_PLACEMENTS = 1_000_000;

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function randomInt(rng: Rng, limit: number): number {
  return Math.floor(rng() * limit);
}

function enumeratePlacements(size: number, maxPlacements: number): number[][] | undefined {
  const placements: number[][] = [];
  const columns: number[] = Array<number>(size).fill(0);
  const used = Array<boolean>(size).fill(false);
  let tooMany = false;

  const search = (row: number, lastColumn: number): void => {
    if (tooMany) {
      return;
    }
    if (row === size) {
      placements.push(columns.slice());
      if (placements.length > maxPlacements) {
        tooMany = true;
      }
      return;
    }
    for (let column = 0; column < size; column += 1) {
      if (used[column] === true) {
        continue;
      }
      if (row > 0 && Math.abs(column - lastColumn) <= 1) {
        continue;
      }
      used[column] = true;
      columns[row] = column;
      search(row + 1, column);
      used[column] = false;
      if (tooMany) {
        return;
      }
    }
  };

  search(0, -2);
  return tooMany ? undefined : placements;
}

function orthogonalNeighbours(size: number, row: number, column: number): number[] {
  const result: number[] = [];
  if (row > 0) {
    result.push((row - 1) * size + column);
  }
  if (row + 1 < size) {
    result.push((row + 1) * size + column);
  }
  if (column > 0) {
    result.push(row * size + column - 1);
  }
  if (column + 1 < size) {
    result.push(row * size + column + 1);
  }
  return result;
}

function sourceConnected(
  colors: readonly (readonly number[])[],
  size: number,
  row: number,
  column: number,
): boolean {
  const color = colors[row]?.[column];
  if (color === undefined) {
    return false;
  }
  const cells: number[] = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if ((r !== row || c !== column) && colors[r]?.[c] === color) {
        cells.push(r * size + c);
      }
    }
  }
  if (cells.length <= 1) {
    return true;
  }

  const allowed = new Set(cells);
  const start = cells[0];
  if (start === undefined) {
    return true;
  }
  const visited = new Set<number>([start]);
  const queue: number[] = [start];
  while (queue.length > 0) {
    const index = queue.shift();
    if (index === undefined) {
      continue;
    }
    const r = Math.floor(index / size);
    const c = index % size;
    for (const neighbour of orthogonalNeighbours(size, r, c)) {
      if (!allowed.has(neighbour) || visited.has(neighbour)) {
        continue;
      }
      visited.add(neighbour);
      queue.push(neighbour);
    }
  }
  return visited.size === cells.length;
}

function indexPlacements(
  placements: readonly (readonly number[])[],
  size: number,
  colors: readonly (readonly number[])[],
): {
  byCell: number[][];
  counts: Uint8Array[];
  rainbow: Uint8Array[];
  total: number;
} {
  const byCell: number[][] = Array.from({ length: size * size }, () => []);
  const counts: Uint8Array[] = [];
  const rainbow: Uint8Array[] = [];
  let total = 0;
  for (let placementIndex = 0; placementIndex < placements.length; placementIndex += 1) {
    const placement = placements[placementIndex];
    if (placement === undefined) {
      continue;
    }
    const placementCounts = new Uint8Array(size);
    for (let row = 0; row < size; row += 1) {
      const column = placement[row];
      const color = colors[row]?.[column ?? -1];
      if (column === undefined || color === undefined) {
        continue;
      }
      byCell[row * size + column]?.push(placementIndex);
      placementCounts[color] = (placementCounts[color] ?? 0) + 1;
    }
    counts.push(placementCounts);
    const isRainbow = placementCounts.every((count) => count === 1);
    rainbow.push(new Uint8Array([isRainbow ? 1 : 0]));
    if (isRainbow) {
      total += 1;
    }
  }
  return { byCell, counts, rainbow, total };
}

interface RepairState {
  colors: number[][];
  byCell: number[][];
  counts: Uint8Array[];
  rainbow: Uint8Array[];
  rainbowCount: number;
}

function initialRepairState(
  placements: readonly (readonly number[])[],
  size: number,
  initialColors: readonly (readonly number[])[],
): RepairState {
  const colors = initialColors.map((row) => [...row]);
  const index = indexPlacements(placements, size, colors);
  return {
    colors,
    byCell: index.byCell,
    counts: index.counts,
    rainbow: index.rainbow,
    rainbowCount: index.total,
  };
}

function applyRepairMove(
  state: RepairState,
  size: number,
  row: number,
  column: number,
  fromColor: number,
  toColor: number,
): void {
  state.colors[row]![column] = toColor;
  const placementIndices = state.byCell[row * size + column] ?? [];
  for (const placementIndex of placementIndices) {
    const counts = state.counts[placementIndex];
    const rainbow = state.rainbow[placementIndex];
    if (counts === undefined || rainbow === undefined) {
      continue;
    }
    const wasRainbow = rainbow[0] === 1;
    counts[fromColor] = Math.max(0, (counts[fromColor] ?? 0) - 1);
    counts[toColor] = (counts[toColor] ?? 0) + 1;
    let isRainbow = true;
    for (let color = 0; color < size; color += 1) {
      if (counts[color] !== 1) {
        isRainbow = false;
        break;
      }
    }
    rainbow[0] = isRainbow ? 1 : 0;
    state.rainbowCount += (isRainbow ? 1 : 0) - (wasRainbow ? 1 : 0);
  }
}

interface RepairResult {
  readonly colors: number[][];
  readonly initialRainbow: number;
  readonly rainbowCount: number;
  readonly moves: number;
}

function repairPartition(
  placements: readonly (readonly number[])[],
  size: number,
  solution: readonly number[],
  initialColors: readonly (readonly number[])[],
  maxMoves: number,
  rng: Rng,
): RepairResult {
  const state = initialRepairState(placements, size, initialColors);
  const initialRainbow = state.rainbowCount;
  const starCells = new Set<number>();
  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column !== undefined) {
      starCells.add(row * size + column);
    }
  }

  let moves = 0;
  while (state.rainbowCount > 1 && moves < maxMoves) {
    let bestDelta = 0;
    let bestMoves: { row: number; column: number; from: number; to: number }[] = [];

    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        const index = row * size + column;
        if (starCells.has(index)) {
          continue;
        }
        const fromColor = state.colors[row]?.[column];
        if (fromColor === undefined || !sourceConnected(state.colors, size, row, column)) {
          continue;
        }
        for (const neighbour of orthogonalNeighbours(size, row, column)) {
          const nr = Math.floor(neighbour / size);
          const nc = neighbour % size;
          const toColor = state.colors[nr]?.[nc];
          if (toColor === undefined || toColor === fromColor) {
            continue;
          }
          let delta = 0;
          for (const placementIndex of state.byCell[index] ?? []) {
            const counts = state.counts[placementIndex];
            const rainbow = state.rainbow[placementIndex];
            if (counts === undefined || rainbow === undefined) {
              continue;
            }
            if (rainbow[0] === 1) {
              delta -= 1;
              continue;
            }
            if (counts[fromColor] === 2 && counts[toColor] === 0) {
              let wouldBecomeRainbow = true;
              for (let color = 0; color < size; color += 1) {
                if (color !== fromColor && color !== toColor && counts[color] !== 1) {
                  wouldBecomeRainbow = false;
                  break;
                }
              }
              if (wouldBecomeRainbow) {
                delta += 1;
              }
            }
          }
          if (delta < bestDelta) {
            bestDelta = delta;
            bestMoves = [{ row, column, from: fromColor, to: toColor }];
          } else if (delta === bestDelta && delta < 0) {
            bestMoves.push({ row, column, from: fromColor, to: toColor });
          }
        }
      }
    }

    if (bestMoves.length === 0) {
      break;
    }
    const chosen = bestMoves[randomInt(rng, bestMoves.length)];
    if (chosen === undefined) {
      break;
    }
    applyRepairMove(state, size, chosen.row, chosen.column, chosen.from, chosen.to);
    moves += 1;
  }

  return { colors: state.colors, initialRainbow, rainbowCount: state.rainbowCount, moves };
}

type SeedFactory = (size: number, solution: readonly number[], rng: Rng) => number[][];

function growConnectedSeed(
  size: number,
  solution: readonly number[],
  rng: Rng,
  growthMode: GrowthMode = 'varied',
  sprawl = false,
): number[][] {
  const colors = Array.from({ length: size }, () => Array<number>(size).fill(-1));
  const frontiers = Array.from({ length: size }, () => new Set<number>());
  const weights = Array.from({ length: size }, () => {
    if (growthMode === 'uniform') {
      return 1;
    }
    if (growthMode === 'extreme') {
      return 0.02 + rng() * 8;
    }
    return 0.2 + rng() * 2.8;
  });

  const addFrontier = (color: number, cell: number): void => {
    const row = Math.floor(cell / size);
    const column = cell % size;
    for (const neighbour of orthogonalNeighbours(size, row, column)) {
      const nr = Math.floor(neighbour / size);
      const nc = neighbour % size;
      if (colors[nr]?.[nc] === -1) {
        frontiers[color]?.add(neighbour);
      }
    }
  };

  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column === undefined) {
      continue;
    }
    colors[row]![column] = row;
    addFrontier(row, row * size + column);
  }

  let unassigned = size * size - size;
  while (unassigned > 0) {
    const active: number[] = [];
    for (let color = 0; color < size; color += 1) {
      if ((frontiers[color]?.size ?? 0) > 0) {
        active.push(color);
      }
    }
    if (active.length === 0) {
      throw new Error('connected growth became trapped before assigning every cell');
    }

    let totalWeight = 0;
    for (const color of active) {
      totalWeight += weights[color] ?? 1;
    }
    let selection = rng() * totalWeight;
    let chosen = active[active.length - 1];
    if (chosen === undefined) {
      throw new Error('connected growth has no active region');
    }
    for (const color of active) {
      selection -= weights[color] ?? 1;
      if (selection <= 0) {
        chosen = color;
        break;
      }
    }

    const frontier = frontiers[chosen];
    if (frontier === undefined || frontier.size === 0) {
      continue;
    }
    const cells = [...frontier];
    let cell = cells[randomInt(rng, cells.length)];
    if (sprawl) {
      let bestOpen = -1;
      let bestCells: number[] = [];
      for (const candidate of cells) {
        const nr = Math.floor(candidate / size);
        const nc = candidate % size;
        let open = 0;
        for (const neighbour of orthogonalNeighbours(size, nr, nc)) {
          const tr = Math.floor(neighbour / size);
          const tc = neighbour % size;
          if (colors[tr]?.[tc] === -1) {
            open += 1;
          }
        }
        if (open > bestOpen) {
          bestOpen = open;
          bestCells = [candidate];
        } else if (open === bestOpen) {
          bestCells.push(candidate);
        }
      }
      cell = bestCells[randomInt(rng, bestCells.length)];
    }
    if (cell === undefined) {
      continue;
    }
    frontier.delete(cell);
    const row = Math.floor(cell / size);
    const column = cell % size;
    if (colors[row]?.[column] !== -1) {
      continue;
    }

    colors[row]![column] = chosen;
    unassigned -= 1;
    for (const other of frontiers) {
      other.delete(cell);
    }
    addFrontier(chosen, cell);
  }

  return colors;
}

function growWavySeed(size: number, solution: readonly number[], rng: Rng): number[][] {
  const colors = Array.from({ length: size }, (_, row) => Array<number>(size).fill(row));
  const stars = new Set<number>();
  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column !== undefined) {
      stars.add(row * size + column);
    }
  }

  const steps = size * size;
  for (let step = 0; step < steps; step += 1) {
    const row = randomInt(rng, size);
    const column = randomInt(rng, size);
    const index = row * size + column;
    if (stars.has(index)) {
      continue;
    }
    const fromColor = colors[row]?.[column];
    if (fromColor === undefined || !sourceConnected(colors, size, row, column)) {
      continue;
    }
    const candidates: number[] = [];
    for (const neighbour of orthogonalNeighbours(size, row, column)) {
      const nr = Math.floor(neighbour / size);
      const nc = neighbour % size;
      const color = colors[nr]?.[nc];
      if (color !== undefined && color !== fromColor) {
        candidates.push(color);
      }
    }
    if (candidates.length === 0) {
      continue;
    }
    const toColor = candidates[randomInt(rng, candidates.length)];
    if (toColor !== undefined) {
      colors[row]![column] = toColor;
    }
  }
  return colors;
}

function buildMazeTree(size: number, rng: Rng): number[][] {
  const total = size * size;
  const tree = Array.from({ length: total }, () => [] as number[]);
  const seen = new Uint8Array(total);
  const start = randomInt(rng, total);
  const stack = [start];
  seen[start] = 1;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    if (current === undefined) {
      break;
    }
    const row = Math.floor(current / size);
    const column = current % size;
    const options = orthogonalNeighbours(size, row, column).filter((cell) => seen[cell] === 0);
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const next = options[randomInt(rng, options.length)];
    if (next === undefined) {
      break;
    }
    seen[next] = 1;
    tree[current]?.push(next);
    tree[next]?.push(current);
    stack.push(next);
  }
  return tree;
}

function growMazeSeed(
  size: number,
  solution: readonly number[],
  rng: Rng,
  growthMode: GrowthMode,
): number[][] {
  const tree = buildMazeTree(size, rng);
  const colors = Array.from({ length: size }, () => Array<number>(size).fill(-1));
  const frontiers = Array.from({ length: size }, () => new Set<number>());
  const weights = Array.from({ length: size }, () => {
    if (growthMode === 'uniform') {
      return 1;
    }
    if (growthMode === 'extreme') {
      return 0.02 + rng() * 8;
    }
    return 0.2 + rng() * 2.8;
  });

  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column === undefined) {
      continue;
    }
    const cell = row * size + column;
    colors[row]![column] = row;
    for (const neighbour of tree[cell] ?? []) {
      const nr = Math.floor(neighbour / size);
      const nc = neighbour % size;
      if (colors[nr]?.[nc] === -1) {
        frontiers[row]?.add(neighbour);
      }
    }
  }

  let unassigned = size * size - size;
  while (unassigned > 0) {
    const active: number[] = [];
    for (let color = 0; color < size; color += 1) {
      if ((frontiers[color]?.size ?? 0) > 0) {
        active.push(color);
      }
    }
    if (active.length === 0) {
      throw new Error('maze growth became trapped');
    }
    let totalWeight = 0;
    for (const color of active) {
      totalWeight += weights[color] ?? 1;
    }
    let selection = rng() * totalWeight;
    let chosen = active[active.length - 1];
    if (chosen === undefined) {
      throw new Error('maze growth has no active region');
    }
    for (const color of active) {
      selection -= weights[color] ?? 1;
      if (selection <= 0) {
        chosen = color;
        break;
      }
    }
    const frontier = frontiers[chosen];
    if (frontier === undefined || frontier.size === 0) {
      continue;
    }
    const cells = [...frontier];
    const cell = cells[randomInt(rng, cells.length)];
    if (cell === undefined) {
      continue;
    }
    frontier.delete(cell);
    const row = Math.floor(cell / size);
    const column = cell % size;
    if (colors[row]?.[column] !== -1) {
      continue;
    }
    colors[row]![column] = chosen;
    unassigned -= 1;
    for (const other of frontiers) {
      other.delete(cell);
    }
    for (const neighbour of tree[cell] ?? []) {
      const nr = Math.floor(neighbour / size);
      const nc = neighbour % size;
      if (colors[nr]?.[nc] === -1) {
        frontiers[chosen]?.add(neighbour);
      }
    }
  }
  return colors;
}

function generateWithSeed(
  options: GeneratorOptions,
  seedFactory: SeedFactory,
  label: string,
): GeneratorResult {
  const size = options.size;
  if (!Number.isInteger(size) || size < 5) {
    return {
      status: 'unsupported',
      metrics: { attempts: 0, moves: 0, placements: 0, initialRainbow: 0, finalRainbow: 0 },
      reason: `${label} generator requires size >= 5`,
    };
  }

  const maxPlacements = options.maxPlacements ?? DEFAULT_MAX_PLACEMENTS;
  const placements = enumeratePlacements(size, maxPlacements);
  if (placements === undefined) {
    return {
      status: 'unsupported',
      metrics: { attempts: 0, moves: 0, placements: 0, initialRainbow: 0, finalRainbow: 0 },
      reason: `placement count exceeds ${maxPlacements}`,
    };
  }
  if (placements.length === 0) {
    return {
      status: 'failed',
      metrics: { attempts: 0, moves: 0, placements: 0, initialRainbow: 0, finalRainbow: 0 },
      reason: 'no valid placements exist',
    };
  }

  const rng = mulberry32(options.seed ?? 1);
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const maxMoves = options.maxMoves ?? DEFAULT_MAX_MOVES;
  let attempts = 0;
  let moves = 0;
  let lastRainbow = placements.length;
  let lastInitial = placements.length;

  while (attempts < maxAttempts) {
    attempts += 1;
    const solution = placements[randomInt(rng, placements.length)];
    if (solution === undefined) {
      break;
    }
    const initialColors = seedFactory(size, solution, rng);
    const repaired = repairPartition(placements, size, solution, initialColors, maxMoves, rng);
    moves += repaired.moves;
    lastRainbow = repaired.rainbowCount;
    lastInitial = repaired.initialRainbow;
    if (repaired.rainbowCount !== 1) {
      continue;
    }

    const puzzle: Puzzle = {
      size,
      colors: repaired.colors,
      connectivity: 'connected4',
    };
    const level: Level = { puzzle, solution };
    const metrics: GeneratorMetrics = {
      attempts,
      moves,
      placements: placements.length,
      initialRainbow: repaired.initialRainbow,
      finalRainbow: repaired.rainbowCount,
    };
    if (options.rateResult === true) {
      const rating = rate(puzzle, { assumeUnique: true });
      return {
        status: 'found',
        level,
        rating,
        metrics,
      };
    }
    return { status: 'found', level, metrics };
  }

  return {
    status: 'failed',
    metrics: {
      attempts,
      moves,
      placements: placements.length,
      initialRainbow: lastInitial,
      finalRainbow: lastRainbow,
    },
    reason: `no unique level found in ${attempts} attempts`,
  };
}

export function generateRowBand(options: GeneratorOptions): GeneratorResult {
  return generateWithSeed(
    options,
    (size) => Array.from({ length: size }, (_, row) => Array<number>(size).fill(row)),
    'row-band',
  );
}

export function generateConnected(options: GeneratorOptions): GeneratorResult {
  return generateWithSeed(options, growConnectedSeed, 'connected-growth');
}

function randomValidSolution(size: number, rng: Rng): number[] | undefined {
  for (let attempt = 0; attempt < 10_000; attempt += 1) {
    const columns = Array.from({ length: size }, (_, index) => index);
    for (let index = columns.length - 1; index > 0; index -= 1) {
      const swap = randomInt(rng, index + 1);
      const current = columns[index];
      const other = columns[swap];
      if (current !== undefined && other !== undefined) {
        columns[index] = other;
        columns[swap] = current;
      }
    }
    if (
      columns.every((column, row) => row === 0 || Math.abs(column - (columns[row - 1] ?? 0)) > 1)
    ) {
      return columns;
    }
  }
  return undefined;
}

function sameSolution(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((column, row) => column === right[row]);
}

interface TargetedMove {
  readonly row: number;
  readonly column: number;
  readonly color: number;
}

function sourceColorsAfterRemoval(
  colors: readonly (readonly number[])[],
  size: number,
  row: number,
  column: number,
): boolean {
  return sourceConnected(colors, size, row, column);
}

function findTargetedMove(
  colors: readonly (readonly number[])[],
  size: number,
  alternatives: readonly (readonly number[])[],
  stars: ReadonlySet<number>,
  rng: Rng,
): TargetedMove | undefined {
  const candidates: TargetedMove[] = [];
  for (const alternative of alternatives) {
    for (let row = 0; row < size; row += 1) {
      const column = alternative[row];
      if (column === undefined || stars.has(row * size + column)) {
        continue;
      }
      const fromColor = colors[row]?.[column];
      if (fromColor === undefined || !sourceColorsAfterRemoval(colors, size, row, column)) {
        continue;
      }
      for (const neighbour of orthogonalNeighbours(size, row, column)) {
        const nr = Math.floor(neighbour / size);
        const nc = neighbour % size;
        const toColor = colors[nr]?.[nc];
        if (toColor !== undefined && toColor !== fromColor) {
          candidates.push({ row, column, color: toColor });
        }
      }
    }
  }
  if (candidates.length === 0) {
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        if (stars.has(row * size + column)) {
          continue;
        }
        const fromColor = colors[row]?.[column];
        if (fromColor === undefined || !sourceColorsAfterRemoval(colors, size, row, column)) {
          continue;
        }
        for (const neighbour of orthogonalNeighbours(size, row, column)) {
          const nr = Math.floor(neighbour / size);
          const nc = neighbour % size;
          const toColor = colors[nr]?.[nc];
          if (toColor !== undefined && toColor !== fromColor) {
            candidates.push({ row, column, color: toColor });
          }
        }
      }
    }
  }
  return candidates.length === 0 ? undefined : candidates[randomInt(rng, candidates.length)];
}

interface TargetedRepairResult {
  readonly colors: number[][];
  readonly status: UniquenessStatus;
  readonly moves: number;
  readonly nodes: number;
}

function repairTargeted(
  colors: readonly (readonly number[])[],
  size: number,
  solution: readonly number[],
  maxMoves: number,
  rng: Rng,
): TargetedRepairResult {
  const current = colors.map((row) => [...row]);
  const stars = new Set<number>();
  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column !== undefined) {
      stars.add(row * size + column);
    }
  }

  let moves = 0;
  let nodes = 0;
  for (; moves < maxMoves; moves += 1) {
    const puzzle: Puzzle = { size, colors: current, connectivity: 'connected4' };
    const result = solveExhaustive(puzzle, { maxSolutions: 4, maxNodes: 10_000_000 });
    nodes += result.nodes;
    if (result.status === 'unique') {
      return { colors: current, status: 'unique', moves, nodes };
    }
    if (result.status === 'unknown' || result.status === 'none') {
      return { colors: current, status: result.status, moves, nodes };
    }

    const alternatives = result.solutions.filter((candidate) => !sameSolution(candidate, solution));
    if (alternatives.length === 0) {
      return { colors: current, status: 'multiple', moves, nodes };
    }
    const move = findTargetedMove(current, size, alternatives, stars, rng);
    if (move === undefined) {
      return { colors: current, status: 'multiple', moves, nodes };
    }
    current[move.row]![move.column] = move.color;
  }

  return { colors: current, status: 'multiple', moves, nodes };
}

export function generateTargeted(options: TargetedGeneratorOptions): GeneratorResult {
  const size = options.size;
  if (!Number.isInteger(size) || size < 5) {
    return {
      status: 'unsupported',
      metrics: {
        attempts: 0,
        moves: 0,
        placements: 0,
        initialRainbow: 0,
        finalRainbow: 0,
      },
      reason: 'targeted generator requires size >= 5',
    };
  }

  const rng = mulberry32(options.seed ?? 1);
  const maxAttempts = options.maxAttempts ?? 30;
  const maxMoves = options.maxMoves ?? 250;
  const seedMode = options.seedMode ?? 'connected';
  const growthMode = options.growthMode ?? 'varied';
  let attempts = 0;
  let moves = 0;
  let nodes = 0;

  for (; attempts < maxAttempts; attempts += 1) {
    const solution = randomValidSolution(size, rng);
    if (solution === undefined) {
      break;
    }
    const seed =
      seedMode === 'wavy'
        ? growWavySeed(size, solution, rng)
        : seedMode === 'maze'
          ? growMazeSeed(size, solution, rng, growthMode)
          : growConnectedSeed(size, solution, rng, growthMode, seedMode === 'sprawl');
    const repaired = repairTargeted(seed, size, solution, maxMoves, rng);
    moves += repaired.moves;
    nodes += repaired.nodes;
    if (repaired.status !== 'unique') {
      continue;
    }

    const puzzle: Puzzle = {
      size,
      colors: repaired.colors,
      connectivity: 'connected4',
    };
    const level: Level = { puzzle, solution };
    const metrics: GeneratorMetrics = {
      attempts: attempts + 1,
      moves,
      placements: 0,
      initialRainbow: 0,
      finalRainbow: 1,
      oracleNodes: nodes,
    };
    if (options.rateResult === true) {
      const rating = rate(puzzle, { assumeUnique: true });
      return { status: 'found', level, rating, metrics };
    }
    return { status: 'found', level, metrics };
  }

  return {
    status: 'failed',
    metrics: {
      attempts,
      moves,
      placements: 0,
      initialRainbow: 0,
      finalRainbow: 0,
      oracleNodes: nodes,
    },
    reason: `no unique level found in ${attempts} attempts`,
  };
}

interface HillClimbResult {
  readonly level: Level;
  readonly rating: RatingResult;
  readonly moves: number;
  readonly nodes: number;
  readonly reached: boolean;
}

function hillClimb(
  level: Level,
  targetScore: number,
  maxMoves: number,
  rng: Rng,
  annealing: boolean,
): HillClimbResult | undefined {
  const solution = level.solution;
  if (solution === undefined) {
    return undefined;
  }
  const size = level.puzzle.size;
  const stars = new Set<number>();
  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column !== undefined) {
      stars.add(row * size + column);
    }
  }

  const colors = level.puzzle.colors.map((row) => [...row]);
  let rating = rate({ size, colors, connectivity: 'connected4' }, { assumeUnique: true });
  let score = ratingScore(rating);
  let bestLevel: Level = {
    puzzle: { size, colors: colors.map((row) => [...row]), connectivity: 'connected4' },
    solution,
  };
  let bestRating = rating;
  let bestScore = score;
  let moves = 0;
  let nodes = 0;
  if (score >= targetScore) {
    return { level, rating, moves, nodes, reached: true };
  }

  for (let attempt = 0; attempt < maxMoves; attempt += 1) {
    const candidates: { row: number; column: number; color: number }[] = [];
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        if (stars.has(row * size + column)) {
          continue;
        }
        const fromColor = colors[row]?.[column];
        if (fromColor === undefined || !sourceColorsAfterRemoval(colors, size, row, column)) {
          continue;
        }
        for (const neighbour of orthogonalNeighbours(size, row, column)) {
          const nr = Math.floor(neighbour / size);
          const nc = neighbour % size;
          const toColor = colors[nr]?.[nc];
          if (toColor !== undefined && toColor !== fromColor) {
            candidates.push({ row, column, color: toColor });
          }
        }
      }
    }
    if (candidates.length === 0) {
      break;
    }

    const move = candidates[randomInt(rng, candidates.length)];
    if (move === undefined) {
      break;
    }
    const previous = colors[move.row]?.[move.column];
    if (previous === undefined) {
      continue;
    }
    colors[move.row]![move.column] = move.color;
    const puzzle: Puzzle = { size, colors, connectivity: 'connected4' };
    const unique = solveExhaustive(puzzle, { maxSolutions: 2, maxNodes: 5_000_000 });
    nodes += unique.nodes;
    if (unique.status !== 'unique') {
      colors[move.row]![move.column] = previous;
      continue;
    }

    const candidateRating = rate(puzzle, { assumeUnique: true });
    const candidateScore = ratingScore(candidateRating);
    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestRating = candidateRating;
      bestLevel = {
        puzzle: { size, colors: colors.map((row) => [...row]), connectivity: 'connected4' },
        solution,
      };
    }

    const delta = candidateScore - score;
    const temperature = Math.max(0.05, 2 * (1 - attempt / maxMoves));
    const accept = delta >= 0 || (annealing && rng() < Math.exp(delta / temperature));
    if (accept) {
      rating = candidateRating;
      score = candidateScore;
      moves += 1;
      if (score >= targetScore) {
        return { level: { puzzle, solution }, rating, moves, nodes, reached: true };
      }
    } else {
      colors[move.row]![move.column] = previous;
    }
  }

  return { level: bestLevel, rating: bestRating, moves, nodes, reached: bestScore >= targetScore };
}

export function generateRated(options: RatedGeneratorOptions): GeneratorResult {
  const targetTier = options.targetTier ?? 0;
  const targetScore = options.requireMax === true ? 9 : targetTier;
  const maxCandidates = options.maxCandidates ?? 12;
  const maxHillMoves = options.maxHillMoves ?? 300;
  const seed = options.seed ?? 1;
  let attempts = 0;
  let moves = 0;
  let nodes = 0;

  for (let candidateIndex = 0; candidateIndex < maxCandidates; candidateIndex += 1) {
    const candidate = generateTargeted({
      size: options.size,
      seed: seed + candidateIndex * 1009,
      maxAttempts: options.maxAttempts ?? 5,
      maxMoves: options.maxMoves ?? 250,
      growthMode: options.growthMode ?? 'varied',
      seedMode: options.seedMode ?? 'connected',
      rateResult: true,
    });
    attempts += candidate.metrics.attempts;
    nodes += candidate.metrics.oracleNodes ?? 0;
    if (
      candidate.status !== 'found' ||
      candidate.level === undefined ||
      candidate.rating === undefined
    ) {
      continue;
    }

    if (ratingScore(candidate.rating) >= targetScore) {
      return {
        status: 'found',
        level: candidate.level,
        rating: candidate.rating,
        metrics: {
          ...candidate.metrics,
          attempts,
          oracleNodes: nodes,
        },
      };
    }

    const climbed = hillClimb(
      candidate.level,
      targetScore,
      maxHillMoves,
      mulberry32(seed + candidateIndex * 7919),
      options.annealing !== false,
    );
    if (climbed === undefined) {
      continue;
    }
    moves += climbed.moves;
    nodes += climbed.nodes;
    if (climbed.reached && ratingScore(climbed.rating) >= targetScore) {
      return {
        status: 'found',
        level: climbed.level,
        rating: climbed.rating,
        metrics: {
          attempts,
          moves,
          placements: 0,
          initialRainbow: 0,
          finalRainbow: 1,
          oracleNodes: nodes,
        },
      };
    }
  }

  return {
    status: 'failed',
    metrics: {
      attempts,
      moves,
      placements: 0,
      initialRainbow: 0,
      finalRainbow: 0,
      oracleNodes: nodes,
    },
    reason: `no level reached rating ${targetScore}`,
  };
}
