import type { Puzzle } from './model';

export type UniquenessStatus = 'unique' | 'none' | 'multiple' | 'unknown';

export interface UniquenessResult {
  readonly status: UniquenessStatus;
  readonly solutions: readonly (readonly number[])[];
  readonly nodes: number;
}

export interface ExhaustiveOptions {
  /** Maximum number of solutions to collect. Must be at least 2 for uniqueness decisions. */
  readonly maxSolutions?: number;
  /** Deterministic search budget. Exceeding it returns `unknown`, never `multiple`. */
  readonly maxNodes?: number;
}

const DEFAULT_MAX_SOLUTIONS = 2;
const DEFAULT_MAX_NODES = 10_000_000;

/**
 * Enumerates solutions by assigning one column per row. This is the same
 * decision problem as the human D8.∞ mode, specialized for exact counting.
 */
export function solveExhaustive(puzzle: Puzzle, options: ExhaustiveOptions = {}): UniquenessResult {
  const size = puzzle.size;
  if (!Number.isInteger(size) || size < 1) {
    throw new RangeError(`Invalid board size: ${size}`);
  }

  const maxSolutions = options.maxSolutions ?? DEFAULT_MAX_SOLUTIONS;
  if (!Number.isInteger(maxSolutions) || maxSolutions < 2) {
    throw new RangeError('maxSolutions must be an integer of at least 2');
  }

  const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
  if (!Number.isInteger(maxNodes) || maxNodes < 0) {
    throw new RangeError('maxNodes must be a non-negative integer');
  }

  const solutions: number[][] = [];
  const columns: number[] = Array<number>(size).fill(0);
  const usedColumns: boolean[] = Array<boolean>(size).fill(false);
  const usedColors: boolean[] = Array<boolean>(size).fill(false);
  let nodes = 0;
  let aborted = false;

  const search = (row: number, lastColumn: number): void => {
    nodes += 1;
    if (nodes > maxNodes) {
      aborted = true;
      return;
    }
    if (row === size) {
      solutions.push(columns.slice());
      return;
    }

    const colorRow = puzzle.colors[row];
    if (colorRow === undefined) {
      throw new RangeError(`Missing color row ${row}`);
    }

    for (let column = 0; column < size; column += 1) {
      if (usedColumns[column] === true) {
        continue;
      }
      if (row > 0 && Math.abs(column - lastColumn) <= 1) {
        continue;
      }
      const color = colorRow[column];
      if (color === undefined || !Number.isInteger(color) || color < 0 || color >= size) {
        throw new RangeError(`Invalid color at (${row}, ${column})`);
      }
      if (usedColors[color] === true) {
        continue;
      }

      usedColumns[column] = true;
      usedColors[color] = true;
      columns[row] = column;
      search(row + 1, column);
      usedColumns[column] = false;
      usedColors[color] = false;

      if (aborted || solutions.length >= maxSolutions) {
        return;
      }
    }
  };

  search(0, -2);

  let status: UniquenessStatus;
  if (solutions.length >= 2) {
    status = 'multiple';
  } else if (aborted) {
    status = 'unknown';
  } else if (solutions.length === 1) {
    status = 'unique';
  } else {
    status = 'none';
  }

  return { status, solutions, nodes };
}
