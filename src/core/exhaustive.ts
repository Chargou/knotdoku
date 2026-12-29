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
const MAX_DP_SIZE = 24;

function popcount(value: number): number {
  let bits = value - ((value >> 1) & 0x55555555);
  bits = (bits & 0x33333333) + ((bits >> 2) & 0x33333333);
  bits = (bits + (bits >> 4)) & 0x0f0f0f0f;
  return (bits * 0x01010101) >> 24;
}

/**
 * Memoized search that answers uniqueness (or collects a small number of
 * solutions). Identical states (same used columns, used colors and previous
 * column) share a memoized completion count, so near-unique boards do not
 * re-explore the same suffix.
 */
export function solveExhaustiveFast(
  puzzle: Puzzle,
  options: { readonly maxSolutions?: number; readonly maxNodes?: number } = {},
): UniquenessResult {
  const size = puzzle.size;
  if (!Number.isInteger(size) || size < 1) {
    throw new RangeError(`Invalid board size: ${size}`);
  }
  const requested = options.maxSolutions ?? 2;
  if (!Number.isInteger(requested) || requested < 2) {
    throw new RangeError('maxSolutions must be an integer of at least 2');
  }
  if (size > MAX_DP_SIZE || requested > 16) {
    return solveExhaustive(puzzle, options);
  }

  const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
  if (!Number.isInteger(maxNodes) || maxNodes < 0) {
    throw new RangeError('maxNodes must be a non-negative integer');
  }

  const cap = Math.min(requested, 16);
  const colorBase = 1 << size;
  const stateStride = size + 1;
  const allColumns = colorBase - 1;
  const colorBits = new Int32Array(size * size);
  for (let row = 0; row < size; row += 1) {
    const colorRow = puzzle.colors[row];
    if (colorRow === undefined) {
      throw new RangeError(`Missing color row ${row}`);
    }
    for (let column = 0; column < size; column += 1) {
      const color = colorRow[column];
      if (color === undefined || !Number.isInteger(color) || color < 0 || color >= size) {
        throw new RangeError(`Invalid color at (${row}, ${column})`);
      }
      colorBits[row * size + column] = 1 << color;
    }
  }
  // Indexed by lastColumn + 2: -2 (none) and -1 use all columns; afterwards
  // exclude the previous column and its neighbours.
  const allowedColumns = new Int32Array(size + 2);
  allowedColumns[0] = allColumns;
  allowedColumns[1] = allColumns;
  for (let column = 0; column < size; column += 1) {
    let mask = allColumns;
    if (column > 0) mask &= ~(1 << (column - 1));
    mask &= ~(1 << column);
    if (column + 1 < size) mask &= ~(1 << (column + 1));
    allowedColumns[column + 2] = mask;
  }
  const memo = new Map<number, number>();
  let nodes = 0;
  let aborted = false;

  const stateKey = (usedColumns: number, usedColors: number, lastColumn: number): number =>
    (usedColumns * colorBase + usedColors) * stateStride + (lastColumn + 1);

  const count = (usedColumns: number, usedColors: number, lastColumn: number): number => {
    nodes += 1;
    if (nodes > maxNodes) {
      aborted = true;
      return 0;
    }
    const row = popcount(usedColumns);
    if (row === size) {
      return 1;
    }
    const key = stateKey(usedColumns, usedColors, lastColumn);
    const cached = memo.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const allowed = (allowedColumns[lastColumn + 2] ?? allColumns) & ~usedColumns;
    const rowOffset = row * size;
    let remaining = allowed;
    let total = 0;
    while (remaining !== 0) {
      const columnBit = remaining & -remaining;
      remaining ^= columnBit;
      const column = 31 - Math.clz32(columnBit);
      const colorBit = colorBits[rowOffset + column]!;
      if ((usedColors & colorBit) !== 0) {
        continue;
      }
      total += count(usedColumns | columnBit, usedColors | colorBit, column);
      if (total >= cap) {
        total = cap;
        break;
      }
    }
    if (!aborted) {
      memo.set(key, total);
    }
    return total;
  };

  const total = count(0, 0, -2);
  if (aborted) {
    return { status: 'unknown', solutions: [], nodes };
  }
  if (total === 0) {
    return { status: 'none', solutions: [], nodes };
  }

  const solutions: number[][] = [];
  const prefix: number[] = [];
  const enumerate = (usedColumns: number, usedColors: number, lastColumn: number): void => {
    if (solutions.length >= cap) {
      return;
    }
    const row = popcount(usedColumns);
    if (row === size) {
      solutions.push(prefix.slice());
      return;
    }
    const allowed = (allowedColumns[lastColumn + 2] ?? allColumns) & ~usedColumns;
    const rowOffset = row * size;
    let remaining = allowed;
    while (remaining !== 0) {
      const columnBit = remaining & -remaining;
      remaining ^= columnBit;
      const column = 31 - Math.clz32(columnBit);
      const colorBit = colorBits[rowOffset + column]!;
      if ((usedColors & colorBit) !== 0) continue;
      const nextColumns = usedColumns | columnBit;
      const nextColors = usedColors | colorBit;
      const childCount =
        row + 1 === size ? 1 : (memo.get(stateKey(nextColumns, nextColors, column)) ?? 0);
      if (childCount === 0) continue;
      prefix.push(column);
      enumerate(nextColumns, nextColors, column);
      prefix.pop();
      if (solutions.length >= cap) {
        return;
      }
    }
  };
  enumerate(0, 0, -2);

  return { status: solutions.length >= 2 ? 'multiple' : 'unique', solutions, nodes };
}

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
