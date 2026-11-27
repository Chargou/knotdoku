export type CellStatus = 'unknown' | 'pin' | 'crossed';

export type RegionConnectivity = 'connected4' | 'any';

export interface Puzzle {
  readonly size: number;
  readonly colors: readonly (readonly number[])[];
  readonly connectivity: RegionConnectivity;
  readonly id?: string;
}

export interface Level {
  readonly puzzle: Puzzle;
  readonly solution: readonly number[] | undefined;
}

export interface CellRef {
  readonly row: number;
  readonly column: number;
}

export interface BoardState {
  readonly size: number;
  readonly cells: readonly CellStatus[];
}

export function cellIndex(size: number, row: number, column: number): number {
  if (!Number.isInteger(size) || size <= 0) {
    throw new RangeError(`Invalid board size: ${size}`);
  }
  if (!Number.isInteger(row) || row < 0 || row >= size) {
    throw new RangeError(`Row out of range: ${row}`);
  }
  if (!Number.isInteger(column) || column < 0 || column >= size) {
    throw new RangeError(`Column out of range: ${column}`);
  }
  return row * size + column;
}

export function cellRefFromIndex(size: number, index: number): CellRef {
  if (!Number.isInteger(index) || index < 0 || index >= size * size) {
    throw new RangeError(`Cell index out of range: ${index}`);
  }
  return { row: Math.floor(index / size), column: index % size };
}

export function colorAt(puzzle: Puzzle, row: number, column: number): number {
  const colorRow = puzzle.colors[row];
  const color = colorRow?.[column];
  if (color === undefined) {
    throw new RangeError(`No color at (${row}, ${column})`);
  }
  return color;
}

export function createEmptyState(size: number): BoardState {
  if (!Number.isInteger(size) || size <= 0) {
    throw new RangeError(`Invalid board size: ${size}`);
  }
  return {
    size,
    cells: Array<CellStatus>(size * size).fill('unknown'),
  };
}

export function stateFromSolution(size: number, solution: readonly number[]): BoardState {
  if (solution.length !== size) {
    throw new RangeError(`Solution length ${solution.length} does not match board size ${size}`);
  }
  const cells = Array<CellStatus>(size * size).fill('unknown');
  for (let row = 0; row < size; row += 1) {
    const column = solution[row];
    if (column === undefined) {
      throw new RangeError(`Missing solution column for row ${row}`);
    }
    cells[cellIndex(size, row, column)] = 'pin';
  }
  return { size, cells };
}

export function getCell(state: BoardState, row: number, column: number): CellStatus {
  const status = state.cells[cellIndex(state.size, row, column)];
  if (status === undefined) {
    throw new RangeError(`No cell status at (${row}, ${column})`);
  }
  return status;
}

export function withCell(
  state: BoardState,
  row: number,
  column: number,
  status: CellStatus,
): BoardState {
  const index = cellIndex(state.size, row, column);
  if (state.cells[index] === status) {
    return state;
  }
  const cells = state.cells.slice();
  cells[index] = status;
  return { size: state.size, cells };
}

export function countCells(state: BoardState, status: CellStatus): number {
  return state.cells.reduce((count, cellStatus) => count + (cellStatus === status ? 1 : 0), 0);
}

export function pinsFromState(state: BoardState): CellRef[] {
  const pins: CellRef[] = [];
  for (let index = 0; index < state.cells.length; index += 1) {
    if (state.cells[index] === 'pin') {
      pins.push(cellRefFromIndex(state.size, index));
    }
  }
  return pins;
}

export function isCellStatus(value: string): value is CellStatus {
  return value === 'unknown' || value === 'pin' || value === 'crossed';
}
