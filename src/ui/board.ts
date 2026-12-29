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
  readonly onDragStart?: () => void;
  readonly onDragPaint?: (row: number, column: number) => void;
  readonly onDragEnd?: () => void;
  readonly onBoardPointerDown?: () => void;
}

export interface BoardUpdate {
  readonly state: BoardState;
  readonly cursor: CellRef;
  readonly conflicts: readonly Conflict[];
  readonly wrongPinCells?: ReadonlySet<string>;
}

export interface RenderedBoard {
  readonly element: HTMLElement;
  readonly focus: () => void;
  readonly update: (next: BoardUpdate) => void;
}

interface TouchGesture {
  readonly pointerId: number;
  readonly startRow: number;
  readonly startColumn: number;
  readonly startX: number;
  readonly startY: number;
  lastRow: number;
  lastColumn: number;
  moved: boolean;
  longPressed: boolean;
  timer: number | null;
}

// Gesture state lives at module scope because the board is rebuilt after every
// painted cell; the drag has to survive those re-renders.
let suppressClick = false;
let suppressClickTimer: number | null = null;
let gesture: TouchGesture | null = null;
let activeBoard: HTMLElement | null = null;
let activeOptions: BoardOptions | null = null;

function cellFromTarget(target: EventTarget | null): HTMLButtonElement | null {
  return target instanceof Element ? target.closest<HTMLButtonElement>('.cell') : null;
}

function cellFromPoint(x: number, y: number): HTMLButtonElement | null {
  try {
    const element = document.elementFromPoint(x, y);
    return element instanceof Element ? element.closest<HTMLButtonElement>('.cell') : null;
  } catch {
    // jsdom has no layout engine.
    return null;
  }
}

function clearGestureTimer(): void {
  if (gesture !== null && gesture.timer !== null) {
    window.clearTimeout(gesture.timer);
    gesture.timer = null;
  }
}

function clearSuppressClick(): void {
  suppressClick = false;
  if (suppressClickTimer !== null) {
    window.clearTimeout(suppressClickTimer);
    suppressClickTimer = null;
  }
}

function armSuppressClick(): void {
  suppressClick = true;
  if (suppressClickTimer !== null) {
    window.clearTimeout(suppressClickTimer);
  }
  suppressClickTimer = window.setTimeout(() => {
    suppressClick = false;
    suppressClickTimer = null;
  }, 500);
}

// Pointer events are sampled, so a fast swipe can jump several cells. Paint
// every cell on the line between samples to avoid gaps.
function paintTo(started: TouchGesture, row: number, column: number): void {
  const steps = Math.max(Math.abs(row - started.lastRow), Math.abs(column - started.lastColumn));
  if (steps === 0) return;
  for (let step = 1; step <= steps; step += 1) {
    const paintRow = Math.round(started.lastRow + ((row - started.lastRow) * step) / steps);
    const paintColumn = Math.round(
      started.lastColumn + ((column - started.lastColumn) * step) / steps,
    );
    activeOptions?.onDragPaint?.(paintRow, paintColumn);
  }
  started.lastRow = row;
  started.lastColumn = column;
}

function handlePointerDown(event: PointerEvent): void {
  if (gesture !== null) return;
  // Mouse drags paint; right-click keeps its context-menu action.
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  const cell = cellFromTarget(event.target);
  if (cell === null || activeBoard === null || !activeBoard.contains(cell)) return;
  const row = Number(cell.dataset['row']);
  const column = Number(cell.dataset['column']);
  activeOptions?.onBoardPointerDown?.();
  clearSuppressClick();
  const started: TouchGesture = {
    pointerId: event.pointerId,
    startRow: row,
    startColumn: column,
    startX: event.clientX,
    startY: event.clientY,
    lastRow: row,
    lastColumn: column,
    moved: false,
    longPressed: false,
    timer: null,
  };
  if (event.pointerType !== 'mouse') {
    started.timer = window.setTimeout(() => {
      if (gesture !== started || started.moved) return;
      started.timer = null;
      started.longPressed = true;
      armSuppressClick();
      // Apply before stamping the gesture: applyAt ignores actions for 350 ms
      // after a gesture so a synthetic click cannot toggle the cell again.
      activeOptions?.onApply(started.startRow, started.startColumn, true);
      activeOptions?.onGesture?.();
    }, 450);
  }
  gesture = started;
}

function handlePointerMove(event: PointerEvent): void {
  const started = gesture;
  if (started === null || event.pointerId !== started.pointerId) return;
  if (started.longPressed) return;
  if (
    !started.moved &&
    Math.abs(event.clientX - started.startX) < 12 &&
    Math.abs(event.clientY - started.startY) < 12
  ) {
    return;
  }
  if (!started.moved) {
    started.moved = true;
    clearGestureTimer();
    armSuppressClick();
    // Painting rebuilds the board, which would release the implicit capture on
    // the touched cell and cancel the drag. Capture the stable body instead.
    try {
      document.body.setPointerCapture(event.pointerId);
    } catch {
      // Capture is best-effort; the drag still works without it.
    }
    activeOptions?.onGesture?.();
    activeOptions?.onDragStart?.();
    activeOptions?.onDragPaint?.(started.startRow, started.startColumn);
  }
  const cell = cellFromPoint(event.clientX, event.clientY) ?? cellFromTarget(event.target);
  if (cell === null) return;
  paintTo(started, Number(cell.dataset['row']), Number(cell.dataset['column']));
}

function handlePointerEnd(event: PointerEvent): void {
  if (gesture === null || event.pointerId !== gesture.pointerId) return;
  const started = gesture;
  clearGestureTimer();
  try {
    document.body.releasePointerCapture(event.pointerId);
  } catch {
    // The pointer may already be gone.
  }
  if (started.moved) {
    // The release position can be a cell that never produced a move event.
    const cell = cellFromPoint(event.clientX, event.clientY) ?? cellFromTarget(event.target);
    if (cell !== null) {
      paintTo(started, Number(cell.dataset['row']), Number(cell.dataset['column']));
    }
  }
  gesture = null;
  if (started.moved) {
    activeOptions?.onDragEnd?.();
  } else if (!started.longPressed && event.type === 'pointerup') {
    // Apply on release instead of waiting for the synthetic click. Android
    // WebView can hold the click back for a couple of hundred milliseconds,
    // which makes quick taps feel laggy.
    armSuppressClick();
    activeOptions?.onApply(started.startRow, started.startColumn, false);
  }
}

window.addEventListener('pointerdown', handlePointerDown, { passive: true });
window.addEventListener('pointermove', handlePointerMove, { passive: true });
window.addEventListener('pointerup', handlePointerEnd);
window.addEventListener('pointercancel', handlePointerEnd);

const PIN_SVG = `
<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="kd-pin-head" cx="35%" cy="28%" r="78%">
      <stop offset="0%" stop-color="#ff9a9d"/>
      <stop offset="42%" stop-color="#e5484d"/>
      <stop offset="100%" stop-color="#8e1115"/>
    </radialGradient>
    <linearGradient id="kd-pin-metal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="40%" stop-color="#d8d8d8"/>
      <stop offset="100%" stop-color="#777777"/>
    </linearGradient>
  </defs>
  <line x1="47" y1="55" x2="70" y2="92" stroke="rgba(0,0,0,0.5)" stroke-width="14" stroke-linecap="round"/>
  <line x1="45" y1="53" x2="67" y2="88" stroke="url(#kd-pin-metal)" stroke-width="8.5" stroke-linecap="round"/>
  <circle cx="42" cy="40" r="27" fill="url(#kd-pin-head)" stroke="#ffffff" stroke-width="5"/>
  <ellipse cx="32" cy="30" rx="9" ry="6.5" fill="#ffffff" opacity="0.85" transform="rotate(-25 32 30)"/>
</svg>`;

function createPinIcon(): HTMLElement {
  const pin = createElement('span', 'pin-icon');
  pin.innerHTML = PIN_SVG;
  return pin;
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

  const cells: HTMLButtonElement[] = [];
  const labelFor = (
    row: number,
    column: number,
    color: number,
    status: CellStatus,
    isConflict: boolean,
    isWrongPin: boolean,
  ): string =>
    `Row ${row + 1}, column ${column + 1}, region ${color + 1}, ${statusLabel(status)}${isConflict ? ', conflict' : ''}${isWrongPin ? ', wrong pin' : ''}`;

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
      cell.dataset['region'] = String(color);
      cell.dataset['status'] = status;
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
      const isWrongPin = options.wrongPinCells?.has(cellKey(row, column)) === true;
      cell.tabIndex = cursor.row === row && cursor.column === column ? 0 : -1;
      cell.classList.toggle('conflict', isConflict);
      cell.classList.toggle('hint', hintCells.has(cellKey(row, column)));
      cell.classList.toggle('wrong-pin', isWrongPin);
      cell.classList.toggle('selected', cursor.row === row && cursor.column === column);

      if (options.colorblind === true) {
        cell.classList.add('motif');
        cell.dataset['motif'] = String(color % 16);
        cell.append(createElement('span', 'region-label', String.fromCharCode(65 + (color % 26))));
      }

      if (status === 'pin') {
        cell.append(createPinIcon());
      } else if (status === 'crossed') {
        const cross = createElement('span', 'cross-icon');
        cross.setAttribute('aria-hidden', 'true');
        cell.append(cross);
      }

      cell.setAttribute('aria-label', labelFor(row, column, color, status, isConflict, isWrongPin));

      cell.addEventListener('focus', () => {
        options.onFocus(row, column);
      });
      cell.addEventListener('click', () => {
        if (suppressClick) {
          clearSuppressClick();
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
      cells.push(cell);
      board.append(cell);
    }
  }

  activeBoard = board;
  activeOptions = options;

  const wrap = createElement('div', 'board-wrap');
  wrap.append(board);
  if (hintStep?.contradiction !== undefined) {
    wrap.append(createGhostBoard(level.puzzle, state, hintStep.contradiction));
  }

  const update = (next: BoardUpdate): void => {
    const nextConflictCells = new Set<string>();
    for (const conflict of next.conflicts) {
      for (const ref of conflict.cells) {
        nextConflictCells.add(cellKey(ref.row, ref.column));
      }
    }
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        const index = row * size + column;
        const cell = cells[index];
        if (cell === undefined) continue;
        const color = Number(cell.dataset['region'] ?? '0');
        const status = next.state.cells[index] ?? 'unknown';
        const isConflict = nextConflictCells.has(cellKey(row, column));
        const isWrongPin = next.wrongPinCells?.has(cellKey(row, column)) === true;
        const selected = next.cursor.row === row && next.cursor.column === column;
        cell.classList.toggle('conflict', isConflict);
        cell.classList.toggle('hint', false);
        cell.classList.toggle('wrong-pin', isWrongPin);
        cell.classList.toggle('selected', selected);
        cell.tabIndex = selected ? 0 : -1;
        if (cell.dataset['status'] !== status) {
          cell.dataset['status'] = status;
          cell.querySelector<HTMLElement>(':scope > .pin-icon')?.remove();
          cell.querySelector<HTMLElement>(':scope > .cross-icon')?.remove();
          if (status === 'pin') {
            cell.append(createPinIcon());
          } else if (status === 'crossed') {
            const cross = createElement('span', 'cross-icon');
            cross.setAttribute('aria-hidden', 'true');
            cell.append(cross);
          }
        }
        cell.setAttribute(
          'aria-label',
          labelFor(row, column, color, status, isConflict, isWrongPin),
        );
        if (selected) {
          focusTarget = cell;
        }
      }
    }
  };

  return {
    element: wrap,
    focus: () => {
      focusTarget?.focus();
    },
    update,
  };
}
