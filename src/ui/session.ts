import { createEmptyState, getCell, withCell } from '../core/model';
import type { BoardState, CellStatus, Level } from '../core/model';
import { applyStep } from '../core/solver';
import type { Step } from '../core/solver';
import { findConflicts, isSolved } from '../core/validation';
import type { Conflict } from '../core/validation';

export type ActionMode = 'place' | 'cross';

export function targetStatus(current: CellStatus, mode: ActionMode): CellStatus {
  if (mode === 'place') {
    return current === 'pin' ? 'unknown' : 'pin';
  }
  return current === 'crossed' ? 'unknown' : 'crossed';
}

export class GameSession {
  readonly level: Level;
  private current: BoardState;
  private undoStack: BoardState[] = [];
  private redoStack: BoardState[] = [];
  private actionMode: ActionMode = 'place';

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

    this.undoStack.push(this.current);
    this.redoStack = [];
    this.current = withCell(this.current, row, column, next);
    return true;
  }

  applyHint(step: Step): boolean {
    if (step.placements.length + step.crossings.length === 0) {
      return false;
    }
    const next = applyStep(this.current, step);
    this.undoStack.push(this.current);
    this.redoStack = [];
    this.current = next;
    return true;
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
  }
}
