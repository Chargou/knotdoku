// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mountApp } from '../../src/ui/app';
import { bundledLevels } from '../../src/data/bundledLevels';
import { parseLevel } from '../../src/core/level';
import { createEmptyState } from '../../src/core/model';
import { solve } from '../../src/core/solver';
import type { Step } from '../../src/core/solver';

const exampleText = readFileSync('levels/example-5.kdoku', 'utf8');

function cellAt(root: HTMLElement, row: number, column: number): HTMLButtonElement {
  const cell = root.querySelector<HTMLButtonElement>(
    `button.cell[data-row="${row}"][data-column="${column}"]`,
  );
  if (cell === null) {
    throw new Error(`cell (${row}, ${column}) not found`);
  }
  return cell;
}

function buttonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button')];
  const button = buttons.find((candidate) => candidate.textContent === text);
  if (button === undefined) {
    throw new Error(`button '${text}' not found`);
  }
  return button;
}

function applyStepViaUi(root: HTMLElement, step: Step): void {
  if (step.placements.length > 0) {
    buttonByText(root, 'Place pin').click();
  }
  for (const placement of step.placements) {
    cellAt(root, placement.row, placement.column).click();
  }
  if (step.crossings.length > 0) {
    buttonByText(root, 'Cross out').click();
  }
  for (const crossing of step.crossings) {
    cellAt(root, crossing.row, crossing.column).click();
  }
}

describe('mountApp', () => {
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

    buttonByText(root, 'Hint').click();
    expect(root.querySelectorAll('button.cell.hint').length).toBeGreaterThan(0);
    expect(root.querySelector('.status')?.textContent).toContain('only one candidate');
    expect(root.querySelector<HTMLElement>('.hint-detail')?.hidden).toBe(true);
    expect(root.querySelector('.ghost-board')).toBeNull();

    buttonByText(root, 'Hint').click();
    expect(cellAt(root, 1, 2).querySelector('.pin-icon')).not.toBeNull();
    expect(root.querySelectorAll('button.cell.hint')).toHaveLength(0);
    expect(root.querySelector('.ghost-board')).toBeNull();
    expect(root.querySelector<HTMLElement>('.hint-detail')?.hidden).toBe(true);
    expect(root.querySelector('.status')?.textContent).toContain('Applied D0.1');

    buttonByText(root, 'Restart').click();
    cellAt(root, 0, 0).click();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();

    buttonByText(root, 'Cross out').click();
    cellAt(root, 0, 0).click();
    expect(cellAt(root, 0, 0).querySelector('.cross-icon')).not.toBeNull();

    buttonByText(root, 'Undo').click();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
    buttonByText(root, 'Redo').click();
    expect(cellAt(root, 0, 0).querySelector('.cross-icon')).not.toBeNull();

    buttonByText(root, 'Restart').click();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).toBeNull();
    expect(cellAt(root, 0, 0).querySelector('.cross-icon')).toBeNull();

    buttonByText(root, 'Place pin').click();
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

  it('loads a translated 10×10 level from the level picker', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, bundledLevels);

    const select = root.querySelector<HTMLSelectElement>('select[aria-label="Level"]');
    if (select === null) {
      throw new Error('level select not found');
    }
    select.value = 'meow1';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect(root.querySelectorAll('button.cell')).toHaveLength(100);
    expect(root.querySelector('.status')?.textContent).toContain('meow1');
  });

  it('auto-applies a selected tier and undoes the whole batch', () => {
    const example = bundledLevels.find((level) => level.id === 'knot-example-5');
    if (example === undefined) {
      throw new Error('example level is not bundled');
    }
    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [example]);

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

    buttonByText(root, 'Undo').click();
    expect(root.querySelectorAll('.pin-icon')).toHaveLength(0);
    expect(root.querySelectorAll('.cross-icon')).toHaveLength(0);
  });

  it('shows a ghost contradiction overlay for a D4.5 hint', () => {
    const meow7 = bundledLevels.find((level) => level.id === 'meow7correct');
    if (meow7 === undefined) {
      throw new Error('meow7correct level is not bundled');
    }
    const level = parseLevel(meow7.text);
    const result = solve(level.puzzle, createEmptyState(level.puzzle.size));
    const contradictionStep = result.steps.find(
      (step) => step.technique === 'D4.5' && step.contradiction !== undefined,
    );
    if (contradictionStep === undefined) {
      throw new Error('expected a D4.5 contradiction step');
    }

    const root = document.createElement('div');
    document.body.append(root);
    mountApp(root, [meow7]);

    for (const step of result.steps) {
      if (step === contradictionStep) {
        buttonByText(root, 'Hint').click();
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
        buttonByText(root, 'Hint').click();
        expect(root.querySelector('.ghost-board')).toBeNull();
        expect(cellAt(root, target.row, target.column).querySelector('.cross-icon')).not.toBeNull();
        return;
      }
      applyStepViaUi(root, step);
    }

    throw new Error('did not reach the contradiction step');
  });
});
