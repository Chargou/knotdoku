import { solveExhaustiveFast } from './exhaustive';
import type { UniquenessResult } from './exhaustive';
import { cellIndex, cellRefFromIndex, colorAt, pinsFromState } from './model';
import type { BoardState, CellRef, Level, Puzzle } from './model';

export interface ValidationIssue {
  readonly code: string;
  readonly message: string;
  readonly cells?: readonly CellRef[];
}

export interface ValidationOptions {
  readonly official?: boolean;
  readonly requireUnique?: boolean;
  readonly maxNodes?: number;
  readonly checkConnectivity?: boolean;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly issues: readonly ValidationIssue[];
  readonly uniqueness: UniquenessResult | undefined;
}

export type ConflictType = 'row' | 'column' | 'color' | 'touch';

export interface Conflict {
  readonly type: ConflictType;
  readonly cells: readonly CellRef[];
}

function issue(code: string, message: string, cells?: readonly CellRef[]): ValidationIssue {
  return cells === undefined ? { code, message } : { code, message, cells };
}

export function puzzleShapeIssues(puzzle: Puzzle): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const size = puzzle.size;
  if (!Number.isInteger(size) || size < 1) {
    return [issue('size-invalid', `board size must be a positive integer; got ${size}`)];
  }
  if (puzzle.colors.length !== size) {
    issues.push(
      issue('colors-row-count', `expected ${size} color rows; found ${puzzle.colors.length}`),
    );
  }

  const present = new Set<number>();
  for (let row = 0; row < puzzle.colors.length; row += 1) {
    const colorRow = puzzle.colors[row];
    if (colorRow === undefined) {
      continue;
    }
    if (colorRow.length !== size) {
      issues.push(
        issue(
          'colors-column-count',
          `color row ${row} has ${colorRow.length} cells; expected ${size}`,
        ),
      );
    }
    for (let column = 0; column < colorRow.length; column += 1) {
      const color = colorRow[column];
      if (color === undefined || !Number.isInteger(color) || color < 0 || color >= size) {
        issues.push(
          issue('color-invalid', `invalid color at (${row}, ${column})`, [{ row, column }]),
        );
        continue;
      }
      present.add(color);
    }
  }

  for (let color = 0; color < size; color += 1) {
    if (!present.has(color)) {
      issues.push(issue('color-missing', `color ${color} does not occur on the board`));
    }
  }

  return issues;
}

export function validateSolution(puzzle: Puzzle, solution: readonly number[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const size = puzzle.size;

  if (solution.length !== size) {
    issues.push(issue('solution-length', `solution has ${solution.length} rows; expected ${size}`));
  }

  const seenColumns = new Set<number>();
  const seenColors = new Set<number>();
  const rowsToCheck = Math.min(solution.length, size);

  for (let row = 0; row < rowsToCheck; row += 1) {
    const column = solution[row];
    if (column === undefined || !Number.isInteger(column) || column < 0 || column >= size) {
      issues.push(
        issue('solution-column', `invalid column ${String(column)} in row ${row}`, [
          { row, column: Number.isInteger(column) ? Number(column) : 0 },
        ]),
      );
      continue;
    }
    if (seenColumns.has(column)) {
      issues.push(
        issue('solution-duplicate-column', `column ${column} is used more than once`, [
          { row, column },
        ]),
      );
    }
    seenColumns.add(column);

    const color = colorAt(puzzle, row, column);
    if (seenColors.has(color)) {
      issues.push(
        issue('solution-duplicate-color', `color ${color} is used more than once`, [
          { row, column },
        ]),
      );
    }
    seenColors.add(color);

    if (row > 0) {
      const previous = solution[row - 1];
      if (previous !== undefined && Math.abs(column - previous) <= 1) {
        issues.push(
          issue('solution-touching', `pins at rows ${row - 1} and ${row} touch`, [
            { row: row - 1, column: previous },
            { row, column },
          ]),
        );
      }
    }
  }

  if (solution.length === size) {
    for (let color = 0; color < size; color += 1) {
      if (!seenColors.has(color)) {
        issues.push(issue('solution-missing-color', `color ${color} has no pin`));
      }
    }
  }

  return issues;
}

export function findDisconnectedColors(puzzle: Puzzle): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const size = puzzle.size;
  const total = size * size;

  for (let color = 0; color < size; color += 1) {
    let firstCell = -1;
    let colorCellCount = 0;
    for (let index = 0; index < total; index += 1) {
      const ref = cellRefFromIndex(size, index);
      if (colorAt(puzzle, ref.row, ref.column) === color) {
        colorCellCount += 1;
        if (firstCell === -1) {
          firstCell = index;
        }
      }
    }
    if (colorCellCount === 0 || firstCell === -1) {
      continue;
    }

    const visited = new Set<number>();
    const queue: number[] = [firstCell];
    visited.add(firstCell);

    while (queue.length > 0) {
      const index = queue.shift();
      if (index === undefined) {
        continue;
      }
      const ref = cellRefFromIndex(size, index);
      const neighbours: readonly CellRef[] = [
        { row: ref.row - 1, column: ref.column },
        { row: ref.row + 1, column: ref.column },
        { row: ref.row, column: ref.column - 1 },
        { row: ref.row, column: ref.column + 1 },
      ];
      for (const neighbour of neighbours) {
        if (
          neighbour.row < 0 ||
          neighbour.row >= size ||
          neighbour.column < 0 ||
          neighbour.column >= size
        ) {
          continue;
        }
        const neighbourIndex = cellIndex(size, neighbour.row, neighbour.column);
        if (visited.has(neighbourIndex)) {
          continue;
        }
        if (colorAt(puzzle, neighbour.row, neighbour.column) === color) {
          visited.add(neighbourIndex);
          queue.push(neighbourIndex);
        }
      }
    }

    if (visited.size !== colorCellCount) {
      const cells: CellRef[] = [];
      for (let index = 0; index < total; index += 1) {
        const ref = cellRefFromIndex(size, index);
        if (colorAt(puzzle, ref.row, ref.column) === color) {
          cells.push(ref);
        }
      }
      issues.push(issue('regions-disconnected', `color ${color} is not 4-connected`, cells));
    }
  }

  return issues;
}

export function validateLevel(level: Level, options: ValidationOptions = {}): ValidationResult {
  const official = options.official ?? true;
  const requireUnique = options.requireUnique ?? true;
  const checkConnectivity = options.checkConnectivity ?? true;
  const issues: ValidationIssue[] = puzzleShapeIssues(level.puzzle);

  if (issues.length > 0) {
    return { ok: false, issues, uniqueness: undefined };
  }

  if (official && level.puzzle.size < 5) {
    issues.push(
      issue('official-size', `official levels require size at least 5; got ${level.puzzle.size}`),
    );
  }

  if (checkConnectivity && level.puzzle.connectivity === 'connected4') {
    issues.push(...findDisconnectedColors(level.puzzle));
  }

  if (level.solution !== undefined) {
    issues.push(...validateSolution(level.puzzle, level.solution));
  }

  let uniqueness: UniquenessResult | undefined;
  if (requireUnique) {
    const exhaustiveOptions = options.maxNodes === undefined ? {} : { maxNodes: options.maxNodes };
    uniqueness = solveExhaustiveFast(level.puzzle, exhaustiveOptions);
    if (uniqueness.status === 'none') {
      issues.push(issue('no-solution', 'level has no solution'));
    } else if (uniqueness.status === 'multiple') {
      issues.push(issue('multiple-solutions', 'level has more than one solution'));
    } else if (uniqueness.status === 'unknown') {
      issues.push(
        issue('uniqueness-unknown', 'uniqueness could not be verified within the search budget'),
      );
    } else if (level.solution !== undefined) {
      const uniqueSolution = uniqueness.solutions[0];
      if (
        uniqueSolution !== undefined &&
        (uniqueSolution.length !== level.solution.length ||
          uniqueSolution.some((column, row) => column !== level.solution?.[row]))
      ) {
        issues.push(issue('pins-not-unique-solution', 'provided pins are not the unique solution'));
      }
    }
  }

  return { ok: issues.length === 0, issues, uniqueness };
}

function pushUnitPins(groups: Map<number, CellRef[]>, key: number, cell: CellRef): void {
  const group = groups.get(key);
  if (group === undefined) {
    groups.set(key, [cell]);
  } else {
    group.push(cell);
  }
}

export function findConflicts(puzzle: Puzzle, state: BoardState): Conflict[] {
  if (puzzle.size !== state.size) {
    throw new RangeError(`State size ${state.size} does not match puzzle size ${puzzle.size}`);
  }

  const conflicts: Conflict[] = [];
  const pins = pinsFromState(state);
  const rows = new Map<number, CellRef[]>();
  const columns = new Map<number, CellRef[]>();
  const colors = new Map<number, CellRef[]>();

  for (const pin of pins) {
    pushUnitPins(rows, pin.row, pin);
    pushUnitPins(columns, pin.column, pin);
    pushUnitPins(colors, colorAt(puzzle, pin.row, pin.column), pin);
  }

  for (const cells of rows.values()) {
    if (cells.length > 1) {
      conflicts.push({ type: 'row', cells });
    }
  }
  for (const cells of columns.values()) {
    if (cells.length > 1) {
      conflicts.push({ type: 'column', cells });
    }
  }
  for (const cells of colors.values()) {
    if (cells.length > 1) {
      conflicts.push({ type: 'color', cells });
    }
  }

  for (let left = 0; left < pins.length; left += 1) {
    const first = pins[left];
    if (first === undefined) {
      continue;
    }
    for (let right = left + 1; right < pins.length; right += 1) {
      const second = pins[right];
      if (second === undefined) {
        continue;
      }
      if (Math.abs(first.row - second.row) <= 1 && Math.abs(first.column - second.column) <= 1) {
        conflicts.push({ type: 'touch', cells: [first, second] });
      }
    }
  }

  return conflicts;
}

export function isSolved(puzzle: Puzzle, state: BoardState): boolean {
  if (puzzle.size !== state.size) {
    return false;
  }

  const pins = pinsFromState(state);
  if (pins.length !== puzzle.size) {
    return false;
  }

  const rowCounts = new Map<number, number>();
  const columnCounts = new Map<number, number>();
  const colorCounts = new Map<number, number>();

  for (const pin of pins) {
    rowCounts.set(pin.row, (rowCounts.get(pin.row) ?? 0) + 1);
    columnCounts.set(pin.column, (columnCounts.get(pin.column) ?? 0) + 1);
    const color = colorAt(puzzle, pin.row, pin.column);
    colorCounts.set(color, (colorCounts.get(color) ?? 0) + 1);
  }

  for (let index = 0; index < puzzle.size; index += 1) {
    if (rowCounts.get(index) !== 1) {
      return false;
    }
    if (columnCounts.get(index) !== 1) {
      return false;
    }
    if (colorCounts.get(index) !== 1) {
      return false;
    }
  }

  return findConflicts(puzzle, state).length === 0;
}
