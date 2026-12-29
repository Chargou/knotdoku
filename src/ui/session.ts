import { createEmptyState, getCell, stateFromSolution, withCell } from '../core/model';
import type { BoardState, CellStatus, Level } from '../core/model';
import { applyStep, findNextStep, solve } from '../core/solver';
import type { SolveStatus, SolverTier, Step } from '../core/solver';
import { findConflicts, isSolved } from '../core/validation';
import type { Conflict } from '../core/validation';

export type ActionMode = 'place' | 'cross';

export interface MoveResult {
  readonly changed: boolean;
  readonly autoSteps: readonly Step[];
  readonly autoStatus: SolveStatus | null;
}

export function targetStatus(current: CellStatus, mode: ActionMode): CellStatus {
  if (mode === 'place') {
    return current === 'pin' ? 'unknown' : 'pin';
  }
  return current === 'crossed' ? 'unknown' : 'crossed';
}

interface AutoSolveResult {
  readonly state: BoardState;
  readonly steps: readonly Step[];
  readonly status: SolveStatus;
}

function solveCrossingsOnly(
  puzzle: Level['puzzle'],
  state: BoardState,
  maxTier: SolverTier,
): AutoSolveResult {
  let current = state;
  const steps: Step[] = [];
  let status: SolveStatus = 'stuck';

  for (let index = 0; index < 1000; index += 1) {
    // Forced placements are skipped rather than treated as the end of the line;
    // crossing deductions that follow from the board as it stands still apply.
    // Nothing is crossed on the strength of a pin that is not on the board.
    const next = findNextStep(puzzle, current, { maxTier, skipPlacements: true });
    if (next.kind === 'solved') {
      status = 'solved';
      break;
    }
    if (next.kind === 'contradiction') {
      status = 'contradiction';
      break;
    }
    if (next.kind === 'unknown') {
      status = 'unknown';
      break;
    }
    if (next.kind === 'stuck') {
      status = 'stuck';
      break;
    }
    if (next.step.crossings.length === 0) {
      status = 'stuck';
      break;
    }
    const crossed = applyStep(current, next.step);
    if (crossed === current) {
      status = 'stuck';
      break;
    }
    current = crossed;
    steps.push(next.step);
  }

  return { state: current, steps, status };
}

export class GameSession {
  readonly level: Level;
  private current: BoardState;
  private undoStack: BoardState[] = [];
  private redoStack: BoardState[] = [];
  private strokeStart: BoardState | null = null;
  private strokeErase: boolean | null = null;
  private actionMode: ActionMode = 'place';
  private autoCrossingsOnly = false;

  constructor(level: Level) {
    this.level = level;
    this.current = createEmptyState(level.puzzle.size);
  }

  get state(): BoardState {
    return this.current;
  }

  get mode(): ActionMode {
    return this.actionMode;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get conflicts(): readonly Conflict[] {
    return findConflicts(this.level.puzzle, this.current);
  }

  get solved(): boolean {
    return isSolved(this.level.puzzle, this.current);
  }

  setMode(mode: ActionMode): void {
    this.actionMode = mode;
  }

  setCrossingsOnlyAuto(value: boolean): void {
    this.autoCrossingsOnly = value;
  }

  private autoSolve(state: BoardState, maxTier: SolverTier): AutoSolveResult {
    if (!this.autoCrossingsOnly) {
      const result = solve(this.level.puzzle, state, { maxTier });
      return { state: result.state, steps: result.steps, status: result.status };
    }
    return solveCrossingsOnly(this.level.puzzle, state, maxTier);
  }

  apply(row: number, column: number, alternate = false): boolean {
    const mode: ActionMode = alternate
      ? this.actionMode === 'place'
        ? 'cross'
        : 'place'
      : this.actionMode;
    const current = getCell(this.current, row, column);
    const next = targetStatus(current, mode);
    if (next === current) {
      return false;
    }

    this.recordUndo(this.current);
    this.current = withCell(this.current, row, column, next);
    return true;
  }

  applyWithAuto(
    row: number,
    column: number,
    alternate: boolean,
    maxTier: SolverTier | null,
  ): MoveResult {
    if (maxTier === null) {
      const changed = this.apply(row, column, alternate);
      return { changed, autoSteps: [], autoStatus: null };
    }

    const mode: ActionMode = alternate
      ? this.actionMode === 'place'
        ? 'cross'
        : 'place'
      : this.actionMode;
    const current = getCell(this.current, row, column);
    const next = targetStatus(current, mode);
    if (next === current) {
      return { changed: false, autoSteps: [], autoStatus: null };
    }

    const before = this.current;
    const userState = withCell(this.current, row, column, next);
    const result = this.autoSolve(userState, maxTier);

    this.recordUndo(before);
    this.current = result.state;
    return { changed: true, autoSteps: result.steps, autoStatus: result.status };
  }

  paintWithAuto(row: number, column: number, maxTier: SolverTier | null): MoveResult {
    const desired: CellStatus = this.actionMode === 'place' ? 'pin' : 'crossed';
    const current = getCell(this.current, row, column);
    if (current === desired) {
      return { changed: false, autoSteps: [], autoStatus: null };
    }

    const before = this.current;
    const userState = withCell(this.current, row, column, desired);
    if (maxTier === null) {
      this.recordUndo(before);
      this.current = userState;
      return { changed: true, autoSteps: [], autoStatus: null };
    }

    const result = this.autoSolve(userState, maxTier);
    this.recordUndo(before);
    this.current = result.state;
    return { changed: true, autoSteps: result.steps, autoStatus: result.status };
  }

  // A stroke's intent is decided by its first cell: starting on the current
  // mark erases that mark type along the stroke, while starting on an empty or
  // opposite mark paints only empty cells. Opposite marks are never erased.
  paintStroke(row: number, column: number): MoveResult {
    const desired: CellStatus = this.actionMode === 'place' ? 'pin' : 'crossed';
    const currentStatus = getCell(this.current, row, column);
    if (this.strokeErase === null) {
      this.strokeErase = currentStatus === desired;
    }
    if (this.strokeErase) {
      if (currentStatus !== desired) {
        return { changed: false, autoSteps: [], autoStatus: null };
      }
      const before = this.current;
      this.recordUndo(before);
      this.current = withCell(this.current, row, column, 'unknown');
      return { changed: true, autoSteps: [], autoStatus: null };
    }
    if (currentStatus !== 'unknown') {
      return { changed: false, autoSteps: [], autoStatus: null };
    }
    const before = this.current;
    this.recordUndo(before);
    this.current = withCell(this.current, row, column, desired);
    return { changed: true, autoSteps: [], autoStatus: null };
  }

  autoApply(maxTier: SolverTier): MoveResult {
    const before = this.current;
    const result = this.autoSolve(before, maxTier);
    if (result.steps.length === 0) {
      return { changed: false, autoSteps: [], autoStatus: result.status };
    }

    this.recordUndo(before);
    this.current = result.state;
    return { changed: true, autoSteps: result.steps, autoStatus: result.status };
  }

  applyHint(step: Step): boolean {
    return this.applyHintWithAuto(step, null).changed;
  }

  applyHintWithAuto(step: Step, maxTier: SolverTier | null): MoveResult {
    if (step.placements.length + step.crossings.length === 0) {
      return { changed: false, autoSteps: [], autoStatus: null };
    }

    const before = this.current;
    let next = applyStep(this.current, step);
    let autoSteps: readonly Step[] = [];
    let autoStatus: SolveStatus | null = null;

    if (maxTier !== null) {
      const result = this.autoSolve(next, maxTier);
      next = result.state;
      autoSteps = result.steps;
      autoStatus = result.status;
    }

    this.recordUndo(before);
    this.current = next;
    return { changed: true, autoSteps, autoStatus };
  }

  beginStroke(): void {
    if (this.strokeStart === null) {
      this.strokeStart = this.current;
      this.strokeErase = null;
    }
  }

  endStroke(): boolean {
    const start = this.strokeStart;
    this.strokeStart = null;
    this.strokeErase = null;
    if (start === null || start === this.current) {
      return false;
    }
    this.undoStack.push(start);
    this.redoStack = [];
    return true;
  }

  private recordUndo(before: BoardState): void {
    if (this.strokeStart === null) {
      this.undoStack.push(before);
    }
    this.redoStack = [];
  }

  undo(): boolean {
    const previous = this.undoStack.pop();
    if (previous === undefined) {
      return false;
    }
    this.redoStack.push(this.current);
    this.current = previous;
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (next === undefined) {
      return false;
    }
    this.undoStack.push(this.current);
    this.current = next;
    return true;
  }

  restart(): void {
    this.current = createEmptyState(this.level.puzzle.size);
    this.undoStack = [];
    this.redoStack = [];
    this.strokeStart = null;
    this.strokeErase = null;
  }

  showSolution(solution?: readonly number[]): boolean {
    const chosen = solution ?? this.level.solution;
    if (chosen === undefined) {
      return false;
    }
    this.undoStack.push(this.current);
    this.redoStack = [];
    this.current = stateFromSolution(this.level.puzzle.size, chosen);
    return true;
  }

  restore(state: BoardState): void {
    if (state.size !== this.level.puzzle.size) {
      throw new RangeError('Restored state size does not match the level');
    }
    this.current = state;
    this.undoStack = [];
    this.redoStack = [];
    this.strokeStart = null;
    this.strokeErase = null;
  }
}
