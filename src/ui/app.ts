import { parseLevel } from '../core/level';
import type { CellRef, Level } from '../core/model';
import { rate, ratingScore } from '../core/rating';
import type { RatingResult } from '../core/rating';
import { serializeLevel, hashLevel } from '../core/serialize';
import { findNextStep } from '../core/solver';
import type { SolverTier, Step } from '../core/solver';
import { boardStateFromSave, parseSave, validateSaveForLevel } from '../core/save';
import type { SaveMode, SaveState } from '../core/save';
import { validateSolution } from '../core/validation';
import type { BundledLevel } from '../data/bundledLevels';
import { analyzeRating, computeSolutionAsync } from './analyze-client';
import { createBoard } from './board';
import {
  DEFAULT_RELEASES_URL,
  detectClientPlatform,
  loadDownloadManifest,
  platformLabel,
  selectRecommendedAsset,
  sortAssetsForDisplay,
} from './downloads';
import type { DownloadManifest } from './downloads';
import { generateLevel } from './generate-client';
import type {
  Difficulty,
  GeneratedLevel,
  GenerationHandle,
  GenerationResume,
} from './generate-client';
import { icon } from './icons';
import type { IconName } from './icons';
import { GameSession } from './session';
import type { ActionMode } from './session';

const AUTO_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'Off' },
  { value: '0', label: 'D0 · trivial (recommended)' },
  { value: '1', label: 'D1 · easy' },
  { value: '2', label: 'D2 · 2-line clusters' },
  { value: '3', label: 'D3 · blind contradiction' },
  { value: '4', label: 'D4 · 3-line clusters' },
  { value: '5', label: 'D5 · 4+-line clusters' },
  { value: '6', label: 'D6 · forced contradiction' },
  { value: '7', label: 'D7 · deep contradiction' },
];

const PRESETS: readonly { size: number; difficulty: Difficulty }[] = [
  { size: 5, difficulty: 'easy' },
  { size: 7, difficulty: 'easy' },
  { size: 7, difficulty: 'tricky' },
  { size: 9, difficulty: 'easy' },
  { size: 9, difficulty: 'tricky' },
  { size: 9, difficulty: 'hard' },
  { size: 10, difficulty: 'easy' },
  { size: 10, difficulty: 'tricky' },
  { size: 10, difficulty: 'hard' },
  { size: 11, difficulty: 'hard' },
  { size: 11, difficulty: 'expert' },
];

const CONFLICT_LABELS = {
  row: 'row',
  column: 'column',
  color: 'color',
  touch: 'touching pins',
} as const;

interface KnotdokuNativeBridge {
  saveText(fileName: string, text: string): void;
  openText(): void;
  shareText(subject: string, text: string): void;
}

declare global {
  interface Window {
    KnotdokuNative?: KnotdokuNativeBridge;
    knotdokuBackPressed?: () => boolean;
    knotdokuNativeSaveResult?: (saved: boolean) => void;
    knotdokuNativeSaveError?: (message: string) => void;
    knotdokuNativeOpenResult?: (text: string, name: string) => void;
    knotdokuNativeOpenError?: (message: string) => void;
  }
}

const AUTO_STORAGE_KEY = 'knotdoku.autoTier';
const CHECK_STORAGE_KEY = 'knotdoku.checkPins';
const AUTO_CROSSINGS_STORAGE_KEY = 'knotdoku.autoCrossingsOnly';
const COLORBLIND_STORAGE_KEY = 'knotdoku.colorblind';
const AUTOSAVE_KEY = 'knotdoku.autosave';

interface BundledInfo {
  readonly bundled: BundledLevel;
  readonly level: Level;
  readonly rating: RatingResult | undefined;
}

interface CancelledGeneration {
  readonly size: number;
  readonly difficulty: Difficulty;
  readonly resume: GenerationResume;
}

interface GenerationState {
  readonly handle: GenerationHandle;
  readonly label: string;
  readonly size: number;
  readonly difficulty: Difficulty;
  attempt: number;
  elapsedMs: number;
}

type Overlay =
  | { readonly kind: 'none' }
  | { readonly kind: 'menu' }
  | { readonly kind: 'new-game' }
  | { readonly kind: 'load' }
  | { readonly kind: 'settings' }
  | { readonly kind: 'help' }
  | { readonly kind: 'download' }
  | {
      readonly kind: 'confirm';
      readonly title: string;
      readonly message: string;
      readonly confirmLabel: string;
      readonly action: () => void;
    }
  | { readonly kind: 'generating' };

export interface MountOptions {
  readonly initialLevelId?: string;
}

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== undefined) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(
  className: string,
  label: string,
  onClick: () => void,
  content?: Node | string,
): HTMLButtonElement {
  const element = createElement('button', className);
  element.type = 'button';
  element.setAttribute('aria-label', label);
  if (content !== undefined) element.append(content);
  element.addEventListener('click', onClick);
  return element;
}

function iconButton(
  name: IconName,
  label: string,
  onClick: () => void,
  className = 'icon-button',
): HTMLButtonElement {
  return button(className, label, onClick, icon(name));
}

function capitalize(value: string): string {
  return value.length === 0 ? value : value.charAt(0).toUpperCase() + value.slice(1);
}

function parseAutoTier(value: string): SolverTier | null {
  if (value === '') return null;
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric < 0 || numeric > 7) return null;
  return numeric as SolverTier;
}

function autoValue(tier: SolverTier | null): string {
  return tier === null ? '' : String(tier);
}

function friendlyDifficulty(rating: RatingResult | undefined): string {
  if (rating === undefined || rating.status !== 'rated' || rating.rating === null) return 'Unknown';
  if (rating.max) return 'Max';
  const score = ratingScore(rating);
  if (score <= 2) return 'Easy';
  if (score <= 4) return 'Tricky';
  if (score <= 6) return 'Hard';
  return 'Expert';
}

function difficultyKey(rating: RatingResult | undefined): Difficulty | null {
  if (rating === undefined || rating.status !== 'rated' || rating.rating === null) return null;
  if (rating.max) return 'expert';
  const score = ratingScore(rating);
  if (score <= 2) return 'easy';
  if (score <= 4) return 'tricky';
  if (score <= 6) return 'hard';
  return 'expert';
}

function parsePlayableLevel(text: string): Level {
  const level = parseLevel(text);
  if (level.solution !== undefined) {
    const issues = validateSolution(level.puzzle, level.solution);
    if (issues.length > 0) {
      throw new Error(`Invalid pins: ${issues[0]?.message ?? 'solution is not valid'}`);
    }
  }
  return level;
}

function isTouchDevice(): boolean {
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
    return coarse || noHover || (navigator.maxTouchPoints ?? 0) > 0;
  } catch {
    return false;
  }
}

function isCoarsePointer(): boolean {
  try {
    return window.matchMedia?.('(pointer: coarse)').matches ?? false;
  } catch {
    return false;
  }
}

const CURSOR_HIDDEN_CLASS = 'cursor-hidden';

function conflictSummary(
  conflicts: readonly { readonly type: keyof typeof CONFLICT_LABELS }[],
): string {
  const types = new Set(conflicts.map((conflict) => conflict.type));
  return [...types].map((type) => CONFLICT_LABELS[type]).join(', ');
}

function readStoredAutoTier(): SolverTier | null {
  try {
    return parseAutoTier(window.localStorage.getItem(AUTO_STORAGE_KEY) ?? '');
  } catch {
    return null;
  }
}

function storeAutoTier(tier: SolverTier | null): void {
  try {
    if (tier === null) {
      window.localStorage.removeItem(AUTO_STORAGE_KEY);
    } else {
      window.localStorage.setItem(AUTO_STORAGE_KEY, String(tier));
    }
  } catch {
    // Storage can be unavailable in private modes; settings still apply for this session.
  }
}

function readStoredCheckPins(): boolean {
  try {
    return window.localStorage.getItem(CHECK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function readStoredAutoCrossingsOnly(): boolean {
  try {
    return window.localStorage.getItem(AUTO_CROSSINGS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function readStoredColorblind(): boolean {
  try {
    return window.localStorage.getItem(COLORBLIND_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function storeColorblind(value: boolean): void {
  try {
    if (value) {
      window.localStorage.setItem(COLORBLIND_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(COLORBLIND_STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable in private modes; the setting still applies for this session.
  }
}

function storeAutoCrossingsOnly(value: boolean): void {
  try {
    if (value) {
      window.localStorage.setItem(AUTO_CROSSINGS_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(AUTO_CROSSINGS_STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable in private modes; the setting still applies for this session.
  }
}

function storeCheckPins(value: boolean): void {
  try {
    if (value) {
      window.localStorage.setItem(CHECK_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(CHECK_STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable in private modes; the setting still applies for this session.
  }
}

function downloadText(filename: string, text: string, type: string): boolean {
  try {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

// Android WebViews (the Tauri app) have no download manager and no file chooser,
// so transfers go through the clipboard there.
export function isAndroidWebView(): boolean {
  return /Android/i.test(navigator.userAgent) && /;\s*wv\)/.test(navigator.userAgent);
}

function nativeBridge(): KnotdokuNativeBridge | undefined {
  return window.KnotdokuNative;
}

function isTauri(): boolean {
  return '__TAURI_INTERNALS__' in window;
}

async function readClipboardText(): Promise<string | undefined> {
  if (isTauri()) {
    try {
      const { readText } = await import('@tauri-apps/plugin-clipboard-manager');
      const text = await readText();
      return text !== null && text.trim() !== '' ? text : undefined;
    } catch {
      // Fall back to the Web Clipboard API.
    }
  }
  try {
    if (navigator.clipboard?.readText !== undefined) {
      const text = await navigator.clipboard.readText();
      return text.trim() === '' ? undefined : text;
    }
  } catch {
    // Clipboard access can be denied; the caller reports the failure.
  }
  return undefined;
}

async function copyText(text: string): Promise<boolean> {
  if (isTauri()) {
    try {
      const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
      await writeText(text);
      return true;
    } catch {
      // Fall back to the Web Clipboard API.
    }
  }
  try {
    if (navigator.clipboard !== undefined) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

export function mountApp(
  root: HTMLElement,
  levels: readonly BundledLevel[],
  options: MountOptions = {},
): void {
  const bundledInfos: BundledInfo[] = [];
  for (const bundled of levels) {
    try {
      const level = parsePlayableLevel(bundled.text);
      let rating: RatingResult | undefined;
      try {
        rating = rate(level.puzzle);
      } catch {
        rating = undefined;
      }
      bundledInfos.push({ bundled, level, rating });
    } catch {
      // Skip malformed bundled levels; the app still works with the rest.
    }
  }

  let session: GameSession | undefined;
  let currentLevelId: string | undefined;
  let currentLevelName: string | undefined;
  let currentRating: RatingResult | undefined;
  let cursor: CellRef = { row: 0, column: 0 };
  let defaultMode: ActionMode = 'place';
  let autoTier: SolverTier | null = readStoredAutoTier();
  let autoCrossingsOnly = readStoredAutoCrossingsOnly();
  let checkPins = readStoredCheckPins();
  let colorblind = readStoredColorblind();
  let currentSolution: readonly number[] | undefined;
  let solutionComputed = false;
  let solutionPending = false;
  let solutionWaiters: ((solution: readonly number[] | undefined) => void)[] = [];
  let levelToken = 0;
  let hintStep: Step | null = null;
  let errorMessage: string | null = null;
  let noticeMessage: string | null = null;
  let warningMessage: string | null = null;
  let spaceHeld = false;
  let overlay: Overlay = { kind: 'none' };
  let generation: GenerationState | undefined;
  let cancelledGeneration: CancelledGeneration | undefined;
  let renderedBoard: ReturnType<typeof createBoard> | undefined;
  let wasSolved = false;
  let lastGestureAt = 0;
  let downloadManifest: DownloadManifest | undefined;
  let downloadManifestLoading = false;

  const clearTransient = (): void => {
    errorMessage = null;
    noticeMessage = null;
    warningMessage = null;
    hintStep = null;
  };

  const setError = (message: string): void => {
    errorMessage = message;
    noticeMessage = null;
    warningMessage = null;
    hintStep = null;
  };

  const setNotice = (message: string): void => {
    noticeMessage = message;
    errorMessage = null;
    warningMessage = null;
  };

  const setWarning = (message: string): void => {
    warningMessage = message;
    errorMessage = null;
    noticeMessage = null;
  };

  const requestSolution = (callback?: (solution: readonly number[] | undefined) => void): void => {
    if (solutionComputed) {
      callback?.(currentSolution);
      return;
    }
    if (callback !== undefined) {
      solutionWaiters.push(callback);
    }
    if (solutionPending || session === undefined) {
      return;
    }
    const token = levelToken;
    const level = session.level;
    solutionPending = true;
    void computeSolutionAsync(level.puzzle).then((solution) => {
      if (token !== levelToken) {
        return;
      }
      solutionPending = false;
      solutionComputed = true;
      currentSolution = solution;
      const waiters = solutionWaiters;
      solutionWaiters = [];
      for (const waiter of waiters) {
        waiter(solution);
      }
      if (checkPins && overlay.kind === 'none' && session !== undefined) {
        if (renderedBoard !== undefined) {
          updateBoardAfterMove();
        } else {
          render(false);
        }
      }
    });
  };

  const loadLevelObject = (
    level: Level,
    id?: string,
    knownRating?: RatingResult,
    name?: string,
    applyAuto = true,
  ): void => {
    levelToken += 1;
    const token = levelToken;
    session = new GameSession(level);
    session.setMode(defaultMode);
    session.setCrossingsOnlyAuto(autoCrossingsOnly);
    currentLevelId = id ?? level.puzzle.id;
    currentLevelName = name ?? currentLevelId;
    currentSolution = level.solution;
    solutionComputed = currentSolution !== undefined;
    solutionPending = false;
    solutionWaiters = [];
    currentRating = knownRating;
    cursor = { row: 0, column: 0 };
    clearTransient();
    if (currentRating === undefined) {
      void analyzeRating(level.puzzle).then((rating) => {
        if (token !== levelToken) return;
        currentRating = rating;
        if (session !== undefined) {
          const subtitle = root.querySelector<HTMLElement>('.subtitle');
          if (subtitle !== null) {
            const size = session.level.puzzle.size;
            subtitle.textContent = `${size}×${size} · ${friendlyDifficulty(currentRating)}`;
          }
        }
      });
    }
    if (applyAuto && autoTier !== null) {
      session.autoApply(autoTier);
    }
  };

  const loadBundled = (info: BundledInfo): void => {
    loadLevelObject(info.level, info.bundled.id, info.rating, info.bundled.name);
    overlay = { kind: 'none' };
    setNotice(`Loaded ${info.bundled.name}.`);
    render(true);
  };

  const loadFromText = (text: string, name?: string): void => {
    const trimmed = text.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as {
          format?: string;
          version?: number;
          level?: string;
          save?: unknown;
          name?: string;
        };
        if (parsed.format === 'knotdoku-bundle') {
          if (parsed.version !== 1) {
            throw new Error(`Unsupported save bundle version '${String(parsed.version)}'.`);
          }
          if (typeof parsed.level !== 'string') {
            throw new Error('The save bundle has no level.');
          }
          const level = parsePlayableLevel(parsed.level);
          const save = parseSave(JSON.stringify(parsed.save));
          const issues = validateSaveForLevel(save, level);
          if (issues.length > 0) {
            throw new Error(issues[0]?.message ?? 'Save does not match the level.');
          }
          loadLevelObject(
            level,
            save.levelId,
            undefined,
            parsed.name ?? name ?? save.levelId,
            false,
          );
          session?.restore(boardStateFromSave(save));
          defaultMode = save.mode;
          session?.setMode(defaultMode);
          if (save.selected !== undefined) {
            cursor = save.selected;
          }
          overlay = { kind: 'none' };
          setNotice('Saved game loaded.');
          render(true);
          return;
        }
        if (parsed.format === 'knotdoku-save' && session !== undefined) {
          const save = parseSave(trimmed);
          const issues = validateSaveForLevel(save, session.level);
          if (issues.length > 0) {
            throw new Error(issues[0]?.message ?? 'Save does not match the current level.');
          }
          session.restore(boardStateFromSave(save));
          defaultMode = save.mode;
          session.setMode(defaultMode);
          if (save.selected !== undefined) {
            cursor = save.selected;
          }
          overlay = { kind: 'none' };
          setNotice('Saved game loaded.');
          render(true);
          return;
        }
        throw new Error('Unknown JSON file.');
      } catch (error) {
        setError(error instanceof Error ? error.message : String(error));
        render(false);
        return;
      }
    }

    try {
      const level = parsePlayableLevel(trimmed);
      loadLevelObject(level, level.puzzle.id, undefined, name ?? level.puzzle.id);
      overlay = { kind: 'none' };
      setNotice('Level loaded.');
      render(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
      render(false);
    }
  };

  const wrongPinSet = (): Set<string> => {
    const wrong = new Set<string>();
    if (!checkPins || session === undefined) return wrong;
    if (!solutionComputed) {
      requestSolution();
    }
    const solution = currentSolution;
    if (solution === undefined) return wrong;
    const size = session.level.puzzle.size;
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        if (session.state.cells[row * size + column] === 'pin' && solution[row] !== column) {
          wrong.add(`${row},${column}`);
        }
      }
    }
    return wrong;
  };

  const isWrongPin = (row: number, column: number): boolean =>
    wrongPinSet().has(`${row},${column}`);

  const renderAfterMove = (hadHint: boolean): void => {
    if (hadHint) {
      render(true);
    } else {
      updateBoardAfterMove();
    }
  };

  const applyAt = (
    row: number,
    column: number,
    alternate: boolean,
    modeOverride?: ActionMode,
  ): void => {
    if (session === undefined) return;
    if (Date.now() - lastGestureAt < 350) return;
    const hadHint = hintStep !== null;
    const mode = modeOverride ?? defaultMode;
    session.setMode(mode);
    clearTransient();
    cursor = { row, column };
    const result = session.applyWithAuto(row, column, alternate, autoTier);
    session.setMode(defaultMode);
    if (!result.changed) {
      renderAfterMove(hadHint);
      return;
    }
    if (isWrongPin(row, column)) {
      setWarning('That pin is not in the solution.');
    } else if (session.solved) {
      setNotice('Solved.');
    } else if (session.conflicts.length > 0) {
      setNotice(`Conflict: ${conflictSummary(session.conflicts)}.`);
    } else if (result.autoStatus === 'contradiction') {
      setNotice('Auto-apply reached a contradiction.');
    } else if (result.autoSteps.length > 0) {
      setNotice(
        `Auto-applied ${result.autoSteps.length} step${result.autoSteps.length === 1 ? '' : 's'}.`,
      );
    }
    renderAfterMove(hadHint);
  };

  const paintAt = (row: number, column: number, modeOverride?: ActionMode): void => {
    if (session === undefined) return;
    const hadHint = hintStep !== null;
    const mode = modeOverride ?? defaultMode;
    session.setMode(mode);
    clearTransient();
    cursor = { row, column };
    const result = session.paintWithAuto(row, column, autoTier);
    session.setMode(defaultMode);
    if (!result.changed) {
      renderAfterMove(hadHint);
      return;
    }
    if (isWrongPin(row, column)) {
      setWarning('That pin is not in the solution.');
    } else if (session.solved) {
      setNotice('Solved.');
    } else if (session.conflicts.length > 0) {
      setNotice(`Conflict: ${conflictSummary(session.conflicts)}.`);
    } else if (result.autoStatus === 'contradiction') {
      setNotice('Auto-apply reached a contradiction.');
    } else if (result.autoSteps.length > 0) {
      setNotice(
        `Auto-applied ${result.autoSteps.length} step${result.autoSteps.length === 1 ? '' : 's'}.`,
      );
    }
    renderAfterMove(hadHint);
  };

  const paintStrokeAt = (row: number, column: number): void => {
    if (session === undefined) return;
    session.setMode(defaultMode);
    cursor = { row, column };
    session.paintStroke(row, column);
    session.setMode(defaultMode);
    if (renderedBoard !== undefined) {
      renderedBoard.update({
        state: session.state,
        cursor,
        conflicts: session.conflicts,
        wrongPinCells: wrongPinSet(),
      });
    }
  };

  const finishStroke = (): void => {
    if (session === undefined) return;
    const autoResult = autoTier === null ? undefined : session.autoApply(autoTier);
    session.endStroke();
    if (isWrongPin(cursor.row, cursor.column)) {
      setWarning('That pin is not in the solution.');
    } else if (session.solved) {
      setNotice('Solved.');
    } else if (session.conflicts.length > 0) {
      setNotice(`Conflict: ${conflictSummary(session.conflicts)}.`);
    } else if (autoResult?.autoStatus === 'contradiction') {
      setNotice('Auto-apply reached a contradiction.');
    } else if (autoResult !== undefined && autoResult.autoSteps.length > 0) {
      setNotice(
        `Auto-applied ${autoResult.autoSteps.length} step${autoResult.autoSteps.length === 1 ? '' : 's'}.`,
      );
    }
    updateBoardAfterMove();
  };

  const moveCursor = (rowDelta: number, columnDelta: number): void => {
    if (session === undefined) return;
    document.body.classList.remove(CURSOR_HIDDEN_CLASS);
    const size = session.level.puzzle.size;
    cursor = {
      row: Math.max(0, Math.min(size - 1, cursor.row + rowDelta)),
      column: Math.max(0, Math.min(size - 1, cursor.column + columnDelta)),
    };
    if (spaceHeld) {
      paintAt(cursor.row, cursor.column);
    } else {
      render(true);
    }
  };

  const setDefaultMode = (mode: ActionMode): void => {
    defaultMode = mode;
    session?.setMode(mode);
    render(false);
  };

  const showHint = (): void => {
    if (session === undefined) return;
    if (hintStep !== null) {
      applyCurrentHint();
      return;
    }
    const next = findNextStep(session.level.puzzle, session.state);
    clearTransient();
    if (next.kind === 'step') {
      hintStep = next.step;
      setNotice(`${next.step.explanation} Tap Hint again to apply.`);
      const target = next.step.placements[0] ?? next.step.crossings[0];
      if (target !== undefined) cursor = target;
      render(true);
    } else if (next.kind === 'solved') {
      setNotice('Already solved.');
      render(false);
    } else if (next.kind === 'contradiction') {
      setError(next.issues.map((issue) => issue.message).join('; '));
      render(false);
    } else {
      setNotice('No hint is available at the current search budget.');
      render(false);
    }
  };

  const applyCurrentHint = (): void => {
    if (session === undefined || hintStep === null) return;
    const step = hintStep;
    try {
      const result = session.applyHintWithAuto(step, autoTier);
      clearTransient();
      if (result.changed && !session.solved && session.conflicts.length === 0) {
        const autoSuffix =
          result.autoSteps.length > 0
            ? ` Auto-applied ${result.autoSteps.length} step${result.autoSteps.length === 1 ? '' : 's'}.`
            : '';
        setNotice(`Applied ${step.technique} · ${step.name}.${autoSuffix}`);
      }
      const target =
        step.crossings[step.crossings.length - 1] ?? step.placements[step.placements.length - 1];
      if (target !== undefined) cursor = target;
      render(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
      render(false);
    }
  };

  const undo = (): void => {
    if (session?.undo() === true) {
      clearTransient();
      render(true);
    }
  };

  const redo = (): void => {
    if (session?.redo() === true) {
      clearTransient();
      render(true);
    }
  };

  const restart = (): void => {
    if (session === undefined) return;
    session.restart();
    cursor = { row: 0, column: 0 };
    clearTransient();
    overlay = { kind: 'none' };
    setNotice('Restarted.');
    render(true);
  };

  const applySolution = (solution: readonly number[] | undefined): void => {
    if (session === undefined) return;
    if (!session.showSolution(solution)) {
      setError('This level does not have a stored solution.');
      overlay = { kind: 'none' };
      render(false);
      return;
    }
    clearTransient();
    overlay = { kind: 'none' };
    setNotice('Solution shown.');
    render(true);
  };

  const showSolution = (): void => {
    if (session === undefined) return;
    if (solutionComputed) {
      applySolution(currentSolution);
      return;
    }
    overlay = { kind: 'none' };
    setNotice('Computing solution…');
    render(false);
    requestSolution((solution) => {
      applySolution(solution);
    });
  };

  const buildBundle = (): { level: string; save: SaveState; name?: string } | undefined => {
    if (session === undefined) return undefined;
    const level = session.level;
    const size = level.puzzle.size;
    const rows: string[] = [];
    for (let row = 0; row < size; row += 1) {
      let text = '';
      for (let column = 0; column < size; column += 1) {
        const status = session.state.cells[row * size + column] ?? 'unknown';
        text += status === 'pin' ? '*' : status === 'crossed' ? 'x' : '.';
      }
      rows.push(text);
    }
    const levelId = currentLevelId ?? level.puzzle.id ?? 'knotdoku-level';
    const save: SaveState = {
      format: 'knotdoku-save',
      version: 1,
      levelId,
      levelHash: hashLevel(level),
      size,
      cells: rows,
      selected: cursor,
      mode: defaultMode as SaveMode,
    };
    return {
      level: serializeLevel(level, levelId),
      save,
      ...(currentLevelName === undefined ? {} : { name: currentLevelName }),
    };
  };

  const autoSave = (): void => {
    if (session === undefined) return;
    const bundle = buildBundle();
    if (bundle === undefined) return;
    try {
      window.localStorage.setItem(
        AUTOSAVE_KEY,
        JSON.stringify({
          format: 'knotdoku-bundle',
          version: 1,
          ...bundle,
          savedAt: new Date().toISOString(),
        }),
      );
    } catch {
      // Storage can be unavailable; autosave is best-effort.
    }
  };

  const saveToDesktop = (fileName: string, text: string): void => {
    void (async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const saved = await invoke<boolean>('save_text_file', {
          defaultName: fileName,
          contents: text,
        });
        setNotice(saved ? 'Game saved.' : 'Save cancelled.');
        render(false);
      } catch (error) {
        setError(error instanceof Error ? error.message : String(error));
        render(false);
      }
    })();
  };

  const saveGame = (): void => {
    const bundle = buildBundle();
    if (bundle === undefined) return;
    const id = currentLevelId ?? 'knotdoku';
    const text = JSON.stringify({ format: 'knotdoku-bundle', version: 1, ...bundle }, null, 2);
    overlay = { kind: 'none' };
    const native = nativeBridge();
    if (native !== undefined) {
      native.saveText(`${id}.knotdoku.json`, text);
      render(false);
      return;
    }
    if (isTauri() && !isAndroidWebView()) {
      saveToDesktop(`${id}.knotdoku.json`, text);
      render(false);
      return;
    }
    if (isAndroidWebView()) {
      void copyText(text).then((copied) => {
        if (copied) {
          setNotice('Game bundle copied to clipboard.');
        } else {
          setError('Saving is not available on this device.');
        }
        render(false);
      });
      return;
    }
    const saved = downloadText(`${id}.knotdoku.json`, text, 'application/json');
    if (saved) {
      setNotice('Game saved.');
    } else {
      setError('Saving is not available in this browser.');
    }
    render(false);
  };

  const shareGame = (): void => {
    if (session === undefined) return;
    const text = serializeLevel(session.level, currentLevelId ?? session.level.puzzle.id);
    const native = nativeBridge();
    overlay = { kind: 'none' };
    if (native !== undefined) {
      native.shareText('Knotdoku', text);
      render(false);
      return;
    }
    const navigatorWithShare = navigator as Navigator & {
      share?: (data: { title?: string; text?: string }) => Promise<void>;
    };
    if (navigatorWithShare.share !== undefined) {
      void navigatorWithShare
        .share({ title: 'Knotdoku', text })
        .then(() => {
          setNotice('Shared.');
          render(false);
        })
        .catch(() => {
          void copyText(text).then((copied) => {
            if (copied) {
              setNotice('Level copied to clipboard.');
            } else {
              setNotice('Share cancelled.');
            }
            render(false);
          });
        });
      return;
    }
    void copyText(text).then((copied) => {
      if (copied) {
        setNotice('Level copied to clipboard.');
      } else {
        setError('Sharing is not available in this browser.');
      }
      render(false);
    });
  };

  interface GenerationStartOptions {
    readonly seed?: number;
    readonly explicit?: boolean;
    readonly resume?: GenerationResume;
  }

  const startGeneration = (
    size: number,
    difficulty: Difficulty,
    options: GenerationStartOptions = {},
  ): void => {
    cancelledGeneration = undefined;
    const label = `${size}×${size} · ${capitalize(difficulty)}`;
    const handle = generateLevel({
      size,
      difficulty,
      ...(options.seed === undefined ? {} : { seed: options.seed }),
      ...(options.explicit === true ? { explicit: true } : {}),
      ...(options.resume === undefined ? {} : { resume: options.resume }),
      onProgress: (progress) => {
        if (generation?.handle !== handle) return;
        generation.attempt = progress.attempt;
        generation.elapsedMs = progress.elapsedMs;
        updateGenerationProgress();
      },
    });
    generation = { handle, label, size, difficulty, attempt: 0, elapsedMs: 0 };
    overlay = { kind: 'generating' };
    render(false);
    void handle.promise
      .then((result: GeneratedLevel) => {
        if (generation?.handle !== handle) return;
        generation = undefined;
        try {
          const level = parsePlayableLevel(result.text);
          loadLevelObject(level, level.puzzle.id, result.rating, `Generated ${label}`);
          overlay = { kind: 'none' };
          setNotice(`Generated ${label}.`);
          render(true);
        } catch (error) {
          overlay = { kind: 'none' };
          setError(error instanceof Error ? error.message : String(error));
          render(false);
        }
      })
      .catch((error: unknown) => {
        if (generation?.handle !== handle) return;
        generation = undefined;
        overlay = { kind: 'none' };
        setError(error instanceof Error ? error.message : String(error));
        render(false);
      });
  };

  const startCurrentGeneration = (): void => {
    if (session !== undefined) {
      const difficulty = difficultyKey(currentRating);
      if (difficulty !== null) {
        startGeneration(session.level.puzzle.size, difficulty);
        return;
      }
    }
    openOverlay({ kind: 'new-game' });
  };

  const cancelGeneration = (): void => {
    if (generation === undefined) return;
    cancelledGeneration = {
      size: generation.size,
      difficulty: generation.difficulty,
      resume: generation.handle.snapshot(),
    };
    generation.handle.cancel();
    generation = undefined;
    overlay = { kind: 'none' };
    setError('Generation cancelled.');
    render(false);
  };

  const updateGenerationProgress = (): void => {
    const element = root.querySelector<HTMLElement>('.generation-progress');
    if (element === null || generation === undefined) return;
    const seconds = Math.round(generation.elapsedMs / 1000);
    element.textContent =
      generation.attempt > 0 ? `Attempt ${generation.attempt} · ${seconds}s` : 'Starting…';
  };

  const ensureDownloadManifest = (): void => {
    if (downloadManifest !== undefined || downloadManifestLoading) return;
    downloadManifestLoading = true;
    void loadDownloadManifest().then((manifest) => {
      downloadManifest = manifest;
      downloadManifestLoading = false;
      if (overlay.kind === 'download') {
        render(false);
      }
    });
  };

  const openOverlay = (next: Overlay): void => {
    spaceHeld = false;
    overlay = next;
    if (next.kind === 'download') {
      ensureDownloadManifest();
    }
    render(false);
  };

  const closeOverlay = (): void => {
    if (overlay.kind === 'generating') {
      cancelGeneration();
      return;
    }
    overlay = { kind: 'none' };
    render(false);
  };

  const renderStatus = (): HTMLElement => {
    const status = createElement('div', 'status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    if (errorMessage !== null) {
      status.textContent = errorMessage;
      status.classList.add('error');
    } else if (session?.solved === true) {
      status.textContent = 'Solved.';
      status.classList.add('solved');
    } else if (warningMessage !== null) {
      status.textContent = warningMessage;
      status.classList.add('warning');
    } else if (wrongPinSet().size > 0) {
      const count = wrongPinSet().size;
      status.textContent = `Warning: ${count} pin${count === 1 ? '' : 's'} not in the solution.`;
      status.classList.add('warning');
    } else if (session !== undefined && session.conflicts.length > 0) {
      status.textContent = `Conflict: ${conflictSummary(session.conflicts)}.`;
      status.classList.add('conflict');
    } else if (noticeMessage !== null) {
      status.textContent = noticeMessage;
      status.classList.add('notice');
    } else if (session !== undefined) {
      status.textContent =
        currentLevelName ?? currentLevelId ?? session.level.puzzle.id ?? 'untitled';
    } else {
      status.textContent = 'No level loaded.';
      status.classList.add('error');
    }
    return status;
  };

  const renderHintDetail = (): HTMLElement => {
    const contradiction = hintStep?.contradiction;
    if (contradiction === undefined || session === undefined) {
      const detail = createElement('div', 'hint-detail');
      detail.hidden = true;
      return detail;
    }
    const currentPins = session.state.cells.filter((status) => status === 'pin').length;
    const trialPins = contradiction.state.cells.filter((status) => status === 'pin').length;
    const addedPins = trialPins - currentPins;
    const issueText = contradiction.issues.map((issue) => issue.message).join('; ');
    return createElement(
      'div',
      'hint-detail',
      `Trial adds ${addedPins} pin${addedPins === 1 ? '' : 's'} before the contradiction: ${issueText} (cyan = hypothesis, amber = forced pins, pink = contradiction)`,
    );
  };

  const renderAppBar = (): HTMLElement => {
    const appbar = createElement('header', 'appbar');
    const back = iconButton('back', 'Back', () => {
      if (overlay.kind !== 'none') {
        closeOverlay();
      } else {
        openOverlay({ kind: 'new-game' });
      }
    });
    const titleBlock = createElement('div', 'title-block');
    const size = session?.level.puzzle.size;
    const title = createElement('div', 'title', 'Knotdoku');
    const subtitle = createElement(
      'div',
      'subtitle',
      size === undefined
        ? 'Choose a game'
        : `${size}×${size} · ${friendlyDifficulty(currentRating)}`,
    );
    titleBlock.append(title, subtitle);
    const actions = createElement('div', 'app-actions');
    actions.append(
      iconButton('options', 'Game options', () => openOverlay({ kind: 'menu' })),
      iconButton('size', 'Size options', () => openOverlay({ kind: 'new-game' })),
      iconButton('help', 'How to play', () => openOverlay({ kind: 'help' })),
    );
    appbar.append(back, titleBlock, actions);
    return appbar;
  };

  const renderToolbar = (): HTMLElement => {
    const toolbar = createElement('footer', 'toolbar');
    const top = createElement('div', 'tool-row toolbar-top');
    const modeSwitch = createElement('div', 'mode-switch');
    modeSwitch.setAttribute('role', 'group');
    modeSwitch.setAttribute('aria-label', 'Default action');
    const pinSwitch = button(
      `switch-option${defaultMode === 'place' ? ' active' : ''}`,
      'Pin',
      () => setDefaultMode('place'),
      icon('pin'),
    );
    pinSwitch.setAttribute('aria-pressed', String(defaultMode === 'place'));
    const crossSwitch = button(
      `switch-option${defaultMode === 'cross' ? ' active' : ''}`,
      'Cross',
      () => setDefaultMode('cross'),
      icon('cross'),
    );
    crossSwitch.setAttribute('aria-pressed', String(defaultMode === 'cross'));
    modeSwitch.append(pinSwitch, crossSwitch);

    const shortcuts = createElement('div', 'tool-group shortcut-group');
    shortcuts.append(
      button('tool', 'Place pin', () => paintAt(cursor.row, cursor.column, 'place'), icon('pin')),
      button('tool', 'Move up', () => moveCursor(-1, 0), icon('up')),
      button('tool', 'Cross out', () => paintAt(cursor.row, cursor.column, 'cross'), icon('cross')),
    );
    top.append(modeSwitch, shortcuts);

    const bottom = createElement('div', 'tool-row toolbar-bottom');
    const left = createElement('div', 'tool-group');
    const hint = button('tool', 'Hint', showHint, icon('hint'));
    const undoButton = button('tool', 'Undo', undo, icon('undo'));
    undoButton.disabled = session?.canUndo !== true;
    const redoButton = button('tool', 'Redo', redo, icon('redo'));
    redoButton.disabled = session?.canRedo !== true;
    left.append(hint, undoButton, redoButton);

    const dpad = createElement('div', 'tool-group dpad');
    dpad.append(
      button('tool', 'Move left', () => moveCursor(0, -1), icon('left')),
      button('tool', 'Move down', () => moveCursor(1, 0), icon('down')),
      button('tool', 'Move right', () => moveCursor(0, 1), icon('right')),
    );
    bottom.append(left, dpad);

    toolbar.append(top, bottom);
    return toolbar;
  };

  const updateStatusRow = (): void => {
    const previous = root.querySelector('.status-row');
    if (previous === null) return;
    const row = createElement('div', 'status-row');
    row.append(renderStatus(), renderHintDetail());
    previous.replaceWith(row);
  };

  const updateToolbarState = (): void => {
    const undoButton = root.querySelector<HTMLButtonElement>('button[aria-label="Undo"]');
    if (undoButton !== null) undoButton.disabled = session?.canUndo !== true;
    const redoButton = root.querySelector<HTMLButtonElement>('button[aria-label="Redo"]');
    if (redoButton !== null) redoButton.disabled = session?.canRedo !== true;
  };

  const triggerCelebration = (): void => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true) return;
    const board = root.querySelector<HTMLElement>('.board');
    if (board === null || session === undefined) return;
    const size = session.level.puzzle.size;
    const rect = board.getBoundingClientRect();
    for (const old of document.querySelectorAll('.solve-celebration')) {
      old.remove();
    }
    const layer = createElement('div', 'solve-celebration');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.left = `${rect.left + 2}px`;
    layer.style.top = `${rect.top + 2}px`;
    layer.style.width = `${Math.max(0, rect.width - 4)}px`;
    layer.style.height = `${Math.max(0, rect.height - 4)}px`;
    layer.style.gridTemplateColumns = `repeat(${size}, minmax(0, 1fr))`;
    layer.style.gridTemplateRows = `repeat(${size}, minmax(0, 1fr))`;
    const center = (size - 1) / 2;
    let maxDelay = 0;
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        const cell = createElement('span', 'solve-celebration-cell');
        const delay = Math.round(Math.hypot(row - center, column - center) * 90);
        maxDelay = Math.max(maxDelay, delay);
        cell.style.setProperty('--solve-delay', `${delay}ms`);
        layer.append(cell);
      }
    }
    document.body.append(layer);
    window.setTimeout(() => layer.remove(), maxDelay + 900);
  };

  const syncCelebration = (): void => {
    const solved = session?.solved === true;
    if (solved && !wasSolved) {
      triggerCelebration();
    }
    wasSolved = solved;
  };

  const updateBoardAfterMove = (): void => {
    if (session === undefined) return;
    if (renderedBoard === undefined) {
      render(true);
      return;
    }
    renderedBoard.update({
      state: session.state,
      cursor,
      conflicts: session.conflicts,
      wrongPinCells: wrongPinSet(),
    });
    updateStatusRow();
    updateToolbarState();
    syncCelebration();
    autoSave();
  };

  const renderMain = (): HTMLElement => {
    const main = createElement('main', 'board-area');
    if (session !== undefined) {
      renderedBoard = createBoard({
        level: session.level,
        state: session.state,
        cursor,
        conflicts: session.conflicts,
        hintStep,
        wrongPinCells: wrongPinSet(),
        colorblind,
        onApply: applyAt,
        onMove: moveCursor,
        onFocus: (row, column) => {
          cursor = { row, column };
        },
        onGesture: () => {
          lastGestureAt = Date.now();
        },
        onDragStart: () => {
          session?.beginStroke();
          clearTransient();
          root.querySelector('.ghost-board')?.remove();
        },
        onDragPaint: (row, column) => {
          paintStrokeAt(row, column);
        },
        onDragEnd: () => {
          finishStroke();
        },
        onBoardPointerDown: () => {
          document.body.classList.add(CURSOR_HIDDEN_CLASS);
        },
      });
      main.append(renderedBoard.element);
    } else {
      main.append(createElement('p', 'empty-state', 'No level loaded. Choose a game.'));
    }
    const status = renderStatus();
    const detail = renderHintDetail();
    const statusRow = createElement('div', 'status-row');
    statusRow.append(status, detail);
    main.append(statusRow);
    return main;
  };

  const menuItem = (name: IconName, label: string, action: () => void): HTMLButtonElement => {
    const content = createElement('span', 'menu-item-content');
    content.append(icon(name), createElement('span', undefined, label));
    return button('menu-item', label, action, content);
  };

  const renderMenu = (): HTMLElement => {
    const overlayRoot = createElement('div', 'overlay');
    overlayRoot.dataset['overlay'] = 'menu';
    const scrim = createElement('div', 'scrim');
    scrim.addEventListener('click', closeOverlay);
    const drawer = createElement('aside', 'drawer');
    const header = createElement('div', 'drawer-header');
    header.append(createElement('span', 'drawer-title', 'Knotdoku'));
    header.append(iconButton('close', 'Close menu', closeOverlay));
    const list = createElement('div', 'menu-list');
    list.append(
      menuItem('newGame', 'New game', startCurrentGeneration),
      menuItem('restart', 'Restart', () => {
        overlay = { kind: 'none' };
        restart();
      }),
      menuItem('solution', 'Show solution', () =>
        openOverlay({
          kind: 'confirm',
          title: 'Show solution?',
          message: 'This fills the board with the solution. You can undo it.',
          confirmLabel: 'Show',
          action: showSolution,
        }),
      ),
      menuItem('load', 'Load…', () => openOverlay({ kind: 'load' })),
      menuItem('save', 'Save…', saveGame),
      menuItem('share', 'Share…', shareGame),
    );
    if (!isTauri() && nativeBridge() === undefined) {
      list.append(menuItem('download', 'Download…', () => openOverlay({ kind: 'download' })));
    }
    list.append(
      menuItem('settings', 'Settings', () => openOverlay({ kind: 'settings' })),
      menuItem('help', 'How to play', () => openOverlay({ kind: 'help' })),
    );
    drawer.append(header, list);
    overlayRoot.append(scrim, drawer);
    return overlayRoot;
  };

  const sheetHeader = (title: string): HTMLElement => {
    const header = createElement('header', 'sheet-header');
    header.append(
      createElement('h2', undefined, title),
      iconButton('close', 'Close', closeOverlay),
    );
    return header;
  };

  const renderNewGame = (): HTMLElement => {
    const overlayRoot = createElement('div', 'overlay');
    overlayRoot.dataset['overlay'] = 'new-game';
    const scrim = createElement('div', 'scrim');
    scrim.addEventListener('click', closeOverlay);
    const sheet = createElement('section', 'sheet');
    sheet.append(sheetHeader('New game'));
    const body = createElement('div', 'sheet-body');

    body.append(
      createElement(
        'p',
        'sheet-note',
        'Easy D0–D2 · Tricky D3–D4 · Hard D5–D6 · Expert D7+. Sizes 11+ are experimental and may take a long time; generation continues until found or cancelled.',
      ),
    );

    if (cancelledGeneration !== undefined) {
      const cancelled = cancelledGeneration;
      const continueRow = createElement('button', 'preset-row continue-row');
      continueRow.type = 'button';
      continueRow.append(
        createElement('span', 'preset-size', 'Continue'),
        createElement(
          'span',
          'preset-difficulty',
          `${cancelled.size}×${cancelled.size} · ${capitalize(cancelled.difficulty)}`,
        ),
        createElement('span', 'preset-chevron', '▶'),
      );
      continueRow.setAttribute(
        'aria-label',
        `Continue cancelled ${cancelled.size} by ${cancelled.size} ${cancelled.difficulty} generation`,
      );
      continueRow.addEventListener('click', () =>
        startGeneration(cancelled.size, cancelled.difficulty, { resume: cancelled.resume }),
      );
      body.append(continueRow);
    }

    const currentSize = session?.level.puzzle.size;
    const currentDifficulty = difficultyKey(currentRating);
    const defaultSize = Math.max(5, currentSize ?? 9);
    const defaultDifficulty: Difficulty = currentDifficulty ?? 'tricky';

    const currentIsPreset =
      currentSize !== undefined &&
      currentDifficulty !== null &&
      PRESETS.some(
        (preset) => preset.size === currentSize && preset.difficulty === currentDifficulty,
      );
    const presetList = createElement('div', 'preset-list');
    if (currentSize !== undefined && currentDifficulty !== null && !currentIsPreset) {
      const currentRow = createElement('button', 'preset-row current');
      currentRow.type = 'button';
      currentRow.append(
        createElement('span', 'preset-size', `${currentSize}×${currentSize}`),
        createElement('span', 'preset-difficulty', friendlyDifficulty(currentRating)),
        createElement('span', 'preset-chevron', '↻'),
      );
      currentRow.setAttribute(
        'aria-label',
        `New ${currentSize} by ${currentSize} ${currentDifficulty} level`,
      );
      currentRow.addEventListener('click', () => startGeneration(currentSize, currentDifficulty));
      presetList.append(currentRow);
    }
    for (const preset of PRESETS) {
      const row = createElement('button', 'preset-row');
      row.type = 'button';
      const active = preset.size === currentSize && preset.difficulty === currentDifficulty;
      if (active) {
        row.classList.add('active');
        row.setAttribute('aria-current', 'true');
      }
      const label = createElement('span', 'preset-size', `${preset.size}×${preset.size}`);
      const difficulty = createElement('span', 'preset-difficulty', capitalize(preset.difficulty));
      const chevron = createElement('span', 'preset-chevron', active ? '✓' : '›');
      row.append(label, difficulty, chevron);
      row.addEventListener('click', () => startGeneration(preset.size, preset.difficulty));
      presetList.append(row);
    }
    body.append(presetList);

    const custom = createElement('div', 'custom-block');
    custom.append(createElement('h3', undefined, 'Custom'));
    const form = createElement('div', 'custom-form');
    const sizeRow = createElement('div', 'form-row');
    sizeRow.append(createElement('label', undefined, 'Size'));
    const size = createElement('input');
    size.type = 'number';
    size.min = '5';
    size.step = '1';
    size.value = String(defaultSize);
    size.setAttribute('aria-label', 'Size');
    sizeRow.append(size);

    const difficultyRow = createElement('div', 'form-row');
    difficultyRow.append(createElement('label', undefined, 'Difficulty'));
    const difficulty = createElement('select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const value of ['easy', 'tricky', 'hard', 'expert'] as Difficulty[]) {
      const option = createElement('option', undefined, capitalize(value));
      option.value = value;
      difficulty.append(option);
    }
    difficulty.value = defaultDifficulty;
    difficultyRow.append(difficulty);

    const seedRow = createElement('div', 'form-row');
    seedRow.append(createElement('label', undefined, 'Seed'));
    const seed = createElement('input');
    seed.type = 'number';
    seed.placeholder = 'random';
    seed.setAttribute('aria-label', 'Seed');
    seedRow.append(seed);

    const formError = createElement('p', 'sheet-note form-error');
    formError.setAttribute('role', 'alert');
    formError.hidden = true;
    size.addEventListener('input', () => {
      formError.hidden = true;
      formError.textContent = '';
    });

    const generate = createElement('button', 'primary-button', 'Generate');
    generate.type = 'button';
    generate.addEventListener('click', () => {
      const sizeValue = Number(size.value);
      if (!Number.isSafeInteger(sizeValue) || sizeValue < 5) {
        formError.textContent = 'Size must be a whole number of at least 5.';
        formError.hidden = false;
        size.focus();
        return;
      }
      const seedValue = seed.value.trim() === '' ? undefined : Number(seed.value);
      startGeneration(
        sizeValue,
        difficulty.value as Difficulty,
        seedValue !== undefined && Number.isFinite(seedValue)
          ? { seed: seedValue, explicit: true }
          : {},
      );
    });

    form.append(sizeRow, difficultyRow, seedRow, formError, generate);
    custom.append(form);
    body.append(custom);
    sheet.append(body);
    overlayRoot.append(scrim, sheet);
    return overlayRoot;
  };

  const renderLoad = (): HTMLElement => {
    const overlayRoot = createElement('div', 'overlay');
    overlayRoot.dataset['overlay'] = 'load';
    const scrim = createElement('div', 'scrim');
    scrim.addEventListener('click', closeOverlay);
    const sheet = createElement('section', 'sheet');
    sheet.append(sheetHeader('Load'));
    const body = createElement('div', 'sheet-body');

    const select = createElement('select');
    select.setAttribute('aria-label', 'Level');
    for (const info of bundledInfos) {
      const option = createElement(
        'option',
        undefined,
        `${info.bundled.name}${info.rating === undefined ? '' : ` · ${friendlyDifficulty(info.rating)}`}`,
      );
      option.value = info.bundled.id;
      select.append(option);
    }
    select.value = currentLevelId ?? bundledInfos[0]?.bundled.id ?? '';
    select.addEventListener('change', () => {
      const info = bundledInfos.find((candidate) => candidate.bundled.id === select.value);
      if (info !== undefined) loadBundled(info);
    });
    body.append(select);

    const list = createElement('div', 'level-list');
    for (const info of bundledInfos) {
      const row = createElement('button', 'level-row');
      row.type = 'button';
      const name = createElement('span', 'level-name', info.bundled.name);
      const difficulty = createElement(
        'span',
        'level-difficulty',
        info.rating === undefined ? 'Unknown' : friendlyDifficulty(info.rating),
      );
      row.append(name, difficulty);
      row.addEventListener('click', () => loadBundled(info));
      list.append(row);
    }
    body.append(list);

    const native = nativeBridge();
    if (native !== undefined) {
      const openButton = createElement('button', 'file-button', 'Open .kdoku or saved game');
      openButton.addEventListener('click', () => {
        overlay = { kind: 'none' };
        render(false);
        native.openText();
      });
      body.append(openButton);
    }
    if (isAndroidWebView()) {
      const pasteButton = createElement('button', 'file-button', 'Paste level or saved game');
      pasteButton.addEventListener('click', () => {
        void readClipboardText().then((text) => {
          if (text === undefined) {
            setError('The clipboard is empty or unavailable.');
            render(false);
            return;
          }
          loadFromText(text);
        });
      });
      body.append(pasteButton);
    } else if (native === undefined) {
      const fileLabel = createElement('label', 'file-button', 'Open .kdoku or saved game');
      const fileInput = createElement('input');
      fileInput.type = 'file';
      fileInput.accept = '.kdoku,.json,text/plain,application/json';
      fileInput.className = 'visually-hidden';
      fileInput.addEventListener('change', () => {
        const file = fileInput.files?.[0];
        if (file === undefined) return;
        void file
          .text()
          .then((text) => loadFromText(text, file.name))
          .catch((error: unknown) => {
            setError(error instanceof Error ? error.message : String(error));
            render(false);
          });
        fileInput.value = '';
      });
      fileLabel.append(fileInput);
      body.append(fileLabel);
    }
    sheet.append(body);
    overlayRoot.append(scrim, sheet);
    return overlayRoot;
  };

  const renderSettings = (): HTMLElement => {
    const overlayRoot = createElement('div', 'overlay');
    overlayRoot.dataset['overlay'] = 'settings';
    const scrim = createElement('div', 'scrim');
    scrim.addEventListener('click', closeOverlay);
    const sheet = createElement('section', 'sheet');
    sheet.append(sheetHeader('Settings'));
    const body = createElement('div', 'sheet-body');

    const label = createElement(
      'label',
      'settings-label',
      'Auto-apply on new puzzles and after each move',
    );
    const select = createElement('select');
    select.setAttribute('aria-label', 'Auto-apply rules');
    for (const option of AUTO_OPTIONS) {
      const element = createElement('option', undefined, option.label);
      element.value = option.value;
      select.append(element);
    }
    select.value = autoValue(autoTier);
    select.addEventListener('change', () => {
      autoTier = parseAutoTier(select.value);
      storeAutoTier(autoTier);
      if (session !== undefined && autoTier !== null) {
        const result = session.autoApply(autoTier);
        if (!session.solved && session.conflicts.length === 0) {
          if (result.autoStatus === 'contradiction') {
            setNotice('Auto-apply reached a contradiction.');
          } else if (result.autoSteps.length > 0) {
            setNotice(
              `Auto-applied ${result.autoSteps.length} step${result.autoSteps.length === 1 ? '' : 's'}.`,
            );
          } else {
            setNotice(`Auto D${autoTier}: no deductions.`);
          }
        }
      } else {
        setNotice(autoTier === null ? 'Auto-apply off.' : `Auto-apply through D${autoTier}.`);
      }
      render(false);
    });
    const crossingsRow = createElement('label', 'toggle-row');
    const crossings = createElement('input');
    crossings.type = 'checkbox';
    crossings.checked = autoCrossingsOnly;
    crossings.setAttribute('aria-label', 'Auto-apply crossings only');
    crossings.addEventListener('change', () => {
      autoCrossingsOnly = crossings.checked;
      storeAutoCrossingsOnly(autoCrossingsOnly);
      session?.setCrossingsOnlyAuto(autoCrossingsOnly);
      if (session !== undefined && autoTier !== null) {
        const result = session.autoApply(autoTier);
        if (!session.solved && session.conflicts.length === 0) {
          if (result.autoSteps.length > 0) {
            setNotice(
              `Auto-applied ${result.autoSteps.length} crossing step${result.autoSteps.length === 1 ? '' : 's'}.`,
            );
          } else {
            setNotice('Auto-apply: no crossings to apply.');
          }
        }
      }
      render(false);
    });
    crossingsRow.append(
      crossings,
      createElement('span', undefined, 'Auto-apply crossings only (never place pins)'),
    );

    const checkRow = createElement('label', 'toggle-row');
    const check = createElement('input');
    check.type = 'checkbox';
    check.checked = checkPins;
    check.setAttribute('aria-label', 'Flag wrong pins immediately');
    check.addEventListener('change', () => {
      checkPins = check.checked;
      storeCheckPins(checkPins);
      render(false);
    });
    checkRow.append(check, createElement('span', undefined, 'Flag wrong pins immediately'));

    const colorRow = createElement('label', 'toggle-row');
    const colorCheck = createElement('input');
    colorCheck.type = 'checkbox';
    colorCheck.checked = colorblind;
    colorCheck.setAttribute('aria-label', 'Colorblind patterns and region labels');
    colorCheck.addEventListener('change', () => {
      colorblind = colorCheck.checked;
      storeColorblind(colorblind);
      render(false);
    });
    colorRow.append(
      colorCheck,
      createElement('span', undefined, 'Colorblind patterns and region labels'),
    );

    body.append(
      label,
      select,
      crossingsRow,
      createElement(
        'p',
        'sheet-note',
        'Crossings-only never places pins. Forced pins are left for you, while crossing rules that follow from the board still apply.',
      ),
      createElement(
        'p',
        'sheet-note',
        'D0/trivial only is recommended. Higher tiers can reveal more of the puzzle than you may want.',
      ),
      checkRow,
      createElement(
        'p',
        'sheet-note',
        'Off by default. Wrong pins are checked against the stored or computed solution.',
      ),
      colorRow,
      createElement(
        'p',
        'sheet-note',
        'Adds a motif and a region letter to every cell. Up to 16 regions get distinct motifs; letters keep regions identifiable beyond that.',
      ),
    );
    sheet.append(body);
    overlayRoot.append(scrim, sheet);
    return overlayRoot;
  };

  const renderHelp = (): HTMLElement => {
    const overlayRoot = createElement('div', 'overlay');
    overlayRoot.dataset['overlay'] = 'help';
    const scrim = createElement('div', 'scrim');
    scrim.addEventListener('click', closeOverlay);
    const sheet = createElement('section', 'sheet');
    sheet.append(sheetHeader('How to play'));
    const body = createElement('div', 'sheet-body help-body');
    const controls = isTouchDevice()
      ? `
        <p>Tap a cell to apply the switch's action. Long-press a cell for the other action. Drag across the board to paint the current tool along your finger; existing pins and crosses are left untouched, and one drag undoes as a single step.</p>
        <p>Use the switch for the default action, the two shortcuts beside the up arrow to place a pin or cross at the cursor, and the D-pad to move.</p>
      `
      : `
        <p>Click a cell to apply the switch's action. Right-click for the other action. Arrow keys or the D-pad move the cursor. <strong>M</strong> swaps pin and cross (or use <strong>1</strong>/<strong>2</strong>).</p>
        <p>Hold <strong>Space</strong> while moving with the arrow keys to paint a line. Enter applies at the cursor. The shortcuts beside the up arrow place a pin or cross at the cursor.</p>
      `;
    body.innerHTML = `
      <h3>Goal</h3>
      <p>Place exactly one pin in every row, every column, and every coloured region. Pins may not touch, including diagonally.</p>
      <h3>Controls</h3>
      ${controls}
      <h3>New games</h3>
      <p>New game from the menu reuses the current size and difficulty. Use the size icon in the top bar to choose a preset or a custom setup.</p>
      <h3>Hints</h3>
      <p>Hint previews the next deduction. Press Hint again to apply it. For contradiction hints, the ghost overlay shows the trial pins: cyan is the hypothesis, amber is forced, pink marks the contradiction.</p>
      <h3>Wrong-pin checking</h3>
      <p>Off by default. Enable “Flag wrong pins immediately” in Settings to outline pins that do not match the stored or computed solution.</p>
      <h3>Colourblind mode</h3>
      <p>Settings → Colourblind patterns and region labels adds a distinct motif plus a letter to each region. The first 16 regions get unique motifs; letters A–Z keep regions identifiable beyond that.</p>
      <h3>Auto-apply</h3>
      <p>Auto-apply is off by default. When enabled it runs once on a newly loaded puzzle and then after each move. D0/trivial is the recommended setting; higher tiers may reveal too much. The crossings-only option never places pins: when a pin is forced it leaves it for you and keeps applying the crossings that do not depend on it. Undo reverts the move and the whole auto-applied batch together.</p>
      <h3>Saving and sharing</h3>
      <p>Save downloads a game bundle; Load opens a .kdoku level or a saved bundle. Share sends the level text. In the Android app, Save and Load use the system file picker, Share opens the share sheet, and clipboard paste is also available.</p>
      <h3>Install and offline play</h3>
      <p>In a web browser, use your browser’s install or Add to Home Screen option to keep Knotdoku handy and play offline. Desktop apps are available from the Download menu where offered.</p>
    `;
    sheet.append(body);
    overlayRoot.append(scrim, sheet);
    return overlayRoot;
  };

  const renderConfirm = (state: Extract<Overlay, { kind: 'confirm' }>): HTMLElement => {
    const overlayRoot = createElement('div', 'overlay');
    overlayRoot.dataset['overlay'] = 'confirm';
    const scrim = createElement('div', 'scrim');
    scrim.addEventListener('click', closeOverlay);
    const dialog = createElement('section', 'dialog');
    dialog.append(
      createElement('h2', undefined, state.title),
      createElement('p', undefined, state.message),
    );
    const actions = createElement('div', 'dialog-actions');
    const cancel = button('secondary-button', 'Cancel', closeOverlay, 'Cancel');
    const confirm = button(
      'primary-button',
      state.confirmLabel,
      () => {
        overlay = { kind: 'none' };
        state.action();
      },
      state.confirmLabel,
    );
    actions.append(cancel, confirm);
    dialog.append(actions);
    overlayRoot.append(scrim, dialog);
    return overlayRoot;
  };

  const renderGenerating = (): HTMLElement => {
    const overlayRoot = createElement('div', 'overlay');
    overlayRoot.dataset['overlay'] = 'generating';
    const scrim = createElement('div', 'scrim');
    const dialog = createElement('section', 'dialog generation-dialog');
    const spinner = createElement('div', 'spinner');
    spinner.setAttribute('aria-hidden', 'true');
    const title = createElement(
      'h2',
      undefined,
      generation === undefined ? 'Generating…' : `Generating ${generation.label}…`,
    );
    const progress = createElement(
      'p',
      'generation-progress',
      generation === undefined || generation.attempt === 0
        ? 'Starting…'
        : `Attempt ${generation.attempt} · ${Math.round(generation.elapsedMs / 1000)}s`,
    );
    const note = createElement(
      'p',
      'sheet-note',
      generation !== undefined && generation.size >= 11
        ? 'Experimental size. You can cancel at any time.'
        : 'You can cancel at any time.',
    );
    const cancel = button('secondary-button', 'Cancel generation', cancelGeneration, 'Cancel');
    dialog.append(spinner, title, progress, note, cancel);
    overlayRoot.append(scrim, dialog);
    return overlayRoot;
  };

  const renderDownload = (): HTMLElement => {
    const overlayRoot = createElement('div', 'overlay');
    overlayRoot.dataset['overlay'] = 'download';
    const scrim = createElement('div', 'scrim');
    scrim.addEventListener('click', closeOverlay);
    const sheet = createElement('section', 'sheet download-sheet');
    sheet.append(sheetHeader('Download Knotdoku'));
    const body = createElement('div', 'sheet-body');
    const externalLink = (className: string, url: string, label: string): HTMLAnchorElement => {
      const anchor = createElement('a', className, label);
      anchor.href = url;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      return anchor;
    };

    if (downloadManifest === undefined) {
      body.append(createElement('p', 'sheet-note', 'Checking the latest release…'));
    } else {
      const manifest = downloadManifest;
      const detected = detectClientPlatform();
      const recommended = selectRecommendedAsset(manifest, detected);
      if (manifest.version !== null) {
        body.append(
          createElement(
            'p',
            'sheet-note download-version',
            `Latest release: v${manifest.version}${manifest.prerelease ? ' (pre-release)' : ''}`,
          ),
        );
      }

      if (detected.platform === 'ios') {
        body.append(
          createElement(
            'p',
            'download-note',
            'On iPhone and iPad, add Knotdoku to your Home Screen from Safari’s Share menu to play offline. No download is needed.',
          ),
        );
      } else if (detected.platform === 'macos' && recommended === undefined) {
        body.append(
          createElement(
            'p',
            'download-note',
            'A macOS build is not available yet. You can keep using this web version or choose another platform below.',
          ),
        );
      }

      if (recommended !== undefined) {
        body.append(
          externalLink(
            'primary-button download-primary',
            recommended.url,
            `Download for ${platformLabel(detected.platform)}`,
          ),
        );
        body.append(
          createElement(
            'p',
            'sheet-note download-detail',
            `${recommended.label}${manifest.version === null ? '' : ` · v${manifest.version}`}`,
          ),
        );
      } else if (detected.platform !== 'ios' && manifest.assets.length === 0) {
        body.append(
          createElement(
            'p',
            'sheet-note',
            'No downloadable release is available yet. Check GitHub releases for updates.',
          ),
        );
      } else if (detected.platform !== 'ios' && detected.platform !== 'macos') {
        body.append(
          createElement('p', 'sheet-note', 'Choose the download matching your platform below.'),
        );
      }

      if (manifest.assets.length > 0) {
        const more = button('secondary-button download-more', 'More platforms…', () => undefined);
        const assetList = createElement('div', 'download-list');
        assetList.hidden = true;
        for (const asset of sortAssetsForDisplay(manifest.assets)) {
          const option = externalLink('download-option', asset.url, '');
          option.append(
            createElement('span', 'download-option-label', asset.label),
            createElement('span', 'download-option-name', asset.name),
          );
          assetList.append(option);
        }
        more.setAttribute('aria-expanded', 'false');
        more.addEventListener('click', () => {
          assetList.hidden = !assetList.hidden;
          more.textContent = assetList.hidden ? 'More platforms…' : 'Hide platforms';
          more.setAttribute('aria-expanded', String(!assetList.hidden));
        });
        body.append(more, assetList);
      }

      const footer = createElement('div', 'download-footer');
      const releaseUrl = manifest.releaseUrl || DEFAULT_RELEASES_URL;
      footer.append(externalLink('download-footer-link', releaseUrl, 'All releases on GitHub'));
      if (manifest.checksumsUrl !== undefined) {
        footer.append(
          externalLink('download-footer-link', manifest.checksumsUrl, 'SHA-256 checksums'),
        );
      }
      body.append(footer);
    }

    sheet.append(body);
    overlayRoot.append(scrim, sheet);
    return overlayRoot;
  };

  const renderOverlay = (): HTMLElement | null => {
    switch (overlay.kind) {
      case 'none':
        return null;
      case 'menu':
        return renderMenu();
      case 'new-game':
        return renderNewGame();
      case 'load':
        return renderLoad();
      case 'settings':
        return renderSettings();
      case 'help':
        return renderHelp();
      case 'download':
        return renderDownload();
      case 'confirm':
        return renderConfirm(overlay);
      case 'generating':
        return renderGenerating();
    }
  };

  const render = (focusBoard: boolean): void => {
    const app = createElement('div', 'app');
    app.append(renderAppBar(), renderMain(), renderToolbar());
    const overlayElement = renderOverlay();
    if (overlayElement !== null) app.append(overlayElement);
    root.replaceChildren(app);
    syncCelebration();

    if (overlayElement !== null) {
      const focusable = overlayElement.querySelector<HTMLElement>(
        'button, select, input, a[href], [tabindex="0"]',
      );
      focusable?.focus();
    } else if (focusBoard) {
      renderedBoard?.focus();
    }
    if (overlay.kind === 'generating') {
      updateGenerationProgress();
    }
    if (session !== undefined) {
      autoSave();
    }
  };

  const tryRestoreAutosave = (): boolean => {
    try {
      const text = window.localStorage.getItem(AUTOSAVE_KEY);
      if (text === null) return false;
      const before = session;
      loadFromText(text);
      if (session !== undefined && session !== before) {
        return true;
      }
      window.localStorage.removeItem(AUTOSAVE_KEY);
      return false;
    } catch {
      return false;
    }
  };

  document.body.classList.toggle(CURSOR_HIDDEN_CLASS, isCoarsePointer());

  placeInitialLevel: {
    if (tryRestoreAutosave()) {
      break placeInitialLevel;
    }
    const initial =
      bundledInfos.find((info) => info.bundled.id === options.initialLevelId) ?? bundledInfos[0];
    if (initial === undefined) {
      setError('No bundled levels are available.');
      render(false);
      break placeInitialLevel;
    }
    loadLevelObject(initial.level, initial.bundled.id, initial.rating, initial.bundled.name);
    render(false);
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (overlay.kind !== 'none') {
        event.preventDefault();
        closeOverlay();
      }
      return;
    }
    if (overlay.kind !== 'none') return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest('.cell') === null &&
      target.closest(
        'button, a[href], input, select, textarea, [contenteditable="true"], [role="button"], [role="checkbox"], [role="combobox"], [role="menuitem"]',
      ) !== null
    ) {
      return;
    }
    if (session === undefined) return;
    const key = event.key;
    const lower = key.toLowerCase();

    if (event.ctrlKey || event.metaKey) {
      if (lower === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
      }
      return;
    }
    if (event.altKey) return;

    if (lower === 'm') {
      event.preventDefault();
      setDefaultMode(defaultMode === 'place' ? 'cross' : 'place');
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
    } else if (key === ' ') {
      event.preventDefault();
      spaceHeld = true;
      paintAt(cursor.row, cursor.column);
    } else if (key === 'Enter') {
      event.preventDefault();
      applyAt(cursor.row, cursor.column, false);
    } else if (lower === 'x' || key === 'Backspace') {
      event.preventDefault();
      applyAt(cursor.row, cursor.column, true);
    } else if (lower === 'u') {
      event.preventDefault();
      undo();
    } else if (lower === 'r') {
      event.preventDefault();
      restart();
    } else if (key === '1') {
      event.preventDefault();
      setDefaultMode('place');
    } else if (key === '2') {
      event.preventDefault();
      setDefaultMode('cross');
    } else if (lower === 'h') {
      event.preventDefault();
      showHint();
    }
  });

  window.knotdokuBackPressed = (): boolean => {
    if (overlay.kind !== 'none') {
      closeOverlay();
      return true;
    }
    return false;
  };

  window.knotdokuNativeSaveResult = (saved: boolean): void => {
    setNotice(saved ? 'Game saved.' : 'Save cancelled.');
    render(false);
  };

  window.knotdokuNativeSaveError = (message: string): void => {
    setError(message);
    render(false);
  };

  window.knotdokuNativeOpenResult = (text: string, name: string): void => {
    loadFromText(text, name);
  };

  window.knotdokuNativeOpenError = (message: string): void => {
    setError(message);
    render(false);
  };

  document.addEventListener('keyup', (event) => {
    if (event.key === ' ') {
      spaceHeld = false;
    }
  });

  window.addEventListener('blur', () => {
    spaceHeld = false;
  });
}
