// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountApp as mountAppImpl } from '../../src/ui/app';
import { bundledLevels } from '../../src/data/bundledLevels';
import { parseLevel } from '../../src/core/level';
import { GameSession } from '../../src/ui/session';
import { createEmptyState } from '../../src/core/model';
import { solve } from '../../src/core/solver';
import type { Step } from '../../src/core/solver';

function mountApp(
  root: HTMLElement,
  levels: Parameters<typeof mountAppImpl>[1],
  options: NonNullable<Parameters<typeof mountAppImpl>[2]> = {},
): void {
  mountAppImpl(root, levels, { startScreen: 'game', ...options });
}

const exampleText = readFileSync('levels/example-5.kdoku', 'utf8');
const d6FixtureText = readFileSync('tests/fixtures/generated-d6-8.kdoku', 'utf8');

function cellAt(root: HTMLElement, row: number, column: number): HTMLButtonElement {
  const cell = root.querySelector<HTMLButtonElement>(
    `button.cell[data-row="${row}"][data-column="${column}"]`,
  );
  if (cell === null) {
    throw new Error(`cell (${row}, ${column}) not found`);
  }
  return cell;
}

function buttonByLabel(root: HTMLElement, label: string): HTMLButtonElement {
  const button = root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (button === null) {
    throw new Error(`button '${label}' not found`);
  }
  return button;
}

function buttonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button')];
  const button = buttons.find((candidate) => candidate.textContent === text);
  if (button === undefined) {
    throw new Error(`button '${text}' not found`);
  }
  return button;
}

class FakeWorker {
  static instances: FakeWorker[] = [];
  static requests: unknown[] = [];
  terminated = false;
  private listeners = new Map<string, ((event: unknown) => void)[]>();

  constructor() {
    FakeWorker.instances.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      list.filter((entry) => entry !== listener),
    );
  }

  postMessage(message: unknown): void {
    FakeWorker.requests.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }
}

function touchPointer(type: string, x: number, y: number, pointerId = 1): Event {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  Object.defineProperty(event, 'pointerType', { value: 'touch' });
  return event;
}

function mousePointer(type: string, x: number, y: number, button = 0): Event {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button });
  Object.defineProperty(event, 'pointerId', { value: 2 });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  return event;
}

function openMenu(root: HTMLElement): void {
  buttonByLabel(root, 'Game options').click();
}

function openSettings(root: HTMLElement): void {
  openMenu(root);
  buttonByText(root, 'Settings').click();
}

function openLoad(root: HTMLElement): void {
  openMenu(root);
  buttonByText(root, 'Load…').click();
}

function closeOverlay(root: HTMLElement): void {
  const close = root.querySelector<HTMLButtonElement>('.overlay button[aria-label="Close"]');
  close?.click();
}

function applyStepViaUi(root: HTMLElement, step: Step): void {
  if (step.placements.length > 0) {
    buttonByLabel(root, 'Pin').click();
  }
  for (const placement of step.placements) {
    cellAt(root, placement.row, placement.column).click();
  }
  if (step.crossings.length > 0) {
    buttonByLabel(root, 'Cross').click();
  }
  for (const crossing of step.crossings) {
    cellAt(root, crossing.row, crossing.column).click();
  }
}

const androidWebViewUserAgent =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP1A.240505.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/113.0.5672.136 Mobile Safari/537.36';

function mockClipboard(clipboard: { writeText?: unknown; readText?: unknown }): void {
  Object.defineProperty(window.navigator, 'userAgent', {
    value: androidWebViewUserAgent,
    configurable: true,
  });
  Object.defineProperty(window.navigator, 'clipboard', {
    value: clipboard,
    configurable: true,
  });
}

describe('mountApp', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    delete (window.navigator as { userAgent?: string }).userAgent;
    delete (window.navigator as { clipboard?: unknown }).clipboard;
  });

  it('renders the board, supports place/cross, undo/redo, and winning', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    expect(root.querySelectorAll('button.cell')).toHaveLength(25);
    expect(root.textContent).toContain('Knotdoku');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    const active = document.activeElement as HTMLElement | null;
    expect(active?.dataset['column']).toBe('1');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    expect(cellAt(root, 0, 1).querySelector('.cross-icon')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u' }));
    expect(cellAt(root, 0, 1).querySelector('.cross-icon')).toBeNull();

    buttonByLabel(root, 'Hint').click();
    expect(root.querySelectorAll('button.cell.hint').length).toBeGreaterThan(0);
    expect(root.querySelector('.status')?.textContent).toContain('only one candidate');
    expect(root.querySelector<HTMLElement>('.hint-detail')?.hidden).toBe(true);
    expect(root.querySelector('.ghost-board')).toBeNull();

    buttonByLabel(root, 'Hint').click();
    expect(cellAt(root, 1, 2).querySelector('.pin-icon')).not.toBeNull();
    expect(root.querySelectorAll('button.cell.hint')).toHaveLength(0);
    expect(root.querySelector('.ghost-board')).toBeNull();
    expect(root.querySelector<HTMLElement>('.hint-detail')?.hidden).toBe(true);
    expect(root.querySelector('.status')?.textContent).toContain('Applied D0.1');

    openMenu(root);
    buttonByText(root, 'Restart').click();
    cellAt(root, 0, 0).click();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();

    buttonByLabel(root, 'Cross').click();
    cellAt(root, 0, 0).click();
    expect(cellAt(root, 0, 0).querySelector('.cross-icon')).not.toBeNull();

    buttonByLabel(root, 'Undo').click();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
    buttonByLabel(root, 'Redo').click();
    expect(cellAt(root, 0, 0).querySelector('.cross-icon')).not.toBeNull();

    openMenu(root);
    buttonByText(root, 'Restart').click();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).toBeNull();
    expect(cellAt(root, 0, 0).querySelector('.cross-icon')).toBeNull();

    buttonByLabel(root, 'Pin').click();
    const solution = [0, 2, 4, 1, 3];
    for (let row = 0; row < solution.length; row += 1) {
      const column = solution[row];
      if (column === undefined) {
        throw new Error('missing solution column');
      }
      cellAt(root, row, column).click();
    }

    const status = root.querySelector('.status');
    expect(status?.textContent).toBe('Solved.');
    expect(status?.classList.contains('solved')).toBe(true);
  });

  it('loads the bundled example level from the level picker', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, bundledLevels);

    openLoad(root);
    const select = root.querySelector<HTMLSelectElement>('select[aria-label="Level"]');
    if (select === null) {
      throw new Error('level select not found');
    }
    select.value = 'knot-example-5';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect(root.querySelectorAll('button.cell')).toHaveLength(25);
    expect(root.querySelector('.status')?.textContent).toContain('Example 5×5');
  });

  it('auto-applies a selected tier and undoes the whole batch', () => {
    const example = bundledLevels.find((level) => level.id === 'knot-example-5');
    if (example === undefined) {
      throw new Error('example level is not bundled');
    }
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [example]);

    openSettings(root);
    const autoSelect = root.querySelector<HTMLSelectElement>(
      'select[aria-label="Auto-apply rules"]',
    );
    if (autoSelect === null) {
      throw new Error('auto-apply select not found');
    }
    autoSelect.value = '0';
    autoSelect.dispatchEvent(new Event('change', { bubbles: true }));

    expect(root.querySelector('.status')?.textContent).toBe('Solved.');
    expect(root.querySelectorAll('.pin-icon').length).toBeGreaterThan(0);

    closeOverlay(root);
    buttonByLabel(root, 'Undo').click();
    expect(root.querySelectorAll('.pin-icon')).toHaveLength(0);
    expect(root.querySelectorAll('.cross-icon')).toHaveLength(0);
  });

  it('toggles with M, paints while Space is held, and shortcuts place at the cursor', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    expect(buttonByLabel(root, 'Pin').getAttribute('aria-pressed')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }));
    expect(buttonByLabel(root, 'Cross').getAttribute('aria-pressed')).toBe('true');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }));
    expect(buttonByLabel(root, 'Pin').getAttribute('aria-pressed')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(cellAt(root, 0, 1).querySelector('.pin-icon')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(cellAt(root, 0, 2).querySelector('.pin-icon')).toBeNull();

    buttonByLabel(root, 'Place pin').click();
    expect(cellAt(root, 0, 2).querySelector('.pin-icon')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    buttonByLabel(root, 'Cross out').click();
    expect(cellAt(root, 1, 2).querySelector('.cross-icon')).not.toBeNull();

    const hint = buttonByLabel(root, 'Hint');
    const enterOnButton = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    hint.dispatchEvent(enterOnButton);
    expect(enterOnButton.defaultPrevented).toBe(false);
    const spaceOnButton = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    });
    hint.dispatchEvent(spaceOnButton);
    expect(spaceOnButton.defaultPrevented).toBe(false);
  });

  it('flags wrong pins only when the setting is enabled', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    cellAt(root, 0, 1).click();
    expect(root.querySelector('.cell.wrong-pin')).toBeNull();

    openSettings(root);
    const check = root.querySelector<HTMLInputElement>(
      'input[aria-label="Flag wrong pins immediately"]',
    );
    if (check === null) throw new Error('wrong-pin setting not found');
    check.checked = true;
    check.dispatchEvent(new Event('change', { bubbles: true }));
    closeOverlay(root);

    expect(cellAt(root, 0, 1).classList.contains('wrong-pin')).toBe(true);
    expect(root.querySelector('.status')?.textContent).toContain('not in the solution');
  });

  it('uses a single square size and defaults to the current level', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    buttonByLabel(root, 'Size options').click();

    expect(root.querySelector('input[aria-label="Width"]')).toBeNull();
    expect(root.querySelector('input[aria-label="Height"]')).toBeNull();
    const size = root.querySelector<HTMLInputElement>('input[aria-label="Size"]');
    expect(size?.value).toBe('5');
    const difficulty = root.querySelector<HTMLSelectElement>('select[aria-label="Difficulty"]');
    expect(difficulty?.value).toBe('easy');

    const active = root.querySelector('.preset-row.active');
    expect(active?.textContent).toContain('5×5');
    expect(active?.textContent).toContain('Easy');
    const hard11 = [...root.querySelectorAll('.preset-row')].some(
      (row) => row.textContent?.includes('11×11') && row.textContent?.includes('Hard'),
    );
    expect(hard11).toBe(true);
  });

  it('computes a solution for a level without stored pins', async () => {
    const noPins = exampleText.split('\npins')[0] ?? exampleText;
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'no-pins', name: 'No pins', text: noPins }]);

    openMenu(root);
    buttonByText(root, 'Show solution').click();
    const show = root.querySelector<HTMLButtonElement>('.dialog .primary-button');
    if (show === null) throw new Error('show solution confirmation not found');
    show.click();
    expect(root.querySelector('.status')?.textContent).toBe('Computing solution…');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(root.querySelectorAll('.pin-icon')).toHaveLength(5);
    expect(root.querySelector('.status')?.textContent).toBe('Solved.');
  });

  it('never places pins when auto-apply is crossings-only', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    openSettings(root);
    const crossings = root.querySelector<HTMLInputElement>(
      'input[aria-label="Auto-apply crossings only"]',
    );
    if (crossings === null) throw new Error('crossings-only setting not found');
    crossings.checked = true;
    crossings.dispatchEvent(new Event('change', { bubbles: true }));

    const autoSelect = root.querySelector<HTMLSelectElement>(
      'select[aria-label="Auto-apply rules"]',
    );
    if (autoSelect === null) throw new Error('auto-apply select not found');
    autoSelect.value = '0';
    autoSelect.dispatchEvent(new Event('change', { bubbles: true }));
    closeOverlay(root);

    expect(root.querySelectorAll('.pin-icon')).toHaveLength(0);
  });

  it('adds motifs and region labels in colorblind mode', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    openSettings(root);
    const check = root.querySelector<HTMLInputElement>(
      'input[aria-label="Colorblind patterns and region labels"]',
    );
    if (check === null) throw new Error('colorblind setting not found');
    check.checked = true;
    check.dispatchEvent(new Event('change', { bubbles: true }));
    closeOverlay(root);

    expect(root.querySelectorAll('.cell.motif')).toHaveLength(25);
    expect(root.querySelectorAll('.region-label')).toHaveLength(25);
    const labels = new Set(
      [...root.querySelectorAll('.region-label')].map((label) => label.textContent),
    );
    expect(labels.has('A')).toBe(true);
    expect(labels.size).toBeGreaterThan(1);
  });

  it('uses distinct motifs and labels for a 15×15 level', () => {
    const text = readFileSync(
      'analysis/generated-hard/ladder/parallel-n15/parallel-6-n15-rated-connected-varied-s1-w3.kdoku',
      'utf8',
    );
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'n15', name: '15×15 sample', text }]);

    openSettings(root);
    const check = root.querySelector<HTMLInputElement>(
      'input[aria-label="Colorblind patterns and region labels"]',
    );
    if (check === null) throw new Error('colorblind setting not found');
    check.checked = true;
    check.dispatchEvent(new Event('change', { bubbles: true }));
    closeOverlay(root);

    const motifs = new Set(
      [...root.querySelectorAll<HTMLElement>('.cell')].map((cell) => cell.dataset['motif']),
    );
    const labels = new Set(
      [...root.querySelectorAll('.region-label')].map((label) => label.textContent),
    );
    expect(motifs.size).toBe(15);
    expect(labels.size).toBe(15);
    expect(labels.has('O')).toBe(true);
  });

  it('resumes the last game from local storage', () => {
    const first = document.createElement('div');
    document.body.append(first);
    mountApp(first, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);
    cellAt(first, 0, 0).click();
    expect(cellAt(first, 0, 0).querySelector('.pin-icon')).not.toBeNull();

    const second = document.createElement('div');
    document.body.append(second);
    mountApp(second, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);
    expect(cellAt(second, 0, 0).querySelector('.pin-icon')).not.toBeNull();
  });

  it('shows a ghost contradiction overlay for a D6 hint', () => {
    const d6 = { id: 'fixture-d6-8', name: 'Generated D6 8×8', text: d6FixtureText };
    const level = parseLevel(d6.text);
    const result = solve(level.puzzle, createEmptyState(level.puzzle.size));
    const contradictionStep = result.steps.find(
      (step) => step.technique === 'D6' && step.contradiction !== undefined,
    );
    if (contradictionStep === undefined) {
      throw new Error('expected a D6 contradiction step');
    }

    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [d6]);

    for (const step of result.steps) {
      if (step === contradictionStep) {
        buttonByLabel(root, 'Hint').click();
        expect(root.querySelector('.ghost-board')).not.toBeNull();
        expect(root.querySelector('.ghost-pin.root')).not.toBeNull();
        expect(root.querySelectorAll('.ghost-pin.forced').length).toBeGreaterThan(0);
        const detail = root.querySelector<HTMLElement>('.hint-detail');
        expect(detail?.hidden).toBe(false);
        expect(detail?.textContent?.toLowerCase()).toContain('contradiction');

        const target = contradictionStep.crossings[0];
        if (target === undefined) {
          throw new Error('expected a contradiction crossing');
        }
        buttonByLabel(root, 'Hint').click();
        expect(root.querySelector('.ghost-board')).toBeNull();
        expect(cellAt(root, target.row, target.column).querySelector('.cross-icon')).not.toBeNull();
        return;
      }
      applyStepViaUi(root, step);
    }

    throw new Error('did not reach the contradiction step');
  });

  it('runs auto once at the end of a mouse drag and undoes the stroke', () => {
    window.localStorage.setItem('knotdoku.autoTier', '0');
    const d6 = { id: 'fixture-d6-8', name: 'Generated D6 8×8', text: d6FixtureText };
    const spy = vi.spyOn(GameSession.prototype, 'autoApply');
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [d6]);
      spy.mockClear();

      buttonByLabel(root, 'Cross').click();
      const first = cellAt(root, 0, 0);
      first.dispatchEvent(mousePointer('pointerdown', 10, 10));
      cellAt(root, 0, 3).dispatchEvent(mousePointer('pointermove', 400, 10));
      expect(root.querySelectorAll('.cross-icon')).toHaveLength(4);
      cellAt(root, 0, 3).dispatchEvent(mousePointer('pointerup', 400, 10));

      expect(spy).toHaveBeenCalledTimes(1);
      expect(cellAt(root, 0, 0)).toBe(first);
      expect(root.querySelectorAll('.cross-icon')).toHaveLength(4);

      buttonByLabel(root, 'Undo').click();
      expect(root.querySelectorAll('.cross-icon')).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('paints with a mouse drag', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    buttonByLabel(root, 'Cross').click();
    cellAt(root, 0, 0).dispatchEvent(mousePointer('pointerdown', 10, 10));
    cellAt(root, 0, 3).dispatchEvent(mousePointer('pointermove', 400, 10));
    cellAt(root, 0, 3).dispatchEvent(mousePointer('pointerup', 400, 10));

    for (let column = 0; column < 4; column += 1) {
      expect(cellAt(root, 0, column).querySelector('.cross-icon')).not.toBeNull();
    }
    buttonByLabel(root, 'Undo').click();
    expect(root.querySelectorAll('.cross-icon')).toHaveLength(0);
  });

  it('does not overwrite existing pins or crosses while drag painting', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerdown', 10, 10));
    cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerup', 10, 10));
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
    buttonByLabel(root, 'Cross').click();
    cellAt(root, 1, 0).dispatchEvent(touchPointer('pointerdown', 10, 110));
    cellAt(root, 1, 0).dispatchEvent(touchPointer('pointerup', 10, 110));
    expect(cellAt(root, 1, 0).querySelector('.cross-icon')).not.toBeNull();

    cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerdown', 10, 10));
    cellAt(root, 0, 2).dispatchEvent(touchPointer('pointermove', 300, 10));
    cellAt(root, 0, 2).dispatchEvent(touchPointer('pointerup', 300, 10));
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
    expect(cellAt(root, 0, 0).querySelector('.cross-icon')).toBeNull();
    expect(cellAt(root, 0, 1).querySelector('.cross-icon')).not.toBeNull();
    expect(cellAt(root, 0, 2).querySelector('.cross-icon')).not.toBeNull();

    buttonByLabel(root, 'Pin').click();
    cellAt(root, 1, 0).dispatchEvent(touchPointer('pointerdown', 10, 110));
    cellAt(root, 1, 2).dispatchEvent(touchPointer('pointermove', 300, 110));
    cellAt(root, 1, 2).dispatchEvent(touchPointer('pointerup', 300, 110));
    expect(cellAt(root, 1, 0).querySelector('.cross-icon')).not.toBeNull();
    expect(cellAt(root, 1, 0).querySelector('.pin-icon')).toBeNull();
    expect(cellAt(root, 1, 1).querySelector('.pin-icon')).not.toBeNull();
    expect(cellAt(root, 1, 2).querySelector('.pin-icon')).not.toBeNull();

    buttonByLabel(root, 'Undo').click();
    expect(cellAt(root, 1, 0).querySelector('.cross-icon')).not.toBeNull();
    expect(cellAt(root, 1, 1).querySelector('.pin-icon')).toBeNull();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
    expect(cellAt(root, 0, 1).querySelector('.cross-icon')).not.toBeNull();
  });

  it('hides the cursor box on a mouse click', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    expect(document.body.classList.contains('cursor-hidden')).toBe(false);
    cellAt(root, 0, 0).dispatchEvent(mousePointer('pointerdown', 10, 10));
    expect(document.body.classList.contains('cursor-hidden')).toBe(true);
    cellAt(root, 0, 0).dispatchEvent(mousePointer('pointerup', 10, 10));

    buttonByLabel(root, 'Move right').click();
    expect(document.body.classList.contains('cursor-hidden')).toBe(false);
  });

  it('applies a tap on pointerup for touch', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerdown', 10, 10));
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).toBeNull();

    cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerup', 10, 10));
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon svg')).not.toBeNull();

    // The synthetic click that follows the tap must not toggle the cell back.
    cellAt(root, 0, 0).click();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
  });

  it('celebrates from the centre when the puzzle is solved', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    openMenu(root);
    buttonByText(root, 'Show solution').click();
    root.querySelector<HTMLButtonElement>('.dialog .primary-button')?.click();

    const layer = document.body.querySelector<HTMLElement>('.solve-celebration');
    expect(layer).not.toBeNull();
    const cells = [...(layer?.querySelectorAll<HTMLElement>('.solve-celebration-cell') ?? [])];
    expect(cells).toHaveLength(25);
    expect(cells.every((cell) => cell.style.getPropertyValue('--solve-delay') !== '')).toBe(true);
    expect(root.querySelector('.board.celebrating')).toBeNull();

    // Later renders/input must not cancel the overlay.
    cellAt(root, 0, 0).click();
    openMenu(root);
    expect(document.body.querySelector('.solve-celebration')).not.toBeNull();
  });

  it('updates cells in place for a tap', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    const cell = cellAt(root, 0, 0);
    cell.click();
    expect(cellAt(root, 0, 0)).toBe(cell);
    expect(cell.querySelector('.pin-icon')).not.toBeNull();
    expect(buttonByLabel(root, 'Undo').disabled).toBe(false);
  });

  it('removes the solve overlay after the wave', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

      openMenu(root);
      buttonByText(root, 'Show solution').click();
      root.querySelector<HTMLButtonElement>('.dialog .primary-button')?.click();
      expect(document.body.querySelector('.solve-celebration')).not.toBeNull();

      vi.advanceTimersByTime(3000);
      expect(document.body.querySelector('.solve-celebration')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('paints with a drag and undoes the whole stroke at once', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    buttonByLabel(root, 'Cross').click();
    cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerdown', 10, 10));
    expect(root.querySelectorAll('.cross-icon')).toHaveLength(0);

    const next = cellAt(root, 0, 1);
    next.dispatchEvent(touchPointer('pointermove', 100, 10));
    expect(cellAt(root, 0, 0).querySelector('.cross-icon')).not.toBeNull();
    expect(cellAt(root, 0, 1).querySelector('.cross-icon')).not.toBeNull();
    expect(cellAt(root, 0, 1).classList.contains('selected')).toBe(true);
    cellAt(root, 0, 1).dispatchEvent(touchPointer('pointerup', 100, 10));

    // The click that follows a drag is swallowed instead of toggling the cell.
    cellAt(root, 2, 2).click();
    expect(cellAt(root, 2, 2).querySelector('.cross-icon')).toBeNull();

    buttonByLabel(root, 'Undo').click();
    expect(root.querySelectorAll('.cross-icon')).toHaveLength(0);

    // Fast swipes can jump several cells between pointer samples.
    cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerdown', 10, 10));
    cellAt(root, 0, 3).dispatchEvent(touchPointer('pointermove', 400, 10));
    cellAt(root, 0, 3).dispatchEvent(touchPointer('pointerup', 400, 10));
    for (let column = 0; column < 4; column += 1) {
      expect(cellAt(root, 0, column).querySelector('.cross-icon')).not.toBeNull();
    }
    buttonByLabel(root, 'Undo').click();
    expect(root.querySelectorAll('.cross-icon')).toHaveLength(0);
  });

  it('drag-erases matching marks without touching opposite marks', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    const tap = (row: number, column: number): void => {
      cellAt(root, row, column).dispatchEvent(touchPointer('pointerdown', 10, 10));
      cellAt(root, row, column).dispatchEvent(touchPointer('pointerup', 10, 10));
    };

    buttonByLabel(root, 'Cross').click();
    for (let column = 0; column < 4; column += 1) {
      tap(0, column);
    }
    buttonByLabel(root, 'Pin').click();
    tap(1, 0);
    buttonByLabel(root, 'Cross').click();

    cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerdown', 10, 10));
    cellAt(root, 0, 3).dispatchEvent(touchPointer('pointermove', 400, 10));
    cellAt(root, 0, 3).dispatchEvent(touchPointer('pointerup', 400, 10));
    for (let column = 0; column < 4; column += 1) {
      expect(cellAt(root, 0, column).querySelector('.cross-icon')).toBeNull();
    }
    expect(cellAt(root, 1, 0).querySelector('.pin-icon')).not.toBeNull();

    buttonByLabel(root, 'Undo').click();
    for (let column = 0; column < 4; column += 1) {
      expect(cellAt(root, 0, column).querySelector('.cross-icon')).not.toBeNull();
    }
    expect(cellAt(root, 1, 0).querySelector('.pin-icon')).not.toBeNull();
  });

  it('applies the alternate action on a long press', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

      cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerdown', 10, 10));
      vi.advanceTimersByTime(500);

      expect(cellAt(root, 0, 0).querySelector('.cross-icon')).not.toBeNull();
      cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerup', 10, 10));
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses the native bridge for save, open, and share', () => {
    const bridge = { saveText: vi.fn(), openText: vi.fn(), shareText: vi.fn() };
    window.KnotdokuNative = bridge;
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

      openMenu(root);
      buttonByText(root, 'Save…').click();
      expect(bridge.saveText).toHaveBeenCalledTimes(1);
      const [fileName, savedText] = bridge.saveText.mock.calls[0] ?? [];
      expect(String(fileName)).toMatch(/\.knotdoku\.json$/);
      expect(String(savedText)).toContain('"format": "knotdoku-bundle"');

      openLoad(root);
      buttonByText(root, 'Open .kdoku or saved game').click();
      expect(bridge.openText).toHaveBeenCalledTimes(1);

      window.knotdokuNativeOpenResult?.(exampleText, 'example.kdoku');
      expect(root.querySelector('.status')?.textContent).toBe('Level loaded.');

      openMenu(root);
      buttonByText(root, 'Share…').click();
      expect(bridge.shareText).toHaveBeenCalledTimes(1);
    } finally {
      delete window.KnotdokuNative;
    }
  });

  it('shows a Download menu on web builds with detected and alternative platforms', async () => {
    const originalFetch = globalThis.fetch;
    const manifest = {
      version: '1.1.1',
      tag: 'v1.1.1',
      releaseUrl: 'https://github.com/Chargou/knotdoku/releases/tag/v1.1.1',
      prerelease: true,
      assets: [
        {
          platform: 'windows',
          architecture: 'x64',
          format: 'exe',
          label: 'Windows installer (.exe)',
          name: 'Knotdoku-1.1.1-windows-x64-setup.exe',
          url: 'https://example.test/windows.exe',
        },
        {
          platform: 'linux',
          architecture: 'x64',
          format: 'AppImage',
          label: 'Linux AppImage (x86_64)',
          name: 'Knotdoku-1.1.1-linux-x86_64.AppImage',
          url: 'https://example.test/linux.AppImage',
        },
      ],
    };
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => manifest,
    }) as unknown as typeof fetch;
    Object.defineProperty(window.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (X11; Linux x86_64)',
      configurable: true,
    });
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

      openMenu(root);
      const download = buttonByText(root, 'Download…');
      download.click();
      expect(root.querySelector<HTMLElement>('.overlay')?.dataset.overlay).toBe('download');
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(root.querySelector('.download-version')?.textContent).toContain(
        'v1.1.1 (pre-release)',
      );
      const primary = root.querySelector<HTMLAnchorElement>('.download-primary');
      expect(primary?.textContent).toBe('Download for Linux');
      expect(primary?.getAttribute('href')).toBe('https://example.test/linux.AppImage');
      const more = root.querySelector<HTMLButtonElement>('.download-more');
      expect(more).not.toBeNull();
      expect(root.querySelector<HTMLElement>('.download-list')?.hidden).toBe(true);
      more?.click();
      expect(root.querySelector<HTMLElement>('.download-list')?.hidden).toBe(false);
      expect(root.querySelectorAll('.download-option')).toHaveLength(2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('hides the Download menu inside the native apps', () => {
    const bridge = { saveText: vi.fn(), openText: vi.fn(), shareText: vi.fn() };
    window.KnotdokuNative = bridge;
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);
      openMenu(root);
      const labels = [...root.querySelectorAll<HTMLButtonElement>('.menu-item')].map((button) =>
        button.textContent?.trim(),
      );
      expect(labels).not.toContain('Download…');
    } finally {
      delete window.KnotdokuNative;
    }
  });

  it('reports native save results', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    window.knotdokuNativeSaveResult?.(true);
    expect(root.querySelector('.status')?.textContent).toBe('Game saved.');
    window.knotdokuNativeSaveResult?.(false);
    expect(root.querySelector('.status')?.textContent).toBe('Save cancelled.');
  });

  it('closes an overlay before exiting on Android back', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    openMenu(root);
    expect(root.querySelector('.overlay')).not.toBeNull();
    expect(window.knotdokuBackPressed?.()).toBe(true);
    expect(root.querySelector('.overlay')).toBeNull();
    expect(window.knotdokuBackPressed?.()).toBe(false);
  });

  it('runs auto-apply once when a puzzle is loaded', () => {
    window.localStorage.setItem('knotdoku.autoTier', '0');
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    expect(root.querySelectorAll('.pin-icon')).toHaveLength(5);
    expect(root.querySelector('.status')?.textContent).toBe('Solved.');
  });

  it('hides the cursor box on touch until the D-pad is used', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === '(pointer: coarse)',
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

      expect(document.body.classList.contains('cursor-hidden')).toBe(true);
      buttonByLabel(root, 'Move right').click();
      expect(document.body.classList.contains('cursor-hidden')).toBe(false);

      cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerdown', 10, 10));
      expect(document.body.classList.contains('cursor-hidden')).toBe(true);
      cellAt(root, 0, 0).dispatchEvent(touchPointer('pointerup', 10, 10));
    } finally {
      window.matchMedia = original;
      document.body.classList.remove('cursor-hidden');
    }
  });

  it('allows custom sizes above 14 and shows validation errors in the form', async () => {
    const originalWorker = window.Worker;
    FakeWorker.instances = [];
    FakeWorker.requests = [];
    window.Worker = FakeWorker as unknown as typeof Worker;
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

      buttonByLabel(root, 'Size options').click();
      const size = root.querySelector<HTMLInputElement>('input[aria-label="Size"]');
      if (size === null) throw new Error('size input not found');
      expect(size.max).toBe('');

      size.value = '4';
      buttonByText(root, 'Generate').click();
      const formError = root.querySelector<HTMLElement>('.form-error');
      expect(formError?.hidden).toBe(false);
      expect(formError?.textContent).toContain('at least 5');
      expect(root.querySelector<HTMLElement>('.overlay')?.dataset.overlay).toBe('new-game');
      expect(root.querySelector('.status')?.textContent).not.toContain('at least 5');

      size.value = '15';
      size.dispatchEvent(new Event('input', { bubbles: true }));
      expect(formError?.hidden).toBe(true);
      buttonByText(root, 'Generate').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(FakeWorker.requests[0]).toMatchObject({ type: 'attempt', size: 15 });

      buttonByLabel(root, 'Cancel generation').click();
    } finally {
      window.Worker = originalWorker;
    }
  });

  it('offers to continue a cancelled generation', async () => {
    const originalWorker = window.Worker;
    FakeWorker.instances = [];
    FakeWorker.requests = [];
    window.Worker = FakeWorker as unknown as typeof Worker;
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

      buttonByLabel(root, 'Size options').click();
      const preset = [...root.querySelectorAll<HTMLButtonElement>('.preset-row')].find(
        (row) => row.textContent?.includes('7×7') && row.textContent.includes('Easy'),
      );
      if (preset === undefined) throw new Error('7×7 Easy preset not found');
      preset.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      buttonByLabel(root, 'Cancel generation').click();

      buttonByLabel(root, 'Size options').click();
      const continueRow = root.querySelector<HTMLButtonElement>('.continue-row');
      expect(continueRow).not.toBeNull();
      continueRow?.click();

      expect(FakeWorker.instances).toHaveLength(2);
      const firstRequest = FakeWorker.requests[0] as { seed: number };
      const secondRequest = FakeWorker.requests[1] as { seed: number };
      expect(secondRequest).toMatchObject({ type: 'attempt', size: 7, difficulty: 'easy' });
      expect(secondRequest.seed).not.toBe(firstRequest.seed);

      buttonByLabel(root, 'Cancel generation').click();
    } finally {
      window.Worker = originalWorker;
    }
  });

  it('rejects unsupported save bundle versions', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    window.knotdokuNativeOpenResult?.(
      JSON.stringify({ format: 'knotdoku-bundle', version: 2, level: exampleText }),
      'future.json',
    );
    expect(root.querySelector('.status')?.textContent).toContain(
      "Unsupported save bundle version '2'",
    );
  });

  it('rates imported levels asynchronously', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    window.knotdokuNativeOpenResult?.(exampleText, 'example.kdoku');
    expect(root.querySelector('.subtitle')?.textContent).toBe('5×5 · Unknown');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(root.querySelector('.subtitle')?.textContent).toBe('5×5 · Easy');
  });

  it('rejects imported levels whose provided pins are not a valid solution', () => {
    const invalidPins = exampleText.replace(
      /pins\n[\s\S]*$/,
      'pins\n.*...\n.*...\n....*\n...*.\n...*.\n',
    );
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    window.knotdokuNativeOpenResult?.(invalidPins, 'bad-pins.kdoku');
    expect(root.querySelector('.status')?.textContent).toContain('Invalid pins:');
  });

  it('copies the game bundle instead of downloading in the Android WebView', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    mockClipboard({ writeText });
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [{ id: 'knot-example-5', name: 'Example 5×5', text: exampleText }]);

    openMenu(root);
    buttonByText(root, 'Save…').click();
    await Promise.resolve();
    await Promise.resolve();

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]?.[0]).toContain('"format": "knotdoku-bundle"');
    expect(root.querySelector('.status')?.textContent).toBe('Game bundle copied to clipboard.');
  });

  it('pastes a level from the clipboard in the Android WebView', async () => {
    mockClipboard({ readText: vi.fn().mockResolvedValue(exampleText) });
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, bundledLevels);

    openLoad(root);
    expect(root.querySelector('input[type="file"]')).toBeNull();
    buttonByText(root, 'Paste level or saved game').click();
    await Promise.resolve();
    await Promise.resolve();

    expect(root.querySelector('.status')?.textContent).toBe('Level loaded.');
  });
});
