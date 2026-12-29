import { createEmptyState } from './model';
import type { Level, Puzzle } from './model';
import { solveExhaustiveFast } from './exhaustive';
import type { UniquenessStatus } from './exhaustive';
import { rate, ratingScore } from './rating';
import type { RatingResult } from './rating';
import { createSolverWork, solve } from './solver';
import type { SolverTier, SolverWork } from './solver';

export type GrowthMode = 'uniform' | 'varied' | 'extreme';
export type TargetedSeedMode = 'connected' | 'wavy' | 'sprawl' | 'maze' | 'path' | 'spiral';

export type GeneratorPhase = 'seed' | 'repair' | 'oracle' | 'solver' | 'rating';
export type PhaseProfiler = (phase: GeneratorPhase, elapsedMs: number) => void;

export interface GeneratorOptions {
  readonly size: number;
  readonly seed?: number;
  readonly maxAttempts?: number;
  readonly maxMoves?: number;
  readonly maxPlacements?: number;
  readonly rateResult?: boolean;
  /** Deterministic work budget for one generation seed (optional). */
  readonly maxWork?: number;
  /** Optional wall-clock phase observer for benchmarks (never affects generation). */
  readonly profile?: PhaseProfiler;
}

export interface TargetedGeneratorOptions extends GeneratorOptions {
  readonly growthMode?: GrowthMode;
  readonly seedMode?: TargetedSeedMode;
}

export interface RatedGeneratorOptions extends TargetedGeneratorOptions {
  readonly targetTier?: SolverTier;
  /** Optional upper bound on the accepted rating score (e.g. tricky D3-D4). */
  readonly maxScore?: number;
  readonly requireMax?: boolean;
  readonly maxCandidates?: number;
  readonly maxHillMoves?: number;
  /** Candidate moves evaluated per hill-climb step. Defaults to 6. */
  readonly lookahead?: number;
  /** Extra hill climbs that resume from an improved level. Defaults to 2. */
  readonly warmRestarts?: number;
  readonly annealing?: boolean;
}

export type GeneratorStatus = 'found' | 'failed' | 'unsupported';

export interface WorkBreakdown {
  oracleNodes: number;
  oracleCalls: number;
  solverAnalyses: number;
  solverAnalysisCells: number;
  solverPropagations: number;
  solverHypotheses: number;
  solverClusterMasks: number;
  solverD8Nodes: number;
  solverSteps: number;
  solverCalls: number;
}

export interface GeneratorMetrics {
  readonly attempts: number;
  readonly moves: number;
  readonly placements: number;
  readonly initialRainbow: number;
  readonly finalRainbow: number;
  readonly oracleNodes?: number;
  readonly work?: number;
  readonly workBreakdown?: WorkBreakdown;
}

interface WorkCounter {
  readonly limit: number | undefined;
  used: number;
  exceeded: boolean;
  breakdown: WorkBreakdown;
}

function emptyBreakdown(): WorkBreakdown {
  return {
    oracleNodes: 0,
    oracleCalls: 0,
    solverAnalyses: 0,
    solverAnalysisCells: 0,
    solverPropagations: 0,
    solverHypotheses: 0,
    solverClusterMasks: 0,
    solverD8Nodes: 0,
    solverSteps: 0,
    solverCalls: 0,
  };
}

function snapshotBreakdown(work: WorkCounter): WorkBreakdown {
  return { ...work.breakdown };
}

function createWork(limit?: number): WorkCounter {
  return { limit, used: 0, exceeded: false, breakdown: emptyBreakdown() };
}

// Operational weights calibrated from baseline wall-time profiles so solver
// work is charged alongside oracle work instead of being effectively free.
export const WORK_WEIGHTS: Readonly<Record<keyof WorkBreakdown, number>> = {
  oracleNodes: 1,
  oracleCalls: 1,
  solverAnalyses: 2,
  solverAnalysisCells: 0.75,
  solverPropagations: 1,
  solverHypotheses: 1,
  solverClusterMasks: 1.5,
  solverD8Nodes: 1,
  solverSteps: 1,
  solverCalls: 1,
};

function addWork(work: WorkCounter, field: keyof WorkBreakdown, units: number): void {
  const value = Math.max(0, units);
  if (value === 0) return;
  work.breakdown[field] += value;
  work.used += value * WORK_WEIGHTS[field];
  if (work.limit !== undefined && work.used > work.limit) {
    work.exceeded = true;
  }
}

function mergeSolverWork(work: WorkCounter, solverWork: SolverWork): void {
  addWork(work, 'solverAnalyses', solverWork.analyses);
  addWork(work, 'solverAnalysisCells', solverWork.analysisCells);
  addWork(work, 'solverPropagations', solverWork.propagations);
  addWork(work, 'solverHypotheses', solverWork.hypotheses);
  addWork(work, 'solverClusterMasks', solverWork.clusterMasks);
  addWork(work, 'solverD8Nodes', solverWork.d8Nodes);
}

function timePhase<T>(profile: PhaseProfiler | undefined, phase: GeneratorPhase, run: () => T): T {
  if (profile === undefined) {
    return run();
  }
  const started = performance.now();
  try {
    return run();
  } finally {
    profile(phase, performance.now() - started);
  }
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

function mix32(value: number): number {
  let z = (value + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0;
  z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0;
  return (z ^ (z >>> 15)) >>> 0;
}

/** Deterministic 32-bit seed derivation; avoids arithmetic overlaps between streams. */
export function deriveSeed(base: number, ...parts: number[]): number {
  let value = (base >>> 0) ^ 0x9e3779b9;
  for (const part of parts) {
    value = mix32((value ^ Math.imul((part >>> 0) + 1, 0x85ebca6b)) >>> 0);
  }
  return value >>> 0;
}

function rateWithWork(puzzle: Puzzle, work: WorkCounter, profile?: PhaseProfiler): RatingResult {
  const solverWork = createSolverWork();
  const rating = timePhase(profile, 'rating', () =>
    rate(puzzle, { assumeUnique: true, work: solverWork }),
  );
  mergeSolverWork(work, solverWork);
  addWork(work, 'solverSteps', rating.steps.length);
  addWork(work, 'solverCalls', 1);
  return rating;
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

function removableCells(colors: readonly (readonly number[])[], size: number): Uint8Array {
  const total = size * size;
  const removable = new Uint8Array(total);
  const cellsByColor: number[][] = Array.from({ length: size }, () => []);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const color = colors[row]?.[column];
      if (color !== undefined && color >= 0 && color < size) {
        cellsByColor[color]!.push(row * size + column);
      }
    }
  }

  for (let color = 0; color < size; color += 1) {
    const cells = cellsByColor[color];
    if (cells === undefined || cells.length === 0) {
      continue;
    }
    if (cells.length <= 2) {
      for (const cell of cells) removable[cell] = 1;
      continue;
    }

    const disc = new Int32Array(total).fill(-1);
    const low = new Int32Array(total);
    const articulation = new Uint8Array(total);
    const components: number[][] = [];
    let time = 0;

    const visit = (cell: number, parent: number, component: number[]): void => {
      disc[cell] = time;
      low[cell] = time;
      time += 1;
      component.push(cell);
      let children = 0;
      const row = Math.floor(cell / size);
      const column = cell % size;
      const neighbours: number[] = [];
      if (row > 0) neighbours.push((row - 1) * size + column);
      if (row + 1 < size) neighbours.push((row + 1) * size + column);
      if (column > 0) neighbours.push(row * size + column - 1);
      if (column + 1 < size) neighbours.push(row * size + column + 1);
      for (const neighbour of neighbours) {
        if (colors[Math.floor(neighbour / size)]?.[neighbour % size] !== color) {
          continue;
        }
        if (disc[neighbour] === -1) {
          children += 1;
          visit(neighbour, cell, component);
          const childLow = low[neighbour] ?? 0;
          if (childLow < (low[cell] ?? 0)) low[cell] = childLow;
          if (parent !== -1 && childLow >= (disc[cell] ?? 0)) {
            articulation[cell] = 1;
          }
        } else if (neighbour !== parent) {
          const neighbourDisc = disc[neighbour] ?? 0;
          if (neighbourDisc < (low[cell] ?? 0)) low[cell] = neighbourDisc;
        }
      }
      if (parent === -1 && children > 1) {
        articulation[cell] = 1;
      }
    };

    for (const cell of cells) {
      if (disc[cell] === -1) {
        const component: number[] = [];
        components.push(component);
        visit(cell, -1, component);
      }
    }
    if (components.length === 1) {
      for (const cell of cells) {
        removable[cell] = articulation[cell] === 1 ? 0 : 1;
      }
    } else if (components.length === 2) {
      for (const component of components) {
        if (component.length === 1 && component[0] !== undefined) {
          removable[component[0]] = 1;
        }
      }
    }
  }
  return removable;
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

function snakePath(size: number): number[] {
  const path: number[] = [];
  for (let row = 0; row < size; row += 1) {
    if (row % 2 === 0) {
      for (let column = 0; column < size; column += 1) {
        path.push(row * size + column);
      }
    } else {
      for (let column = size - 1; column >= 0; column -= 1) {
        path.push(row * size + column);
      }
    }
  }
  return path;
}

/**
 * Random Hamiltonian path via backbite moves. Each move adds an edge from an
 * endpoint to a random neighbour and removes the edge that closes the cycle,
 * so the result is always a valid path and construction stays O(n^2).
 */
function backbitePath(size: number, rng: Rng, steps: number): number[] {
  const path = snakePath(size);
  const position = new Array<number>(size * size).fill(0);
  path.forEach((cell, index) => {
    position[cell] = index;
  });

  const reverse = (from: number, to: number): void => {
    for (let left = from, right = to; left < right; left += 1, right -= 1) {
      const temporary = path[left]!;
      path[left] = path[right]!;
      path[right] = temporary;
      position[path[left]!] = left;
      position[path[right]!] = right;
    }
  };

  for (let step = 0; step < steps; step += 1) {
    const fromHead = rng() < 0.5;
    const endIndex = fromHead ? 0 : path.length - 1;
    const endCell = path[endIndex];
    if (endCell === undefined) {
      break;
    }
    const row = Math.floor(endCell / size);
    const column = endCell % size;
    const neighbours = orthogonalNeighbours(size, row, column);
    const neighbour = neighbours[randomInt(rng, neighbours.length)];
    if (neighbour === undefined) {
      continue;
    }
    const joinIndex = position[neighbour]!;
    if (fromHead) {
      if (joinIndex <= 1) {
        continue;
      }
      reverse(0, joinIndex - 1);
    } else {
      if (joinIndex >= path.length - 2) {
        continue;
      }
      reverse(joinIndex + 1, path.length - 1);
    }
  }
  return path;
}

function spiralPath(size: number): number[] {
  const path: number[] = [];
  let top = 0;
  let bottom = size - 1;
  let left = 0;
  let right = size - 1;
  while (top <= bottom && left <= right) {
    for (let column = left; column <= right; column += 1) {
      path.push(top * size + column);
    }
    top += 1;
    for (let row = top; row <= bottom; row += 1) {
      path.push(row * size + right);
    }
    right -= 1;
    if (top <= bottom) {
      for (let column = right; column >= left; column -= 1) {
        path.push(bottom * size + column);
      }
      bottom -= 1;
    }
    if (left <= right) {
      for (let row = bottom; row >= top; row -= 1) {
        path.push(row * size + left);
      }
      left += 1;
    }
  }
  return path;
}

/** Cuts a Hamiltonian path into contiguous segments, one per solution star. */
function partitionAlongPath(
  size: number,
  solution: readonly number[],
  path: readonly number[],
): number[][] {
  const position = new Array<number>(size * size).fill(0);
  path.forEach((cell, index) => {
    position[cell] = index;
  });
  const starPositions: number[] = [];
  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column !== undefined) {
      starPositions.push(position[row * size + column]!);
    }
  }
  starPositions.sort((a, b) => a - b);

  const bounds: number[] = [0];
  for (let index = 1; index < starPositions.length; index += 1) {
    const previous = starPositions[index - 1]!;
    const current = starPositions[index]!;
    bounds.push(Math.floor((previous + current) / 2) + 1);
  }
  bounds.push(size * size);

  const colors = Array.from({ length: size }, () => Array<number>(size).fill(-1));
  for (let color = 0; color < size; color += 1) {
    const start = bounds[color] ?? 0;
    const end = bounds[color + 1] ?? size * size;
    for (let index = start; index < end; index += 1) {
      const cell = path[index];
      if (cell === undefined) {
        continue;
      }
      colors[Math.floor(cell / size)]![cell % size] = color;
    }
  }
  return colors;
}

function growPathSeed(
  size: number,
  solution: readonly number[],
  rng: Rng,
  spiral: boolean,
): number[][] {
  const path = spiral ? spiralPath(size) : backbitePath(size, rng, size * size * 6);
  return partitionAlongPath(size, solution, path);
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

function findTargetedMove(
  colors: readonly (readonly number[])[],
  size: number,
  alternatives: readonly (readonly number[])[],
  stars: ReadonlySet<number>,
  rng: Rng,
): TargetedMove | undefined {
  const removable = removableCells(colors, size);
  const coverage = new Map<number, number>();
  for (const alternative of alternatives) {
    for (let row = 0; row < size; row += 1) {
      const column = alternative[row];
      if (column === undefined) continue;
      const index = row * size + column;
      if (!stars.has(index)) {
        coverage.set(index, (coverage.get(index) ?? 0) + 1);
      }
    }
  }

  const collectCandidates = (
    onlyAlternativeCells: boolean,
  ): { move: TargetedMove; score: number }[] => {
    const candidates: { move: TargetedMove; score: number }[] = [];
    const visitCell = (row: number, column: number): void => {
      const index = row * size + column;
      if (stars.has(index) || removable[index] !== 1) {
        return;
      }
      const fromColor = colors[row]?.[column];
      if (fromColor === undefined) {
        return;
      }
      const score = coverage.get(index) ?? 0;
      for (const neighbour of orthogonalNeighbours(size, row, column)) {
        const nr = Math.floor(neighbour / size);
        const nc = neighbour % size;
        const toColor = colors[nr]?.[nc];
        if (toColor !== undefined && toColor !== fromColor) {
          candidates.push({ move: { row, column, color: toColor }, score });
        }
      }
    };

    if (onlyAlternativeCells) {
      for (const alternative of alternatives) {
        for (let row = 0; row < size; row += 1) {
          const column = alternative[row];
          if (column !== undefined) visitCell(row, column);
        }
      }
    } else {
      for (let row = 0; row < size; row += 1) {
        for (let column = 0; column < size; column += 1) {
          visitCell(row, column);
        }
      }
    }
    return candidates;
  };

  let candidates = collectCandidates(true);
  if (candidates.length === 0) {
    candidates = collectCandidates(false);
  }
  if (candidates.length === 0) {
    return undefined;
  }
  let bestScore = -1;
  for (const candidate of candidates) {
    if (candidate.score > bestScore) bestScore = candidate.score;
  }
  const best = candidates.filter((candidate) => candidate.score === bestScore);
  const chosen = best[randomInt(rng, best.length)];
  return chosen?.move;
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
  work: WorkCounter,
  profile?: PhaseProfiler,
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
  for (; moves < maxMoves && !work.exceeded; moves += 1) {
    const puzzle: Puzzle = { size, colors: current, connectivity: 'connected4' };
    const result = timePhase(profile, 'oracle', () =>
      solveExhaustiveFast(puzzle, { maxSolutions: 4, maxNodes: 10_000_000 }),
    );
    nodes += result.nodes;
    addWork(work, 'oracleNodes', result.nodes);
    addWork(work, 'oracleCalls', 1);
    if (result.status === 'unique') {
      return { colors: current, status: 'unique', moves, nodes };
    }
    if (work.exceeded || result.status === 'unknown' || result.status === 'none') {
      return {
        colors: current,
        status: work.exceeded ? 'unknown' : result.status,
        moves,
        nodes,
      };
    }

    const alternatives = result.solutions.filter((candidate) => !sameSolution(candidate, solution));
    if (alternatives.length === 0) {
      return { colors: current, status: 'multiple', moves, nodes };
    }
    const move = timePhase(profile, 'repair', () =>
      findTargetedMove(current, size, alternatives, stars, rng),
    );
    if (move === undefined) {
      return { colors: current, status: 'multiple', moves, nodes };
    }
    current[move.row]![move.column] = move.color;
  }

  return { colors: current, status: 'multiple', moves, nodes };
}

export function generateTargeted(options: TargetedGeneratorOptions): GeneratorResult {
  return runTargeted(options, createWork(options.maxWork), options.profile);
}

function runTargeted(
  options: TargetedGeneratorOptions,
  work: WorkCounter,
  profile?: PhaseProfiler,
): GeneratorResult {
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

  for (; attempts < maxAttempts && !work.exceeded; attempts += 1) {
    const solution = randomValidSolution(size, rng);
    if (solution === undefined) {
      break;
    }
    const seed = timePhase(profile, 'seed', () =>
      seedMode === 'wavy'
        ? growWavySeed(size, solution, rng)
        : seedMode === 'maze'
          ? growMazeSeed(size, solution, rng, growthMode)
          : seedMode === 'path' || seedMode === 'spiral'
            ? growPathSeed(size, solution, rng, seedMode === 'spiral')
            : growConnectedSeed(size, solution, rng, growthMode, seedMode === 'sprawl'),
    );
    const repaired = repairTargeted(seed, size, solution, maxMoves, rng, work, profile);
    moves += repaired.moves;
    nodes += repaired.nodes;
    if (repaired.status !== 'unique') {
      if (work.exceeded) {
        break;
      }
      continue;
    }

    const puzzle: Puzzle = {
      size,
      colors: repaired.colors,
      connectivity: 'connected4',
    };
    const level: Level = { puzzle, solution };
    const baseMetrics: GeneratorMetrics = {
      attempts: attempts + 1,
      moves,
      placements: 0,
      initialRainbow: 0,
      finalRainbow: 1,
      oracleNodes: nodes,
    };
    if (options.rateResult === true) {
      const rating = rateWithWork(puzzle, work, profile);
      return {
        status: 'found',
        level,
        rating,
        metrics: { ...baseMetrics, work: work.used, workBreakdown: snapshotBreakdown(work) },
      };
    }
    return {
      status: 'found',
      level,
      metrics: { ...baseMetrics, work: work.used, workBreakdown: snapshotBreakdown(work) },
    };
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
      work: work.used,
      workBreakdown: snapshotBreakdown(work),
    },
    reason: work.exceeded
      ? 'work budget exceeded'
      : `no unique level found in ${attempts} attempts`,
  };
}

interface HillClimbResult {
  readonly level: Level;
  readonly rating?: RatingResult;
  readonly moves: number;
  readonly nodes: number;
  readonly reached: boolean;
  readonly bestScore: number;
}

interface ClimbMove {
  readonly row: number;
  readonly column: number;
  readonly color: number;
}

/**
 * Cheap search score: solves with the tier capped at the target. A unique
 * candidate that would need a higher tier returns `cap + 0.5` instead, so the
 * climb does not pay for D7/D8 work it is not looking for.
 */
function searchScore(
  puzzle: Puzzle,
  cap: SolverTier,
  work: WorkCounter,
  profile?: PhaseProfiler,
): number {
  const solverWork = createSolverWork();
  const result = timePhase(profile, 'solver', () =>
    solve(puzzle, createEmptyState(puzzle.size), {
      maxTier: cap,
      maxD8Depth: 2,
      work: solverWork,
    }),
  );
  mergeSolverWork(work, solverWork);
  addWork(work, 'solverSteps', result.steps.length);
  addWork(work, 'solverCalls', 1);
  if (result.status === 'solved') {
    if (result.steps.some((step) => step.technique === 'D8.2')) {
      return 8.2;
    }
    if (result.steps.some((step) => step.technique === 'D8.1')) {
      return 8.1;
    }
    let tier = 0;
    for (const step of result.steps) {
      if (step.tier > tier) {
        tier = step.tier;
      }
    }
    return tier;
  }
  if (cap >= 8 && result.status === 'stuck') {
    return 9;
  }
  return cap + 0.5;
}

function hillClimb(
  level: Level,
  targetScore: number,
  maxMoves: number,
  rng: Rng,
  annealing: boolean,
  lookahead = 1,
  work: WorkCounter = createWork(),
  profile?: PhaseProfiler,
  initialScore?: number,
): HillClimbResult | undefined {
  const solution = level.solution;
  if (solution === undefined) {
    return undefined;
  }
  const size = level.puzzle.size;
  const cap = Math.min(8, Math.max(0, Math.ceil(targetScore))) as SolverTier;
  // `searchScore` reports cap + 0.5 for a board that needs a higher tier. That is
  // useful for exploration but must not count as reaching the target.
  const reachesTarget = (value: number): boolean =>
    targetScore >= 9 ? value >= 9 : value >= targetScore && value < cap + 0.5;
  const stars = new Set<number>();
  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column !== undefined) {
      stars.add(row * size + column);
    }
  }

  const colors = level.puzzle.colors.map((row) => [...row]);
  let score = initialScore ?? searchScore(level.puzzle, cap, work, profile);
  let bestLevel: Level = {
    puzzle: { size, colors: colors.map((row) => [...row]), connectivity: 'connected4' },
    solution,
  };
  let bestScore = score;
  let moves = 0;
  let nodes = 0;
  if (reachesTarget(score)) {
    const rating = rateWithWork(level.puzzle, work, profile);
    if (reachesTarget(ratingScore(rating))) {
      return { level, rating, moves, nodes, reached: true, bestScore: score };
    }
  }

  const evaluate = (move: ClimbMove): number | undefined => {
    const previous = colors[move.row]?.[move.column];
    if (previous === undefined) {
      return undefined;
    }
    colors[move.row]![move.column] = move.color;
    const puzzle: Puzzle = { size, colors, connectivity: 'connected4' };
    const unique = timePhase(profile, 'oracle', () =>
      solveExhaustiveFast(puzzle, { maxNodes: 5_000_000 }),
    );
    nodes += unique.nodes;
    addWork(work, 'oracleNodes', unique.nodes);
    addWork(work, 'oracleCalls', 1);
    if (unique.status !== 'unique' || work.exceeded) {
      colors[move.row]![move.column] = previous;
      return undefined;
    }
    const candidateScore = searchScore(puzzle, cap, work, profile);
    colors[move.row]![move.column] = previous;
    return candidateScore;
  };

  for (let attempt = 0; attempt < maxMoves && !work.exceeded; attempt += 1) {
    const candidates: ClimbMove[] = [];
    const removable = removableCells(colors, size);
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        const index = row * size + column;
        if (stars.has(index) || removable[index] !== 1) {
          continue;
        }
        const fromColor = colors[row]?.[column];
        if (fromColor === undefined) {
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

    let best: { move: ClimbMove; score: number } | undefined;
    const sampleCount = Math.min(lookahead, candidates.length);
    const sampled = new Set<number>();
    while (sampled.size < sampleCount) {
      sampled.add(randomInt(rng, candidates.length));
    }
    let hit: ClimbMove | undefined;
    for (const index of sampled) {
      const move = candidates[index];
      if (move === undefined) continue;
      const candidateScore = evaluate(move);
      if (work.exceeded) break;
      if (candidateScore === undefined) continue;
      if (reachesTarget(candidateScore)) {
        hit = move;
        break;
      }
      if (best === undefined || candidateScore > best.score) {
        best = { move, score: candidateScore };
      }
    }
    if (hit !== undefined) {
      const previousColor = colors[hit.row]?.[hit.column];
      if (previousColor === undefined) {
        continue;
      }
      colors[hit.row]![hit.column] = hit.color;
      const finalPuzzle: Puzzle = {
        size,
        colors: colors.map((row) => [...row]),
        connectivity: 'connected4',
      };
      const rating = rateWithWork(finalPuzzle, work, profile);
      if (reachesTarget(ratingScore(rating))) {
        return {
          level: { puzzle: finalPuzzle, solution },
          rating,
          moves: moves + 1,
          nodes,
          reached: true,
          bestScore: ratingScore(rating),
        };
      }
      colors[hit.row]![hit.column] = previousColor;
    }
    if (work.exceeded || best === undefined) {
      continue;
    }

    const previous = colors[best.move.row]?.[best.move.column];
    if (previous === undefined) {
      continue;
    }
    colors[best.move.row]![best.move.column] = best.move.color;
    if (best.score > bestScore) {
      bestScore = best.score;
      bestLevel = {
        puzzle: { size, colors: colors.map((row) => [...row]), connectivity: 'connected4' },
        solution,
      };
    }

    const delta = best.score - score;
    const temperature = Math.max(0.05, 2 * (1 - attempt / maxMoves));
    const accept = delta >= 0 || (annealing && rng() < Math.exp(delta / temperature));
    if (accept) {
      score = best.score;
      moves += 1;
      if (reachesTarget(score)) {
        const finalPuzzle: Puzzle = {
          size,
          colors: colors.map((row) => [...row]),
          connectivity: 'connected4',
        };
        const rating = rateWithWork(finalPuzzle, work, profile);
        if (reachesTarget(ratingScore(rating))) {
          return {
            level: { puzzle: finalPuzzle, solution },
            rating,
            moves,
            nodes,
            reached: true,
            bestScore: score,
          };
        }
      }
    } else {
      colors[best.move.row]![best.move.column] = previous;
    }
  }

  if (work.exceeded) {
    return undefined;
  }
  return { level: bestLevel, moves, nodes, reached: false, bestScore };
}

export function generateRated(options: RatedGeneratorOptions): GeneratorResult {
  const targetTier = options.targetTier ?? 0;
  const targetScore = options.requireMax === true ? 9 : targetTier;
  const maxScore = options.maxScore ?? Number.POSITIVE_INFINITY;
  const maxCandidates = options.maxCandidates ?? 3;
  const maxHillMoves = options.maxHillMoves ?? 30;
  const seed = options.seed ?? 1;
  const work = createWork(options.maxWork);
  let attempts = 0;
  let moves = 0;
  let nodes = 0;

  for (
    let candidateIndex = 0;
    candidateIndex < maxCandidates && !work.exceeded;
    candidateIndex += 1
  ) {
    const candidate = runTargeted(
      {
        size: options.size,
        seed: deriveSeed(seed, candidateIndex),
        maxAttempts: options.maxAttempts ?? 6,
        maxMoves: options.maxMoves ?? 120,
        growthMode: options.growthMode ?? 'varied',
        seedMode: options.seedMode ?? 'connected',
        rateResult: true,
      },
      work,
    );
    attempts += candidate.metrics.attempts;
    nodes += candidate.metrics.oracleNodes ?? 0;
    if (
      candidate.status !== 'found' ||
      candidate.level === undefined ||
      candidate.rating === undefined
    ) {
      continue;
    }

    const candidateScore = ratingScore(candidate.rating);
    if (candidateScore > maxScore) {
      continue;
    }
    if (candidateScore >= targetScore) {
      return {
        status: 'found',
        level: candidate.level,
        rating: candidate.rating,
        metrics: {
          ...candidate.metrics,
          attempts,
          oracleNodes: nodes,
          work: work.used,
          workBreakdown: snapshotBreakdown(work),
        },
      };
    }
    if (work.exceeded) {
      break;
    }

    let currentLevel = candidate.level;
    const cap = Math.min(8, Math.max(0, Math.ceil(targetScore))) as SolverTier;
    let currentScore =
      candidate.rating.status === 'rated'
        ? ratingScore(candidate.rating)
        : searchScore(candidate.level.puzzle, cap, work, options.profile);
    if (work.exceeded) {
      break;
    }
    const warmRestarts = Math.max(0, options.warmRestarts ?? 2);
    for (let round = 0; round <= warmRestarts && !work.exceeded; round += 1) {
      const climbed = hillClimb(
        currentLevel,
        targetScore,
        maxHillMoves,
        mulberry32(deriveSeed(seed, 100 + candidateIndex, round)),
        options.annealing !== false,
        Math.max(1, options.lookahead ?? 6),
        work,
        options.profile,
        currentScore,
      );
      if (climbed === undefined) {
        break;
      }
      moves += climbed.moves;
      nodes += climbed.nodes;
      if (
        climbed.reached &&
        climbed.rating !== undefined &&
        ratingScore(climbed.rating) >= targetScore &&
        ratingScore(climbed.rating) <= maxScore
      ) {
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
            work: work.used,
            workBreakdown: snapshotBreakdown(work),
          },
        };
      }
      if (round === warmRestarts || climbed.bestScore <= currentScore) {
        break;
      }
      currentLevel = climbed.level;
      currentScore = climbed.bestScore;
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
      work: work.used,
      workBreakdown: snapshotBreakdown(work),
    },
    reason: work.exceeded
      ? 'work budget exceeded'
      : maxScore < Number.POSITIVE_INFINITY
        ? `no level reached rating ${targetScore}-${maxScore}`
        : `no level reached rating ${targetScore}`,
  };
}
