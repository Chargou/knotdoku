// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mountApp } from '../../src/ui/app';
import { bundledLevels } from '../../src/data/bundledLevels';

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

    const select = root.querySelector<HTMLSelectElement>('select');
    if (select === null) {
      throw new Error('level select not found');
    }
    select.value = 'meow1';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect(root.querySelectorAll('button.cell')).toHaveLength(100);
    expect(root.querySelector('.status')?.textContent).toContain('meow1');
  });
});
