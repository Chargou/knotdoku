import { colorAt } from '../core/model';
import type { BoardState, CellRef, CellStatus, Puzzle } from '../core/model';
import { parseLevel } from '../core/level';
import { findNextStep } from '../core/solver';
import type { ContradictionInfo, SolverTier, Step } from '../core/solver';
import type { BundledLevel } from '../data/bundledLevels';
import { GameSession } from './session';
import type { ActionMode } from './session';

const PALETTE = [
  '#9ecae1',
  '#f6bd60',
  '#90be6d',
  '#cdb4db',
  '#f4a261',
  '#e9c46a',
  '#2a9d8f',
  '#e76f51',
  '#a8dadc',
  '#bde0fe',
  '#f1c0e8',
  '#caffbf',
];

const STRONG_BORDER = '2px solid #2b2b2b';
const WEAK_BORDER = '1px solid rgba(0, 0, 0, 0.14)';
const CONFLICT_LABELS = {
  row: 'row',
  column: 'column',
  color: 'color',
  touch: 'touching pins',
} as const;

function regionColor(index: number): string {
  const paletteColor = PALETTE[index];
  if (paletteColor !== undefined) {
    return paletteColor;
  }
  const hue = Math.round((index * 137.508) % 360);
  return `hsl(${hue} 50% 76%)`;
}

function cellStatusLabel(status: CellStatus): string {
  if (status === 'pin') {
    return 'pin';
  }
  if (status === 'crossed') {
    return 'crossed out';
  }
  return 'empty';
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

function cellKey(row: number, column: number): string {
  return `${row},${column}`;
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
          if (key === hypothesisKey) {
            pin.classList.add('root');
          } else {
            pin.classList.add('forced');
          }
          cell.append(pin);
        } else if (trial === 'crossed') {
          const cross = createElement('span', 'ghost-cross', '×');
          cell.append(cross);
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

function conflictSummary(
  conflicts: readonly { readonly type: keyof typeof CONFLICT_LABELS }[],
): string {
  const types = new Set(conflicts.map((conflict) => conflict.type));
  return [...types].map((type) => CONFLICT_LABELS[type]).join(', ');
}

function parseAutoTier(value: string): SolverTier | null {
  switch (value) {
    case '':
      return null;
    case '0':
      return 0;
    case '1':
      return 1;
    case '2':
      return 2;
    case '3':
      return 3;
    case '4':
      return 4;
    case '5':
      return 5;
    case '6':
      return 6;
    case '7':
      return 7;
    default:
      return null;
  }
}

export function mountApp(root: HTMLElement, levels: readonly BundledLevel[]): void {
  const app = createElement('div', 'app');
  const header = createElement('header', 'topbar');
  const brand = createElement('div', 'brand');
  const title = createElement('h1', undefined, 'Knotdoku');
  const tagline = createElement(
    'p',
    undefined,
    'One pin per row, column, and color. Pins cannot touch.',
  );
  brand.append(title, tagline);

  const controls = createElement('div', 'controls');
  const modeGroup = createElement('div', 'control-group');
  modeGroup.setAttribute('aria-label', 'Action mode');
  const placeButton = createElement('button', undefined, 'Place pin');
  placeButton.type = 'button';
  const crossButton = createElement('button', undefined, 'Cross out');
  crossButton.type = 'button';
  modeGroup.append(placeButton, crossButton);

  const historyGroup = createElement('div', 'control-group');
  const undoButton = createElement('button', undefined, 'Undo');
  undoButton.type = 'button';
  const redoButton = createElement('button', undefined, 'Redo');
  redoButton.type = 'button';
  const restartButton = createElement('button', undefined, 'Restart');
  restartButton.type = 'button';
  const hintButton = createElement('button', undefined, 'Hint');
  hintButton.type = 'button';
  historyGroup.append(undoButton, redoButton, restartButton, hintButton);

  const autoGroup = createElement('div', 'control-group');
  const autoSelect = createElement('select');
  autoSelect.setAttribute('aria-label', 'Auto-apply rules');
  for (const [value, label] of [
    ['', 'Auto: Off'],
    ['0', 'Auto: D0 trivial'],
    ['1', 'Auto: D1 easy'],
    ['2', 'Auto: D2 clusters (2-line)'],
    ['3', 'Auto: D3 blind'],
    ['4', 'Auto: D4 clusters (3-line)'],
    ['5', 'Auto: D5 clusters (4+)'],
    ['6', 'Auto: D6 forced'],
    ['7', 'Auto: D7 deep'],
  ] as const) {
    const option = createElement('option', undefined, label);
    option.value = value;
    autoSelect.append(option);
  }
  autoGroup.append(autoSelect);

  const levelGroup = createElement('div', 'control-group');
  const levelSelect = createElement('select');
  levelSelect.setAttribute('aria-label', 'Level');
  for (const bundled of levels) {
    const option = createElement('option', undefined, bundled.name);
    option.value = bundled.id;
    levelSelect.append(option);
  }
  const fileButton = createElement('button', undefined, 'Load level…');
  fileButton.type = 'button';
  const fileInput = createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.kdoku,.txt,text/plain';
  fileInput.className = 'visually-hidden';
  levelGroup.append(levelSelect, fileButton, fileInput);

  controls.append(modeGroup, historyGroup, autoGroup, levelGroup);
  header.append(brand, controls);

  const status = createElement('p', 'status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const hintDetail = createElement('p', 'hint-detail');
  hintDetail.hidden = true;

  const boardHost = createElement('div', 'board-host');

  const rules = createElement('details', 'rules');
  const rulesSummary = createElement('summary', undefined, 'Rules');
  const rulesText = createElement(
    'p',
    undefined,
    'Place exactly one pin in every row, every column, and every colored region. Pins may not touch each other, including diagonally. Use the mode switch or right-click for the alternate action. Hint once to preview; click Hint again to apply it. Auto applies rules up to the selected tier after each move; undo reverts the whole batch.',
  );
  rules.append(rulesSummary, rulesText);

  app.append(header, status, hintDetail, boardHost, rules);
  root.replaceChildren(app);

  let session: GameSession | undefined;
  let cursor: CellRef = { row: 0, column: 0 };
  let errorMessage: string | null = null;
  let noticeMessage: string | null = null;
  let hintStep: Step | null = null;
  let currentLevelId: string | undefined;
  let autoTier: SolverTier | null = null;

  const clearTransient = (): void => {
    errorMessage = null;
    noticeMessage = null;
    hintStep = null;
  };

  const loadText = (text: string, levelId?: string): void => {
    try {
      const level = parseLevel(text);
      session = new GameSession(level);
      cursor = { row: 0, column: 0 };
      currentLevelId = levelId ?? level.puzzle.id;
      clearTransient();
      levelSelect.value = currentLevelId ?? '';
      render(true);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error);
      noticeMessage = null;
      render(false);
    }
  };

  const applyAt = (row: number, column: number, alternate: boolean): void => {
    if (session === undefined) {
      return;
    }
    clearTransient();
    cursor = { row, column };
    const result = session.applyWithAuto(row, column, alternate, autoTier);
    if (result.changed) {
      if (!session.solved && session.conflicts.length === 0) {
        if (result.autoStatus === 'contradiction') {
          noticeMessage = 'Auto-apply reached a contradiction.';
        } else if (result.autoSteps.length > 0) {
          noticeMessage = `Auto-applied ${result.autoSteps.length} step${result.autoSteps.length === 1 ? '' : 's'}.`;
        }
      }
      render(true);
    }
  };

  const moveCursor = (rowDelta: number, columnDelta: number): void => {
    if (session === undefined) {
      return;
    }
    const size = session.level.puzzle.size;
    cursor = {
      row: Math.max(0, Math.min(size - 1, cursor.row + rowDelta)),
      column: Math.max(0, Math.min(size - 1, cursor.column + columnDelta)),
    };
    render(true);
  };

  const setMode = (mode: ActionMode): void => {
    if (session === undefined) {
      return;
    }
    session.setMode(mode);
    render(false);
  };

  const applyCurrentHint = (): void => {
    if (session === undefined || hintStep === null) {
      return;
    }
    const step = hintStep;
    try {
      const result = session.applyHintWithAuto(step, autoTier);
      clearTransient();
      if (result.changed && !session.solved && session.conflicts.length === 0) {
        const autoSuffix =
          result.autoSteps.length > 0
            ? ` Auto-applied ${result.autoSteps.length} step${result.autoSteps.length === 1 ? '' : 's'}.`
            : '';
        noticeMessage = `Applied ${step.technique} · ${step.name}.${autoSuffix}`;
      }
      const target =
        step.crossings[step.crossings.length - 1] ?? step.placements[step.placements.length - 1];
      if (target !== undefined) {
        cursor = target;
      }
      render(true);
    } catch (error) {
      clearTransient();
      errorMessage = error instanceof Error ? error.message : String(error);
      render(false);
    }
  };

  const showHint = (): void => {
    if (session === undefined) {
      return;
    }
    if (hintStep !== null) {
      applyCurrentHint();
      return;
    }
    const next = findNextStep(session.level.puzzle, session.state);
    clearTransient();
    if (next.kind === 'step') {
      hintStep = next.step;
      noticeMessage = `${next.step.explanation} Click Hint again to apply.`;
      const target = next.step.placements[0] ?? next.step.crossings[0];
      if (target !== undefined) {
        cursor = target;
      }
      render(true);
    } else if (next.kind === 'solved') {
      noticeMessage = 'Already solved.';
      render(false);
    } else if (next.kind === 'contradiction') {
      errorMessage = next.issues.map((issue) => issue.message).join('; ');
      render(false);
    } else {
      noticeMessage = 'No D0–D7 hint is available at the current technique set.';
      render(false);
    }
  };

  const renderBoard = (focusBoard: boolean): void => {
    boardHost.replaceChildren();
    if (session === undefined) {
      status.className = 'status error';
      status.textContent = errorMessage ?? 'No level loaded.';
      hintDetail.hidden = true;
      hintDetail.textContent = '';
      undoButton.disabled = true;
      redoButton.disabled = true;
      hintButton.disabled = true;
      placeButton.setAttribute('aria-pressed', 'false');
      crossButton.setAttribute('aria-pressed', 'false');
      return;
    }

    const level = session.level;
    const size = level.puzzle.size;
    const conflicts = session.conflicts;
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

    const contradiction = hintStep?.contradiction;
    if (contradiction === undefined) {
      hintDetail.hidden = true;
      hintDetail.textContent = '';
    } else {
      const currentPins = session.state.cells.filter((status) => status === 'pin').length;
      const trialPins = contradiction.state.cells.filter((status) => status === 'pin').length;
      const addedPins = trialPins - currentPins;
      const issueText = contradiction.issues.map((issue) => issue.message).join('; ');
      hintDetail.hidden = false;
      hintDetail.textContent = `Trial adds ${addedPins} pin${addedPins === 1 ? '' : 's'} before the contradiction: ${issueText} (cyan = hypothesis, amber = forced pins, pink = contradiction)`;
    }

    status.className = 'status';
    if (errorMessage !== null) {
      status.textContent = errorMessage;
      status.classList.add('error');
    } else if (noticeMessage !== null) {
      status.textContent = noticeMessage;
    } else if (session.solved) {
      status.textContent = 'Solved.';
      status.classList.add('solved');
    } else if (conflicts.length > 0) {
      status.textContent = `Conflict: ${conflictSummary(conflicts)}.`;
      status.classList.add('conflict');
    } else {
      const id = level.puzzle.id ?? currentLevelId ?? 'untitled';
      status.textContent = `${id} · ${size}×${size}`;
    }

    placeButton.setAttribute('aria-pressed', String(session.mode === 'place'));
    crossButton.setAttribute('aria-pressed', String(session.mode === 'cross'));
    undoButton.disabled = !session.canUndo;
    redoButton.disabled = !session.canRedo;
    hintButton.disabled = false;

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
        const cellStatus = session.state.cells[row * size + column] ?? 'unknown';
        const isConflict = conflictCells.has(cellKey(row, column));
        const cell = createElement('button', 'cell');
        cell.type = 'button';
        cell.setAttribute('role', 'gridcell');
        cell.dataset['row'] = String(row);
        cell.dataset['column'] = String(column);
        cell.style.setProperty('--region', regionColor(color));
        cell.style.borderTop =
          row === 0 || color !== colorAt(level.puzzle, row - 1, column)
            ? STRONG_BORDER
            : WEAK_BORDER;
        cell.style.borderLeft =
          column === 0 || color !== colorAt(level.puzzle, row, column - 1)
            ? STRONG_BORDER
            : WEAK_BORDER;
        cell.style.borderRight = '0';
        cell.style.borderBottom = '0';
        cell.tabIndex = cursor.row === row && cursor.column === column ? 0 : -1;
        cell.classList.toggle('conflict', isConflict);
        cell.classList.toggle('hint', hintCells.has(cellKey(row, column)));

        if (cellStatus === 'pin') {
          const icon = createElement('span', 'pin-icon');
          icon.setAttribute('aria-hidden', 'true');
          cell.append(icon);
        } else if (cellStatus === 'crossed') {
          const icon = createElement('span', 'cross-icon', '×');
          icon.setAttribute('aria-hidden', 'true');
          cell.append(icon);
        }

        cell.setAttribute(
          'aria-label',
          `Row ${row + 1}, column ${column + 1}, region ${color + 1}, ${cellStatusLabel(cellStatus)}${isConflict ? ', conflict' : ''}`,
        );

        cell.addEventListener('focus', () => {
          cursor = { row, column };
        });
        cell.addEventListener('click', () => {
          applyAt(row, column, false);
        });
        cell.addEventListener('contextmenu', (event) => {
          event.preventDefault();
          applyAt(row, column, true);
        });

        if (cursor.row === row && cursor.column === column) {
          focusTarget = cell;
        }
        board.append(cell);
      }
    }

    const boardWrap = createElement('div', 'board-wrap');
    boardWrap.append(board);
    if (contradiction !== undefined) {
      boardWrap.append(createGhostBoard(level.puzzle, session.state, contradiction));
    }
    boardHost.append(boardWrap);
    if (focusBoard) {
      focusTarget?.focus();
    }
  };

  function render(focusBoard: boolean): void {
    renderBoard(focusBoard);
  }

  placeButton.addEventListener('click', () => {
    setMode('place');
  });
  crossButton.addEventListener('click', () => {
    setMode('cross');
  });
  undoButton.addEventListener('click', () => {
    if (session?.undo() === true) {
      clearTransient();
      render(true);
    }
  });
  redoButton.addEventListener('click', () => {
    if (session?.redo() === true) {
      clearTransient();
      render(true);
    }
  });
  restartButton.addEventListener('click', () => {
    if (session === undefined) {
      return;
    }
    session.restart();
    cursor = { row: 0, column: 0 };
    clearTransient();
    render(true);
  });
  hintButton.addEventListener('click', () => {
    showHint();
  });
  fileButton.addEventListener('click', () => {
    fileInput.click();
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file === undefined) {
      return;
    }
    void file
      .text()
      .then((text) => {
        loadText(text);
      })
      .catch((error: unknown) => {
        errorMessage = error instanceof Error ? error.message : String(error);
        render(false);
      });
    fileInput.value = '';
  });
  autoSelect.addEventListener('change', () => {
    autoTier = parseAutoTier(autoSelect.value);
    clearTransient();
    if (session !== undefined && autoTier !== null) {
      const result = session.autoApply(autoTier);
      if (!session.solved && session.conflicts.length === 0) {
        if (result.autoStatus === 'contradiction') {
          noticeMessage = 'Auto-apply reached a contradiction.';
        } else if (result.autoSteps.length > 0) {
          noticeMessage = `Auto-applied ${result.autoSteps.length} step${result.autoSteps.length === 1 ? '' : 's'} through D${autoTier}.`;
        } else {
          noticeMessage = `Auto D${autoTier}: no deductions.`;
        }
      }
      render(result.changed);
    } else {
      noticeMessage = autoTier === null ? 'Auto-apply off.' : `Auto-apply through D${autoTier}.`;
      render(false);
    }
  });
  levelSelect.addEventListener('change', () => {
    const selected = levels.find((level) => level.id === levelSelect.value);
    if (selected !== undefined) {
      loadText(selected.text, selected.id);
    }
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    if (session === undefined) {
      return;
    }
    const key = event.key;
    const lower = key.toLowerCase();

    if (event.ctrlKey || event.metaKey) {
      if (lower === 'z') {
        event.preventDefault();
        clearTransient();
        const changed = event.shiftKey ? session.redo() : session.undo();
        if (changed) {
          render(true);
        }
      }
      return;
    }
    if (event.altKey) {
      return;
    }

    if (key === 'ArrowUp') {
      event.preventDefault();
      moveCursor(-1, 0);
    } else if (key === 'ArrowDown') {
      event.preventDefault();
      moveCursor(1, 0);
    } else if (key === 'ArrowLeft') {
      event.preventDefault();
      moveCursor(0, -1);
    } else if (key === 'ArrowRight') {
      event.preventDefault();
      moveCursor(0, 1);
    } else if (lower === 'x' || key === 'Backspace') {
      event.preventDefault();
      applyAt(cursor.row, cursor.column, true);
    } else if (lower === 'u') {
      event.preventDefault();
      if (session.undo()) {
        clearTransient();
        render(true);
      }
    } else if (lower === 'r') {
      event.preventDefault();
      session.restart();
      cursor = { row: 0, column: 0 };
      clearTransient();
      render(true);
    } else if (key === '1') {
      event.preventDefault();
      setMode('place');
    } else if (key === '2') {
      event.preventDefault();
      setMode('cross');
    } else if (lower === 'h') {
      event.preventDefault();
      showHint();
    }
  });

  const initial = levels[0];
  if (initial === undefined) {
    errorMessage = 'No level is bundled. Load a .kdoku file.';
    render(false);
  } else {
    loadText(initial.text, initial.id);
  }
}
