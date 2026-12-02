import { colorAt } from '../core/model';
import type { BoardState, CellRef, CellStatus, Level, Puzzle } from '../core/model';
import type { ContradictionInfo, Step } from '../core/solver';
import type { Conflict } from '../core/validation';

const REGION_PALETTE = [
  '#2f5a7d',
  '#8a5d2f',
  '#456f46',
  '#6f4c77',
  '#8a4b46',
  '#6d6d37',
  '#376f6f',
  '#8a4b63',
  '#4b5c8a',
  '#626262',
  '#765832',
  '#3a624b',
];

const STRONG_BORDER = 'rgba(255, 255, 255, 0.58)';
const WEAK_BORDER = 'rgba(0, 0, 0, 0.20)';

export interface BoardOptions {
  readonly level: Level;
  readonly state: BoardState;
  readonly cursor: CellRef;
  readonly conflicts: readonly Conflict[];
  readonly hintStep: Step | null;
  readonly wrongPinCells?: ReadonlySet<string>;
  readonly colorblind?: boolean;
  readonly onApply: (row: number, column: number, alternate: boolean) => void;
  readonly onMove: (rowDelta: number, columnDelta: number) => void;
  readonly onFocus: (row: number, column: number) => void;
  readonly onGesture?: () => void;
}

export interface RenderedBoard {
  readonly element: HTMLElement;
  readonly focus: () => void;
}

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== undefined) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function regionColor(index: number): string {
  const color = REGION_PALETTE[index];
  if (color !== undefined) {
    return color;
  }
  const hue = Math.round((index * 137.508) % 360);
  return `hsl(${hue} 32% 38%)`;
}

function cellKey(row: number, column: number): string {
  return `${row},${column}`;
}

function statusLabel(status: CellStatus): string {
  if (status === 'pin') return 'pin';
  if (status === 'crossed') return 'crossed out';
  return 'empty';
}

function createGhostBoard(
  puzzle: Puzzle,
  current: BoardState,
  contradiction: ContradictionInfo,
): HTMLElement {
  const size = puzzle.size;
  const ghost = createElement('div', 'ghost-board');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.setProperty('--size', String(size));

  const issueCells = new Set<string>();
  for (const issue of contradiction.issues) {
    for (const cell of issue.cells) {
      issueCells.add(cellKey(cell.row, cell.column));
    }
  }
  const hypothesisKey = cellKey(contradiction.hypothesis.row, contradiction.hypothesis.column);

  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const index = row * size + column;
      const trial = contradiction.state.cells[index] ?? 'unknown';
      const currentStatus = current.cells[index] ?? 'unknown';
      const key = cellKey(row, column);
      const cell = createElement('div', 'ghost-cell');

      if (trial !== currentStatus) {
        if (trial === 'pin') {
          const pin = createElement('span', 'ghost-pin');
          pin.classList.add(key === hypothesisKey ? 'root' : 'forced');
          cell.append(pin);
        } else if (trial === 'crossed') {
          cell.append(createElement('span', 'ghost-cross', '×'));
        }
      }
      if (issueCells.has(key)) {
        cell.classList.add('ghost-issue');
      }
      ghost.append(cell);
    }
  }

  return ghost;
}

export function createBoard(options: BoardOptions): RenderedBoard {
  const { level, state, cursor, conflicts, hintStep } = options;
  const size = level.puzzle.size;
  const conflictCells = new Set<string>();
  for (const conflict of conflicts) {
    for (const cell of conflict.cells) {
      conflictCells.add(cellKey(cell.row, cell.column));
    }
  }
  const hintCells = new Set<string>();
  if (hintStep !== null) {
    for (const cell of [...hintStep.placements, ...hintStep.crossings]) {
      hintCells.add(cellKey(cell.row, cell.column));
    }
  }

  const board = createElement('div', 'board');
  board.setAttribute('role', 'grid');
  board.setAttribute('aria-rowcount', String(size));
  board.setAttribute('aria-colcount', String(size));
  board.setAttribute('aria-label', `Knotdoku board, ${size} by ${size}`);
  board.style.setProperty('--size', String(size));

  let focusTarget: HTMLButtonElement | undefined;

  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const color = colorAt(level.puzzle, row, column);
      const status = state.cells[row * size + column] ?? 'unknown';
      const isConflict = conflictCells.has(cellKey(row, column));
      const cell = createElement('button', 'cell');
      cell.type = 'button';
      cell.setAttribute('role', 'gridcell');
      cell.dataset['row'] = String(row);
      cell.dataset['column'] = String(column);
      cell.style.setProperty('--region', regionColor(color));
      cell.style.borderTop =
        row === 0 || color !== colorAt(level.puzzle, row - 1, column)
          ? `1.5px solid ${STRONG_BORDER}`
          : `1px solid ${WEAK_BORDER}`;
      cell.style.borderLeft =
        column === 0 || color !== colorAt(level.puzzle, row, column - 1)
          ? `1.5px solid ${STRONG_BORDER}`
          : `1px solid ${WEAK_BORDER}`;
      cell.style.borderRight = '0';
      cell.style.borderBottom = '0';
      cell.tabIndex = cursor.row === row && cursor.column === column ? 0 : -1;
      cell.classList.toggle('conflict', isConflict);
      cell.classList.toggle('hint', hintCells.has(cellKey(row, column)));
      cell.classList.toggle('wrong-pin', options.wrongPinCells?.has(cellKey(row, column)) === true);
      cell.classList.toggle('selected', cursor.row === row && cursor.column === column);

      if (options.colorblind === true) {
        cell.classList.add('motif');
        cell.dataset['motif'] = String(color % 14);
        cell.append(createElement('span', 'region-label', String.fromCharCode(65 + (color % 26))));
      }

      if (status === 'pin') {
        const pin = createElement('span', 'pin-icon');
        pin.setAttribute('aria-hidden', 'true');
        cell.append(pin);
      } else if (status === 'crossed') {
        const cross = createElement('span', 'cross-icon', '×');
        cross.setAttribute('aria-hidden', 'true');
        cell.append(cross);
      }

      cell.setAttribute(
        'aria-label',
        `Row ${row + 1}, column ${column + 1}, region ${color + 1}, ${statusLabel(status)}${isConflict ? ', conflict' : ''}${options.wrongPinCells?.has(cellKey(row, column)) === true ? ', wrong pin' : ''}`,
      );

      cell.addEventListener('focus', () => {
        options.onFocus(row, column);
      });
      cell.addEventListener('click', () => {
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        options.onApply(row, column, false);
      });
      cell.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        options.onApply(row, column, true);
      });

      if (cursor.row === row && cursor.column === column) {
        focusTarget = cell;
      }
      board.append(cell);
    }
  }

  let suppressClick = false;
  let gestureStart: { x: number; y: number; pointerType: string } | null = null;
  let longPressTimer: number | null = null;
  let gestureMoved = false;

  const clearLongPress = (): void => {
    if (longPressTimer !== null) {
      window.clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };

  board.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const cell = target.closest<HTMLButtonElement>('.cell');
    if (cell === null) return;
    if (event.pointerType === 'mouse') return;
    gestureStart = { x: event.clientX, y: event.clientY, pointerType: event.pointerType };
    gestureMoved = false;
    const row = Number(cell.dataset['row']);
    const column = Number(cell.dataset['column']);
    longPressTimer = window.setTimeout(() => {
      longPressTimer = null;
      if (!gestureMoved) {
        suppressClick = true;
        options.onGesture?.();
        options.onApply(row, column, true);
      }
    }, 450);
  });

  board.addEventListener('pointermove', (event) => {
    if (gestureStart === null || gestureMoved) return;
    const dx = event.clientX - gestureStart.x;
    const dy = event.clientY - gestureStart.y;
    if (Math.abs(dx) < 28 && Math.abs(dy) < 28) return;
    gestureMoved = true;
    clearLongPress();
    suppressClick = true;
    options.onGesture?.();
    if (Math.abs(dx) >= Math.abs(dy)) {
      options.onMove(0, dx > 0 ? 1 : -1);
    } else {
      options.onMove(dy > 0 ? 1 : -1, 0);
    }
  });

  const endGesture = (): void => {
    clearLongPress();
    gestureStart = null;
    gestureMoved = false;
  };
  board.addEventListener('pointerup', endGesture);
  board.addEventListener('pointercancel', endGesture);
  board.addEventListener('pointerleave', endGesture);

  const wrap = createElement('div', 'board-wrap');
  wrap.append(board);
  if (hintStep?.contradiction !== undefined) {
    wrap.append(createGhostBoard(level.puzzle, state, hintStep.contradiction));
  }

  return {
    element: wrap,
    focus: () => {
      focusTarget?.focus();
    },
  };
}
