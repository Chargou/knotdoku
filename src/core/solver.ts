import { cellRefFromIndex, colorAt, withCell } from './model';
import type { BoardState, CellRef, Puzzle } from './model';
import { isSolved } from './validation';

export type SolverTier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type TechniqueId =
  | 'D0.1'
  | 'D0.2'
  | 'D0.3'
  | 'D1.1'
  | 'D1.2'
  | 'D1.3'
  | 'D2.1'
  | 'D2.2'
  | 'D3'
  | 'D4.1'
  | 'D4.2'
  | 'D5.1'
  | 'D5.2'
  | 'D6'
  | 'D7'
  | 'D8.1'
  | 'D8.2'
  | 'D8.3';

export type UnitType = 'row' | 'column' | 'color';

export interface UnitRef {
  readonly type: UnitType;
  readonly index: number;
}

export interface Step {
  readonly technique: TechniqueId;
  readonly name: string;
  readonly tier: SolverTier;
  readonly placements: readonly CellRef[];
  readonly crossings: readonly CellRef[];
  readonly units: readonly UnitRef[];
  readonly explanation: string;
  readonly contradiction?: ContradictionInfo;
}

export interface StateIssue {
  readonly message: string;
  readonly cells: readonly CellRef[];
}

export interface ContradictionInfo {
  readonly hypothesis: CellRef;
  readonly state: BoardState;
  readonly issues: readonly StateIssue[];
}

export type NextStep =
  | { readonly kind: 'step'; readonly step: Step }
  | { readonly kind: 'solved' }
  | { readonly kind: 'contradiction'; readonly issues: readonly StateIssue[] }
  | { readonly kind: 'stuck' }
  | { readonly kind: 'unknown'; readonly reason: string };

export type SolveStatus = 'solved' | 'stuck' | 'contradiction' | 'unknown';

export interface SolveResult {
  readonly status: SolveStatus;
  readonly tier: SolverTier;
  readonly steps: readonly Step[];
  readonly state: BoardState;
  readonly issues: readonly StateIssue[];
}

export type D8Depth = 1 | 2 | 3;

export interface SolverWork {
  analyses: number;
  analysisCells: number;
  propagations: number;
  hypotheses: number;
  clusterMasks: number;
  d8Nodes: number;
}

export function createSolverWork(): SolverWork {
  return {
    analyses: 0,
    analysisCells: 0,
    propagations: 0,
    hypotheses: 0,
    clusterMasks: 0,
    d8Nodes: 0,
  };
}

let activeSolverWork: SolverWork | null = null;

function chargeSolver(field: keyof SolverWork, units = 1): void {
  if (activeSolverWork !== null) {
    activeSolverWork[field] += Math.max(0, units);
  }
}

function withSolverWork<T>(work: SolverWork | undefined, run: () => T): T {
  const previous = activeSolverWork;
  activeSolverWork = work ?? null;
  try {
    return run();
  } finally {
    activeSolverWork = previous;
  }
}

export interface SolveOptions {
  readonly maxSteps?: number;
  readonly maxTier?: SolverTier;
  readonly maxD8Depth?: D8Depth;
  readonly work?: SolverWork;
}

export interface FindStepOptions {
  readonly maxTier?: SolverTier;
  readonly maxD8Depth?: D8Depth;
  /** Skip steps that would place a pin and keep looking for crossing-only steps. */
  readonly skipPlacements?: boolean;
}

interface UnitState {
  readonly ref: UnitRef;
  candidates: number[];
  pins: number[];
}

interface Analysis {
  readonly units: readonly UnitState[];
  readonly rows: readonly UnitState[];
  readonly columns: readonly UnitState[];
  readonly colors: readonly UnitState[];
  readonly issues: readonly StateIssue[];
}

function indexToRef(puzzle: Puzzle, index: number): CellRef {
  return cellRefFromIndex(puzzle.size, index);
}

function unitLabel(unit: UnitRef): string {
  if (unit.type === 'row') {
    return `row ${unit.index + 1}`;
  }
  if (unit.type === 'column') {
    return `column ${unit.index + 1}`;
  }
  return `color ${unit.index + 1}`;
}

function makeStep(
  puzzle: Puzzle,
  technique: TechniqueId,
  name: string,
  tier: SolverTier,
  placements: readonly number[],
  crossings: readonly number[],
  units: readonly UnitRef[],
  explanation: string,
  contradiction?: ContradictionInfo,
): Step {
  return {
    technique,
    name,
    tier,
    placements: placements.map((index) => indexToRef(puzzle, index)),
    crossings: crossings.map((index) => indexToRef(puzzle, index)),
    units,
    explanation,
    ...(contradiction === undefined ? {} : { contradiction }),
  };
}

function popcount(value: number): number {
  let count = 0;
  let remaining = value;
  while (remaining > 0) {
    count += remaining & 1;
    remaining >>>= 1;
  }
  return count;
}

function* masksWithCount(bitCount: number, minCount: number, maxCount: number): Generator<number> {
  const upper = Math.min(maxCount, bitCount);
  if (minCount < 1 || minCount > upper) {
    return;
  }
  if (minCount === maxCount) {
    const limit = 1 << bitCount;
    let mask = (1 << minCount) - 1;
    while (mask < limit) {
      yield mask;
      const lowBit = mask & -mask;
      const next = mask + lowBit;
      if (next === 0 || next >= limit) {
        return;
      }
      mask = (((next ^ mask) >>> 2) / lowBit) | next;
    }
    return;
  }
  const limit = 1 << bitCount;
  for (let mask = 1; mask < limit; mask += 1) {
    const selectedCount = popcount(mask);
    if (selectedCount >= minCount && selectedCount <= upper) {
      yield mask;
    }
  }
}

function adjacent(size: number, left: number, right: number): boolean {
  if (left === right) {
    return false;
  }
  const leftRow = Math.floor(left / size);
  const leftColumn = left % size;
  const rightRow = Math.floor(right / size);
  const rightColumn = right % size;
  return Math.abs(leftRow - rightRow) <= 1 && Math.abs(leftColumn - rightColumn) <= 1;
}

function neighbours8(size: number, index: number): number[] {
  const row = Math.floor(index / size);
  const column = index % size;
  const result: number[] = [];
  for (let rowDelta = -1; rowDelta <= 1; rowDelta += 1) {
    for (let columnDelta = -1; columnDelta <= 1; columnDelta += 1) {
      if (rowDelta === 0 && columnDelta === 0) {
        continue;
      }
      const nextRow = row + rowDelta;
      const nextColumn = column + columnDelta;
      if (nextRow >= 0 && nextRow < size && nextColumn >= 0 && nextColumn < size) {
        result.push(nextRow * size + nextColumn);
      }
    }
  }
  return result;
}

function makeUnit(ref: UnitRef): UnitState {
  return { ref, candidates: [], pins: [] };
}

type AnalysisSlot = 'normal' | 'propagate';

interface AnalysisWorkspace {
  readonly size: number;
  readonly rows: UnitState[];
  readonly columns: UnitState[];
  readonly colors: UnitState[];
  readonly units: UnitState[];
  readonly issues: StateIssue[];
}

// Normal finds may still be holding an Analysis while a later contradiction
// finder runs a propagation closure, so give propagations their own reusable
// workspaces. This avoids per-analysis unit allocation without invalidating
// outer analyses that D4/D5 finders still read.
const analysisWorkspaces: Record<AnalysisSlot, AnalysisWorkspace | null> = {
  normal: null,
  propagate: null,
};

function getAnalysisWorkspace(size: number, slot: AnalysisSlot): AnalysisWorkspace {
  const existing = analysisWorkspaces[slot];
  if (existing !== null && existing.size === size) {
    existing.issues.length = 0;
    for (const unit of existing.units) {
      unit.candidates.length = 0;
      unit.pins.length = 0;
    }
    return existing;
  }
  const rows = Array.from({ length: size }, (_, index) => makeUnit({ type: 'row', index }));
  const columns = Array.from({ length: size }, (_, index) => makeUnit({ type: 'column', index }));
  const colors = Array.from({ length: size }, (_, index) => makeUnit({ type: 'color', index }));
  const workspace: AnalysisWorkspace = {
    size,
    rows,
    columns,
    colors,
    units: [...rows, ...columns, ...colors],
    issues: [],
  };
  analysisWorkspaces[slot] = workspace;
  return workspace;
}

function unitCells(puzzle: Puzzle, ref: UnitRef): number[] {
  const size = puzzle.size;
  const cells: number[] = [];
  if (ref.type === 'row') {
    for (let column = 0; column < size; column += 1) {
      cells.push(ref.index * size + column);
    }
  } else if (ref.type === 'column') {
    for (let row = 0; row < size; row += 1) {
      cells.push(row * size + ref.index);
    }
  } else {
    for (let row = 0; row < size; row += 1) {
      const colorRow = puzzle.colors[row];
      for (let column = 0; column < size; column += 1) {
        if (colorRow?.[column] === ref.index) {
          cells.push(row * size + column);
        }
      }
    }
  }
  return cells;
}

function buildAnalysis(puzzle: Puzzle, state: BoardState, slot: AnalysisSlot = 'normal'): Analysis {
  const size = puzzle.size;
  if (state.size !== size) {
    throw new RangeError(`State size ${state.size} does not match puzzle size ${size}`);
  }
  chargeSolver('analyses');
  chargeSolver('analysisCells', size * size);

  const workspace = getAnalysisWorkspace(size, slot);
  const { rows, columns, colors, issues } = workspace;
  const allPins = new Set<number>();

  for (let row = 0; row < size; row += 1) {
    const rowUnit = rows[row]!;
    const colorRow = puzzle.colors[row];
    for (let column = 0; column < size; column += 1) {
      const index = row * size + column;
      const status = state.cells[index];
      if (status === undefined) {
        throw new RangeError(`Missing cell status at index ${index}`);
      }
      const color = colorRow?.[column];
      if (color === undefined) {
        throw new RangeError(`No color at (${row}, ${column})`);
      }
      const columnUnit = columns[column]!;
      const colorUnit = colors[color]!;
      if (status === 'pin') {
        allPins.add(index);
        rowUnit.pins.push(index);
        columnUnit.pins.push(index);
        colorUnit.pins.push(index);
      } else if (status === 'unknown') {
        rowUnit.candidates.push(index);
        columnUnit.candidates.push(index);
        colorUnit.candidates.push(index);
      }
    }
  }

  const units = workspace.units;
  for (const unit of units) {
    if (unit.pins.length > 1) {
      issues.push({
        message: `${unitLabel(unit.ref)} has more than one pin`,
        cells: unit.pins.map((index) => indexToRef(puzzle, index)),
      });
    }
    if (unit.pins.length === 0 && unit.candidates.length === 0) {
      issues.push({
        message: `${unitLabel(unit.ref)} has no candidates and no pin`,
        cells: unitCells(puzzle, unit.ref).map((index) => indexToRef(puzzle, index)),
      });
    }
  }

  const pinList = [...allPins];
  for (let left = 0; left < pinList.length; left += 1) {
    const first = pinList[left];
    if (first === undefined) {
      continue;
    }
    for (let right = left + 1; right < pinList.length; right += 1) {
      const second = pinList[right];
      if (second !== undefined && adjacent(size, first, second)) {
        issues.push({
          message: 'Pins may not touch',
          cells: [indexToRef(puzzle, first), indexToRef(puzzle, second)],
        });
      }
    }
  }

  return { units, rows, columns, colors, issues };
}

function analysisIsSolved(analysis: Analysis): boolean {
  if (analysis.issues.length > 0) return false;
  for (const unit of analysis.units) {
    if (unit.pins.length !== 1) return false;
  }
  return true;
}

function findD02(puzzle: Puzzle, analysis: Analysis): NextStep | undefined {
  for (const unit of analysis.units) {
    if (unit.pins.length === 1 && unit.candidates.length > 0) {
      return {
        kind: 'step',
        step: makeStep(
          puzzle,
          'D0.2',
          'Occupied Unit',
          0,
          [],
          unit.candidates,
          [unit.ref],
          `${unitLabel(unit.ref)} already has a pin; cross out its other cells.`,
        ),
      };
    }
  }
  return undefined;
}

function findD03(puzzle: Puzzle, state: BoardState, analysis: Analysis): NextStep | undefined {
  const pinIndices = new Set<number>();
  for (const unit of analysis.rows) {
    for (const pin of unit.pins) {
      pinIndices.add(pin);
    }
  }
  const crossings = new Set<number>();
  for (const pin of pinIndices) {
    for (const neighbour of neighbours8(puzzle.size, pin)) {
      if (state.cells[neighbour] === 'unknown') {
        crossings.add(neighbour);
      }
    }
  }
  if (crossings.size === 0) {
    return undefined;
  }
  return {
    kind: 'step',
    step: makeStep(
      puzzle,
      'D0.3',
      'Touching',
      0,
      [],
      [...crossings],
      [],
      'Cells touching a pin cannot contain another pin.',
    ),
  };
}

function findD01(puzzle: Puzzle, analysis: Analysis): NextStep | undefined {
  for (const unit of analysis.units) {
    if (unit.pins.length === 0 && unit.candidates.length === 1) {
      const candidate = unit.candidates[0];
      if (candidate === undefined) {
        continue;
      }
      return {
        kind: 'step',
        step: makeStep(
          puzzle,
          'D0.1',
          'Last Candidate',
          0,
          [candidate],
          [],
          [unit.ref],
          `${unitLabel(unit.ref)} has only one candidate; place a pin there.`,
        ),
      };
    }
  }
  return undefined;
}

function findD11(puzzle: Puzzle, state: BoardState, analysis: Analysis): NextStep | undefined {
  const size = puzzle.size;
  for (const colorUnit of analysis.colors) {
    if (colorUnit.pins.length > 0 || colorUnit.candidates.length < 2) {
      continue;
    }
    const first = colorUnit.candidates[0];
    if (first === undefined) {
      continue;
    }
    const firstRow = Math.floor(first / size);
    const firstColumn = first % size;
    let sameRow = true;
    let sameColumn = true;
    for (const candidate of colorUnit.candidates) {
      const row = Math.floor(candidate / size);
      const column = candidate % size;
      if (row !== firstRow) sameRow = false;
      if (column !== firstColumn) sameColumn = false;
      if (!sameRow && !sameColumn) break;
    }
    if (sameRow === sameColumn) {
      continue;
    }

    const crossings: number[] = [];
    if (sameRow) {
      for (let column = 0; column < size; column += 1) {
        const index = firstRow * size + column;
        if (
          state.cells[index] === 'unknown' &&
          puzzle.colors[firstRow]?.[column] !== colorUnit.ref.index
        ) {
          crossings.push(index);
        }
      }
    } else {
      for (let row = 0; row < size; row += 1) {
        const index = row * size + firstColumn;
        if (
          state.cells[index] === 'unknown' &&
          puzzle.colors[row]?.[firstColumn] !== colorUnit.ref.index
        ) {
          crossings.push(index);
        }
      }
    }

    if (crossings.length > 0) {
      const line: UnitRef = sameRow
        ? { type: 'row', index: firstRow }
        : { type: 'column', index: firstColumn };
      return {
        kind: 'step',
        step: makeStep(
          puzzle,
          'D1.1',
          'Line Lock',
          1,
          [],
          crossings,
          [colorUnit.ref, line],
          `${unitLabel(colorUnit.ref)}'s candidates all lie in ${unitLabel(line)}; cross other colors there.`,
        ),
      };
    }
  }
  return undefined;
}

function findD12(puzzle: Puzzle, state: BoardState, analysis: Analysis): NextStep | undefined {
  const size = puzzle.size;
  for (const orientation of ['row', 'column'] as const) {
    const lineUnits = orientation === 'row' ? analysis.rows : analysis.columns;
    for (const lineUnit of lineUnits) {
      if (lineUnit.pins.length > 0 || lineUnit.candidates.length === 0) {
        continue;
      }
      const firstCandidate = lineUnit.candidates[0];
      if (firstCandidate === undefined) continue;
      const colorIndex = puzzle.colors[Math.floor(firstCandidate / size)]?.[firstCandidate % size];
      if (colorIndex === undefined) continue;
      let singleColor = true;
      for (const index of lineUnit.candidates) {
        if (puzzle.colors[Math.floor(index / size)]?.[index % size] !== colorIndex) {
          singleColor = false;
          break;
        }
      }
      if (!singleColor) {
        continue;
      }
      const colorUnit = analysis.colors[colorIndex];
      if (colorUnit === undefined) {
        continue;
      }

      const crossings: number[] = [];
      for (const index of colorUnit.candidates) {
        const row = Math.floor(index / size);
        const column = index % size;
        const inLine =
          orientation === 'row' ? row === lineUnit.ref.index : column === lineUnit.ref.index;
        if (!inLine && state.cells[index] === 'unknown') {
          crossings.push(index);
        }
      }

      if (crossings.length > 0) {
        return {
          kind: 'step',
          step: makeStep(
            puzzle,
            'D1.2',
            'Color Lock',
            1,
            [],
            crossings,
            [lineUnit.ref, colorUnit.ref],
            `${unitLabel(lineUnit.ref)}'s candidates all belong to ${unitLabel(colorUnit.ref)}; cross that color outside the line.`,
          ),
        };
      }
    }
  }
  return undefined;
}

function findD13(puzzle: Puzzle, state: BoardState, analysis: Analysis): NextStep | undefined {
  const size = puzzle.size;
  for (const unit of analysis.units) {
    if (unit.candidates.length === 0) {
      continue;
    }
    let minRow = size;
    let maxRow = -1;
    let minColumn = size;
    let maxColumn = -1;
    for (const candidate of unit.candidates) {
      const row = Math.floor(candidate / size);
      const column = candidate % size;
      if (row < minRow) minRow = row;
      if (row > maxRow) maxRow = row;
      if (column < minColumn) minColumn = column;
      if (column > maxColumn) maxColumn = column;
    }
    // A cell adjacent to every candidate must lie in the intersection of all
    // candidate 3x3 neighbourhoods; if the candidates span more than 3
    // rows/columns that intersection is empty.
    const firstRow = Math.max(0, maxRow - 1);
    const lastRow = Math.min(size - 1, minRow + 1);
    const firstColumn = Math.max(0, maxColumn - 1);
    const lastColumn = Math.min(size - 1, minColumn + 1);
    if (firstRow > lastRow || firstColumn > lastColumn) {
      continue;
    }
    const candidateSet = new Set(unit.candidates);
    const crossings: number[] = [];
    for (let row = firstRow; row <= lastRow; row += 1) {
      for (let column = firstColumn; column <= lastColumn; column += 1) {
        const index = row * size + column;
        if (state.cells[index] !== 'unknown' || candidateSet.has(index)) {
          continue;
        }
        if (unit.candidates.every((candidate) => adjacent(size, index, candidate))) {
          crossings.push(index);
        }
      }
    }

    if (crossings.length > 0) {
      return {
        kind: 'step',
        step: makeStep(
          puzzle,
          'D1.3',
          'Common Neighbour',
          1,
          [],
          crossings,
          [unit.ref],
          `Cells touching every candidate of ${unitLabel(unit.ref)} cannot be pins.`,
        ),
      };
    }
  }
  return undefined;
}

interface ClusterTechnique {
  readonly technique: TechniqueId;
  readonly tier: SolverTier;
}

function clusterTechnique(kind: 'color' | 'line', count: number): ClusterTechnique {
  if (count === 2) {
    return kind === 'color' ? { technique: 'D2.1', tier: 2 } : { technique: 'D2.2', tier: 2 };
  }
  if (count === 3) {
    return kind === 'color' ? { technique: 'D4.1', tier: 4 } : { technique: 'D4.2', tier: 4 };
  }
  return kind === 'color' ? { technique: 'D5.1', tier: 5 } : { technique: 'D5.2', tier: 5 };
}

function findColorCluster(
  puzzle: Puzzle,
  state: BoardState,
  analysis: Analysis,
  minCount: number,
  maxCount: number,
): NextStep | undefined {
  const size = puzzle.size;

  for (const orientation of ['row', 'column'] as const) {
    const colorUnits = analysis.colors.filter(
      (unit) => unit.pins.length === 0 && unit.candidates.length > 0,
    );
    const colorCount = colorUnits.length;
    if (colorCount < minCount || colorCount >= 31) {
      continue;
    }

    const candidateLines = new Map<number, Set<number>>();
    for (const unit of colorUnits) {
      const lines = new Set<number>();
      for (const index of unit.candidates) {
        lines.add(orientation === 'row' ? Math.floor(index / size) : index % size);
      }
      candidateLines.set(unit.ref.index, lines);
    }

    const colorIndices = colorUnits.map((unit) => unit.ref.index);

    for (const mask of masksWithCount(colorCount, minCount, maxCount)) {
      chargeSolver('clusterMasks');
      const selectedCount = popcount(mask);
      const selectedColors = new Set<number>();
      const lineSet = new Set<number>();
      for (let bit = 0; bit < colorCount; bit += 1) {
        if ((mask & (1 << bit)) === 0) {
          continue;
        }
        const colorIndex = colorIndices[bit];
        if (colorIndex === undefined) {
          continue;
        }
        selectedColors.add(colorIndex);
        const lines = candidateLines.get(colorIndex);
        if (lines !== undefined) {
          for (const line of lines) {
            lineSet.add(line);
          }
        }
      }
      if (selectedColors.size !== selectedCount || lineSet.size !== selectedCount) {
        continue;
      }

      const crossings: number[] = [];
      for (const line of lineSet) {
        if (orientation === 'row') {
          for (let column = 0; column < size; column += 1) {
            const index = line * size + column;
            const color = colorAt(puzzle, line, column);
            if (state.cells[index] === 'unknown' && !selectedColors.has(color)) {
              crossings.push(index);
            }
          }
        } else {
          for (let row = 0; row < size; row += 1) {
            const index = row * size + line;
            const color = colorAt(puzzle, row, line);
            if (state.cells[index] === 'unknown' && !selectedColors.has(color)) {
              crossings.push(index);
            }
          }
        }
      }

      if (crossings.length > 0) {
        const units: UnitRef[] = [];
        for (const colorIndex of selectedColors) {
          const unit = analysis.colors[colorIndex];
          if (unit !== undefined) {
            units.push(unit.ref);
          }
        }
        for (const line of lineSet) {
          units.push({ type: orientation, index: line });
        }
        const cluster = clusterTechnique('color', selectedCount);
        return {
          kind: 'step',
          step: makeStep(
            puzzle,
            cluster.technique,
            'Color Cluster',
            cluster.tier,
            [],
            crossings,
            units,
            `${selectedCount} colors are confined to ${selectedCount} ${orientation} lines; cross other colors there.`,
          ),
        };
      }
    }
  }
  return undefined;
}

function findLineCluster(
  puzzle: Puzzle,
  state: BoardState,
  analysis: Analysis,
  minCount: number,
  maxCount: number,
): NextStep | undefined {
  const size = puzzle.size;
  for (const orientation of ['row', 'column'] as const) {
    const lineUnits = (orientation === 'row' ? analysis.rows : analysis.columns).filter(
      (unit) => unit.pins.length === 0 && unit.candidates.length > 0,
    );
    const lineCount = lineUnits.length;
    if (lineCount < minCount || lineCount >= 31) {
      continue;
    }

    for (const mask of masksWithCount(lineCount, minCount, maxCount)) {
      chargeSolver('clusterMasks');
      const selectedCount = popcount(mask);

      const selectedLines: UnitState[] = [];
      const selectedLineIndices = new Set<number>();
      for (let bit = 0; bit < lineCount; bit += 1) {
        if ((mask & (1 << bit)) === 0) {
          continue;
        }
        const unit = lineUnits[bit];
        if (unit !== undefined) {
          selectedLines.push(unit);
          selectedLineIndices.add(unit.ref.index);
        }
      }
      if (selectedLines.length !== selectedCount) {
        continue;
      }

      const selectedColors = new Set<number>();
      for (const line of selectedLines) {
        for (const index of line.candidates) {
          selectedColors.add(puzzle.colors[Math.floor(index / size)]?.[index % size] ?? -1);
        }
      }
      if (selectedColors.size !== selectedCount) {
        continue;
      }

      const crossings: number[] = [];
      for (const colorIndex of selectedColors) {
        const colorUnit = analysis.colors[colorIndex];
        if (colorUnit === undefined) {
          continue;
        }
        for (const index of colorUnit.candidates) {
          const line = orientation === 'row' ? Math.floor(index / size) : index % size;
          if (!selectedLineIndices.has(line) && state.cells[index] === 'unknown') {
            crossings.push(index);
          }
        }
      }

      if (crossings.length > 0) {
        const units: UnitRef[] = selectedLines.map((unit) => unit.ref);
        for (const colorIndex of selectedColors) {
          const unit = analysis.colors[colorIndex];
          if (unit !== undefined) {
            units.push(unit.ref);
          }
        }
        const cluster = clusterTechnique('line', selectedCount);
        return {
          kind: 'step',
          step: makeStep(
            puzzle,
            cluster.technique,
            'Line Cluster',
            cluster.tier,
            [],
            crossings,
            units,
            `${selectedCount} ${orientation} lines contain only ${selectedCount} colors; cross those colors outside the lines.`,
          ),
        };
      }
    }
  }
  return undefined;
}

type ClosureMode = 'd0-cross' | 'd0-full' | 'd0-d5-cross' | 'd0-d5-full';

interface ClosureResult {
  readonly state: BoardState;
  readonly issues: readonly StateIssue[];
}

function nextClosureStep(
  puzzle: Puzzle,
  state: BoardState,
  analysis: Analysis,
  mode: ClosureMode,
): Step | undefined {
  const finders: (() => NextStep | undefined)[] = [
    () => findD02(puzzle, analysis),
    () => findD03(puzzle, state, analysis),
  ];

  if (mode === 'd0-full' || mode === 'd0-d5-full') {
    finders.push(() => findD01(puzzle, analysis));
  }
  if (mode === 'd0-d5-cross' || mode === 'd0-d5-full') {
    finders.push(
      () => findD11(puzzle, state, analysis),
      () => findD12(puzzle, state, analysis),
      () => findD13(puzzle, state, analysis),
      () => findColorCluster(puzzle, state, analysis, 2, Number.POSITIVE_INFINITY),
      () => findLineCluster(puzzle, state, analysis, 2, Number.POSITIVE_INFINITY),
    );
  }

  for (const finder of finders) {
    const result = finder();
    if (result !== undefined && result.kind === 'step') {
      return result.step;
    }
  }
  return undefined;
}

function propagate(puzzle: Puzzle, initial: BoardState, mode: ClosureMode): ClosureResult {
  chargeSolver('propagations');
  let current = initial;
  for (let count = 0; count < 10_000; count += 1) {
    const analysis = buildAnalysis(puzzle, current, 'propagate');
    if (analysis.issues.length > 0) {
      return { state: current, issues: analysis.issues.slice() };
    }
    if (analysisIsSolved(analysis)) {
      return { state: current, issues: [] };
    }
    const step = nextClosureStep(puzzle, current, analysis, mode);
    if (step === undefined) {
      return { state: current, issues: [] };
    }
    current = applyStep(current, step);
  }
  throw new Error('Contradiction closure did not terminate');
}

function findContradiction(
  puzzle: Puzzle,
  state: BoardState,
  technique: TechniqueId,
  name: string,
  tier: SolverTier,
  mode: ClosureMode,
): NextStep | undefined {
  const size = puzzle.size;
  for (let index = 0; index < state.cells.length; index += 1) {
    if (state.cells[index] !== 'unknown') {
      continue;
    }
    const row = Math.floor(index / size);
    const column = index % size;
    const hypothesis = withCell(state, row, column, 'pin');
    chargeSolver('hypotheses');
    const outcome = propagate(puzzle, hypothesis, mode);
    if (outcome.issues.length > 0) {
      return {
        kind: 'step',
        step: makeStep(
          puzzle,
          technique,
          name,
          tier,
          [],
          [index],
          [],
          `Assuming a pin at (${row + 1}, ${column + 1}) leads to a contradiction; cross it out.`,
          {
            hypothesis: { row, column },
            state: outcome.state,
            issues: outcome.issues,
          },
        ),
      };
    }
  }
  return undefined;
}

function findBlindContradiction(puzzle: Puzzle, state: BoardState): NextStep | undefined {
  return findContradiction(puzzle, state, 'D3', 'Blind Contradiction', 3, 'd0-cross');
}

function findForcedContradiction(puzzle: Puzzle, state: BoardState): NextStep | undefined {
  return findContradiction(puzzle, state, 'D6', 'Forced Contradiction', 6, 'd0-full');
}

function findDeepContradiction(puzzle: Puzzle, state: BoardState): NextStep | undefined {
  return findContradiction(puzzle, state, 'D7', 'Deep Contradiction', 7, 'd0-d5-cross');
}

const D8_MAX_NODES = 200_000;

interface D8Budget {
  nodes: number;
  readonly maxNodes: number;
}

type D8SearchResult =
  | {
      readonly kind: 'contradiction';
      readonly state: BoardState;
      readonly issues: readonly StateIssue[];
    }
  | { readonly kind: 'solution' }
  | { readonly kind: 'inconclusive' }
  | { readonly kind: 'unknown' };

function chooseBranchUnit(analysis: Analysis): UnitState | undefined {
  let best: UnitState | undefined;
  for (const unit of analysis.units) {
    if (unit.candidates.length <= 1) {
      continue;
    }
    if (best === undefined || unit.candidates.length < best.candidates.length) {
      best = unit;
    }
  }
  return best;
}

function d8Search(
  puzzle: Puzzle,
  state: BoardState,
  guessesUsed: number,
  maxGuesses: D8Depth,
  budget: D8Budget,
): D8SearchResult {
  if (budget.nodes >= budget.maxNodes) {
    return { kind: 'unknown' };
  }
  budget.nodes += 1;
  chargeSolver('d8Nodes');

  const closure = propagate(puzzle, state, 'd0-d5-full');
  if (closure.issues.length > 0) {
    return { kind: 'contradiction', state: closure.state, issues: closure.issues };
  }
  if (isSolved(puzzle, closure.state)) {
    return { kind: 'solution' };
  }
  if (guessesUsed >= maxGuesses) {
    return { kind: 'inconclusive' };
  }

  const analysis = buildAnalysis(puzzle, closure.state);
  const unit = chooseBranchUnit(analysis);
  if (unit === undefined) {
    return { kind: 'inconclusive' };
  }

  let sawInconclusive = false;
  let firstContradiction: { state: BoardState; issues: readonly StateIssue[] } | undefined;

  const candidates = unit.candidates.slice();
  for (const candidate of candidates) {
    const cell = indexToRef(puzzle, candidate);
    const hypothesis = withCell(closure.state, cell.row, cell.column, 'pin');
    const result = d8Search(puzzle, hypothesis, guessesUsed + 1, maxGuesses, budget);
    if (result.kind === 'solution') {
      return result;
    }
    if (result.kind === 'unknown') {
      return result;
    }
    if (result.kind === 'inconclusive') {
      sawInconclusive = true;
      continue;
    }
    firstContradiction ??= { state: result.state, issues: result.issues };
  }

  if (sawInconclusive) {
    return { kind: 'inconclusive' };
  }
  if (firstContradiction !== undefined) {
    return { kind: 'contradiction', ...firstContradiction };
  }
  return { kind: 'inconclusive' };
}

function d8Technique(depth: D8Depth): TechniqueId {
  if (depth === 1) {
    return 'D8.1';
  }
  if (depth === 2) {
    return 'D8.2';
  }
  return 'D8.3';
}

function findD8(puzzle: Puzzle, state: BoardState, depth: D8Depth): NextStep | undefined {
  const size = puzzle.size;
  const budget: D8Budget = { nodes: 0, maxNodes: D8_MAX_NODES };

  for (let index = 0; index < state.cells.length; index += 1) {
    if (state.cells[index] !== 'unknown') {
      continue;
    }
    const row = Math.floor(index / size);
    const column = index % size;
    const hypothesis = withCell(state, row, column, 'pin');
    const result = d8Search(puzzle, hypothesis, 1, depth, budget);
    if (result.kind === 'unknown') {
      return { kind: 'unknown', reason: 'D8 search budget exhausted' };
    }
    if (result.kind === 'contradiction') {
      return {
        kind: 'step',
        step: makeStep(
          puzzle,
          d8Technique(depth),
          'Bounded Search',
          8,
          [],
          [index],
          [],
          `Assuming a pin at (${row + 1}, ${column + 1}) contradicts within D8.${depth}; cross it out.`,
          {
            hypothesis: { row, column },
            state: result.state,
            issues: result.issues,
          },
        ),
      };
    }
  }
  return undefined;
}

export function findTechniqueStep(
  puzzle: Puzzle,
  state: BoardState,
  technique: TechniqueId,
): Step | undefined {
  const analysis = buildAnalysis(puzzle, state);
  if (analysis.issues.length > 0) {
    return undefined;
  }

  let next: NextStep | undefined;
  switch (technique) {
    case 'D0.1':
      next = findD01(puzzle, analysis);
      break;
    case 'D0.2':
      next = findD02(puzzle, analysis);
      break;
    case 'D0.3':
      next = findD03(puzzle, state, analysis);
      break;
    case 'D1.1':
      next = findD11(puzzle, state, analysis);
      break;
    case 'D1.2':
      next = findD12(puzzle, state, analysis);
      break;
    case 'D1.3':
      next = findD13(puzzle, state, analysis);
      break;
    case 'D2.1':
      next = findColorCluster(puzzle, state, analysis, 2, 2);
      break;
    case 'D2.2':
      next = findLineCluster(puzzle, state, analysis, 2, 2);
      break;
    case 'D3':
      next = findBlindContradiction(puzzle, state);
      break;
    case 'D4.1':
      next = findColorCluster(puzzle, state, analysis, 3, 3);
      break;
    case 'D4.2':
      next = findLineCluster(puzzle, state, analysis, 3, 3);
      break;
    case 'D5.1':
      next = findColorCluster(puzzle, state, analysis, 4, Number.POSITIVE_INFINITY);
      break;
    case 'D5.2':
      next = findLineCluster(puzzle, state, analysis, 4, Number.POSITIVE_INFINITY);
      break;
    case 'D6':
      next = findForcedContradiction(puzzle, state);
      break;
    case 'D7':
      next = findDeepContradiction(puzzle, state);
      break;
    case 'D8.1':
      next = findD8(puzzle, state, 1);
      break;
    case 'D8.2':
      next = findD8(puzzle, state, 2);
      break;
    case 'D8.3':
      next = findD8(puzzle, state, 3);
      break;
  }
  return next?.kind === 'step' ? next.step : undefined;
}

export function findNextStep(
  puzzle: Puzzle,
  state: BoardState,
  options: FindStepOptions = {},
): NextStep {
  const analysis = buildAnalysis(puzzle, state);
  if (analysis.issues.length > 0) {
    return { kind: 'contradiction', issues: analysis.issues.slice() };
  }
  if (analysisIsSolved(analysis)) {
    return { kind: 'solved' };
  }

  const maxTier = options.maxTier ?? 8;
  const finders: (() => NextStep | undefined)[] = [
    () => findD02(puzzle, analysis),
    () => findD03(puzzle, state, analysis),
    () => findD01(puzzle, analysis),
  ];
  if (maxTier >= 1) {
    finders.push(
      () => findD11(puzzle, state, analysis),
      () => findD12(puzzle, state, analysis),
      () => findD13(puzzle, state, analysis),
    );
  }
  if (maxTier >= 2) {
    finders.push(
      () => findColorCluster(puzzle, state, analysis, 2, 2),
      () => findLineCluster(puzzle, state, analysis, 2, 2),
    );
  }
  if (maxTier >= 3) {
    finders.push(() => findBlindContradiction(puzzle, state));
  }
  if (maxTier >= 4) {
    finders.push(
      () => findColorCluster(puzzle, state, analysis, 3, 3),
      () => findLineCluster(puzzle, state, analysis, 3, 3),
    );
  }
  if (maxTier >= 5) {
    finders.push(
      () => findColorCluster(puzzle, state, analysis, 4, Number.POSITIVE_INFINITY),
      () => findLineCluster(puzzle, state, analysis, 4, Number.POSITIVE_INFINITY),
    );
  }
  if (maxTier >= 6) {
    finders.push(() => findForcedContradiction(puzzle, state));
  }
  if (maxTier >= 7) {
    finders.push(() => findDeepContradiction(puzzle, state));
  }
  if (maxTier >= 8) {
    const maxD8Depth = options.maxD8Depth ?? 3;
    finders.push(() => findD8(puzzle, state, 1));
    if (maxD8Depth >= 2) {
      finders.push(() => findD8(puzzle, state, 2));
    }
    if (maxD8Depth >= 3) {
      finders.push(() => findD8(puzzle, state, 3));
    }
  }

  for (const finder of finders) {
    const result = finder();
    if (result === undefined) {
      continue;
    }
    if (
      options.skipPlacements === true &&
      result.kind === 'step' &&
      result.step.placements.length > 0
    ) {
      continue;
    }
    return result;
  }

  return { kind: 'stuck' };
}

export function applyStep(state: BoardState, step: Step): BoardState {
  const cells = state.cells.slice();
  const touched = new Set<string>();
  for (const cell of step.placements) {
    const key = `${cell.row},${cell.column}`;
    if (touched.has(key)) {
      throw new Error(`Step touches cell ${key} twice`);
    }
    touched.add(key);
    const index = cell.row * state.size + cell.column;
    if (cells[index] !== 'unknown') {
      throw new Error(`Cannot place a pin on a non-unknown cell ${key}`);
    }
    cells[index] = 'pin';
  }
  for (const cell of step.crossings) {
    const key = `${cell.row},${cell.column}`;
    if (touched.has(key)) {
      throw new Error(`Step touches cell ${key} twice`);
    }
    touched.add(key);
    const index = cell.row * state.size + cell.column;
    if (cells[index] !== 'unknown') {
      throw new Error(`Cannot cross a non-unknown cell ${key}`);
    }
    cells[index] = 'crossed';
  }
  return { size: state.size, cells };
}

export function solve(puzzle: Puzzle, state: BoardState, options: SolveOptions = {}): SolveResult {
  return withSolverWork(options.work, () => {
    const maxSteps = options.maxSteps ?? 10_000;
    if (!Number.isInteger(maxSteps) || maxSteps < 1) {
      throw new RangeError('maxSteps must be a positive integer');
    }

    let current = state;
    let tier: SolverTier = 0;
    const steps: Step[] = [];
    const findOptions: FindStepOptions = {
      ...(options.maxTier === undefined ? {} : { maxTier: options.maxTier }),
      ...(options.maxD8Depth === undefined ? {} : { maxD8Depth: options.maxD8Depth }),
    };

    for (let stepCount = 0; stepCount < maxSteps; stepCount += 1) {
      const next = findNextStep(puzzle, current, findOptions);
      if (next.kind === 'solved') {
        return { status: 'solved', tier, steps, state: current, issues: [] };
      }
      if (next.kind === 'contradiction') {
        return {
          status: 'contradiction',
          tier,
          steps,
          state: current,
          issues: next.issues,
        };
      }
      if (next.kind === 'stuck') {
        return { status: 'stuck', tier, steps, state: current, issues: [] };
      }
      if (next.kind === 'unknown') {
        return { status: 'unknown', tier, steps, state: current, issues: [] };
      }
      steps.push(next.step);
      if (next.step.tier > tier) {
        tier = next.step.tier;
      }
      current = applyStep(current, next.step);
    }

    return { status: 'unknown', tier, steps, state: current, issues: [] };
  });
}
