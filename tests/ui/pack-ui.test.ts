// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { hashLevel } from '../../src/core/serialize';
import { mountApp } from '../../src/ui/app';
import { bundledLevels } from '../../src/data/bundledLevels';

const exampleText = readFileSync('levels/example-5.kdoku', 'utf8');
const the100Pack = JSON.parse(readFileSync('levels/packs/the-100.kdokupack', 'utf8')) as {
  levels: { id: string; name: string; size: number; rating: string; text: string }[];
};

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function buttonByLabel(root: HTMLElement, label: string): HTMLButtonElement {
  const button = root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (button === null) throw new Error(`button '${label}' not found`);
  return button;
}

function buttonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const button = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => candidate.textContent === text,
  );
  if (button === undefined) throw new Error(`button '${text}' not found`);
  return button;
}

function cellAt(root: HTMLElement, row: number, column: number): HTMLButtonElement {
  const cell = root.querySelector<HTMLButtonElement>(
    `button.cell[data-row="${row}"][data-column="${column}"]`,
  );
  if (cell === null) throw new Error(`cell (${row}, ${column}) not found`);
  return cell;
}

function setCheckbox(input: HTMLInputElement, checked: boolean): void {
  input.checked = checked;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function mountMain(root: HTMLElement): void {
  mountApp(root, bundledLevels);
}

function packJsonWithLevels(
  id: string,
  title: string,
  levels: readonly { id: string; rating: string }[],
): string {
  return JSON.stringify({
    format: 'knotdoku-pack',
    version: 1,
    id,
    title,
    description: 'A test pack.',
    order: 'ordered',
    license: 'GPL-3.0-or-later',
    levels: levels.map((level) => ({
      id: level.id,
      name: level.id,
      size: 5,
      rating: level.rating,
      tags: [level.rating, 'connected', 'varied'],
      text: exampleText,
    })),
  });
}

function storeImportedPack(packJson: string): void {
  window.localStorage.setItem('knotdoku.importedPacks.v1', `[${packJson}]`);
}

function solveWithClicks(root: HTMLElement): void {
  const solution = [0, 2, 4, 1, 3];
  for (let row = 0; row < solution.length; row += 1) {
    cellAt(root, row, solution[row] ?? 0).click();
  }
}

function miniPackJson(): string {
  return JSON.stringify({
    format: 'knotdoku-pack',
    version: 1,
    id: 'mini-pack',
    title: 'Mini Pack',
    description: 'A tiny imported pack.',
    order: 'ordered',
    license: 'GPL-3.0-or-later',
    generator: { version: 'test', createdAt: '2026-12-29T00:00:00.000Z' },
    levels: [
      {
        id: 'mini-1',
        name: 'Mini 5',
        size: 5,
        rating: 'D2',
        tags: ['D2', 'connected', 'varied'],
        text: exampleText,
      },
    ],
  });
}

describe('main menu and bundled packs', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    delete window.KnotdokuNative;
  });

  it('draws lazily observed pack level previews', () => {
    class FakeIntersectionObserver {
      static instances: FakeIntersectionObserver[] = [];
      readonly observed = new Set<Element>();
      readonly callback: (entries: { target: Element; isIntersecting: boolean }[]) => void;
      constructor(callback: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
        this.callback = callback;
        FakeIntersectionObserver.instances.push(this);
      }
      observe(target: Element): void {
        this.observed.add(target);
      }
      unobserve(target: Element): void {
        this.observed.delete(target);
      }
      disconnect(): void {
        this.observed.clear();
      }
      triggerAll(): void {
        const entries = [...this.observed].map((target) => ({ target, isIntersecting: true }));
        this.callback(entries);
      }
    }
    const originalObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    const context = { clearRect: vi.fn(), fillRect: vi.fn(), fillStyle: '' };
    Object.defineProperty(window, 'IntersectionObserver', {
      value: FakeIntersectionObserver,
      configurable: true,
      writable: true,
    });
    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => context,
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    try {
      const root = document.createElement('div');
      document.body.append(root);
      mountMain(root);
      buttonByLabel(root, 'Level Packs').click();
      buttonByLabel(root, 'Open Outliers').click();
      expect(root.querySelectorAll('canvas.pack-level-preview')).toHaveLength(2);
      expect(FakeIntersectionObserver.instances).toHaveLength(1);
      const observer = FakeIntersectionObserver.instances[0]!;
      expect(observer.observed.size).toBe(2);
      expect(context.fillRect).not.toHaveBeenCalled();
      observer.triggerAll();
      expect(context.fillRect).toHaveBeenCalled();
      expect(observer.observed.size).toBe(0);
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
      if (originalObserver === undefined) {
        delete (window as unknown as Record<string, unknown>)['IntersectionObserver'];
      } else {
        Object.defineProperty(window, 'IntersectionObserver', originalObserver);
      }
    }
  });

  it('shows Next for the next unfinished pack level and hides it at the end', async () => {
    storeImportedPack(
      packJsonWithLevels('next-pack', 'Next Pack', [
        { id: 'next-1', rating: 'D2' },
        { id: 'next-2', rating: 'D2' },
        { id: 'next-3', rating: 'D2' },
      ]),
    );
    window.localStorage.setItem(
      'knotdoku.packCompletion.v1',
      JSON.stringify({ 'next-pack': { 'next-2': true } }),
    );
    const fresh = document.createElement('div');
    document.body.append(fresh);
    mountMain(fresh);
    await tick();
    buttonByLabel(fresh, 'Level Packs').click();
    buttonByLabel(fresh, 'Open Next Pack').click();
    const cards = [...fresh.querySelectorAll<HTMLButtonElement>('.pack-level-card')];
    expect(cards).toHaveLength(2);
    cards.find((card) => card.textContent?.includes('next-1'))?.click();
    solveWithClicks(fresh);
    expect(fresh.querySelector('.solved-actions')).not.toBeNull();
    buttonByLabel(fresh, 'Next level').click();
    expect(fresh.querySelector('.status')?.textContent).toContain('next-3');

    solveWithClicks(fresh);
    expect(fresh.querySelector('button[aria-label="Next level"]')).toBeNull();
  });

  it('undo hides solved actions and Random respects filters and Show completed', async () => {
    storeImportedPack(
      packJsonWithLevels('random-pack', 'Random Pack', [
        { id: 'rand-1', rating: 'D2' },
        { id: 'rand-2', rating: 'D3' },
        { id: 'rand-3', rating: 'D3' },
        { id: 'rand-4', rating: 'D3' },
        { id: 'rand-5', rating: 'D2' },
      ]),
    );
    window.localStorage.setItem(
      'knotdoku.packCompletion.v1',
      JSON.stringify({ 'random-pack': { 'rand-1': true, 'rand-3': true } }),
    );
    const root = document.createElement('div');
    document.body.append(root);
    mountMain(root);
    await tick();
    buttonByLabel(root, 'Level Packs').click();
    buttonByLabel(root, 'Open Random Pack').click();
    const d3 = root.querySelector<HTMLInputElement>('input[aria-label="Difficulties D3"]');
    if (d3 === null) throw new Error('D3 filter missing');
    setCheckbox(d3, true);
    // Completed rand-3 is hidden; rand-2 and rand-4 remain.
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(2);
    const cards = [...root.querySelectorAll<HTMLButtonElement>('.pack-level-card')];
    cards.find((card) => card.textContent?.includes('rand-2'))?.click();
    solveWithClicks(root);
    expect(root.querySelector('.solved-actions')).not.toBeNull();
    buttonByLabel(root, 'Undo').click();
    expect(root.querySelector('.solved-actions')).toBeNull();
    buttonByLabel(root, 'Redo').click();
    expect(root.querySelector('.solved-actions')).not.toBeNull();
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      buttonByLabel(root, 'Random level').click();
      expect(root.querySelector('.status')?.textContent).toContain('rand-4');
    } finally {
      randomSpy.mockRestore();
    }

    // With Show completed checked, completed matching levels join the random pool.
    buttonByLabel(root, 'Back').click();
    const showCompleted = root.querySelector<HTMLInputElement>(
      'input[aria-label="Show completed"]',
    );
    if (showCompleted === null) throw new Error('Show completed missing');
    setCheckbox(showCompleted, true);
    const visibleCards = [...root.querySelectorAll<HTMLButtonElement>('.pack-level-card')];
    expect(visibleCards).toHaveLength(3);
    visibleCards.find((card) => card.textContent?.includes('rand-2'))?.click();
    solveWithClicks(root);
    const secondSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      buttonByLabel(root, 'Random level').click();
      // rand-3 is completed but included because Show completed is checked.
      expect(root.querySelector('.status')?.textContent).toContain('rand-3');
    } finally {
      secondSpy.mockRestore();
    }
  });

  it('starts on the main menu and navigates through packs and Generated', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountMain(root);

    expect(root.querySelectorAll('button.cell')).toHaveLength(0);
    expect(root.textContent).toContain('The 100');
    expect(root.textContent).toContain('Level Packs');
    expect(root.textContent).toContain('Generated');

    buttonByLabel(root, 'Level Packs').click();
    expect(root.textContent).toContain('Tricky 8–12');
    expect(root.textContent).toContain('Hard & Expert 9–14');
    expect(root.textContent).toContain('Outliers');
    expect(buttonByLabel(root, 'Import pack')).not.toBeNull();

    buttonByLabel(root, 'Back').click();
    buttonByLabel(root, 'The 100').click();
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(100);
    expect(root.textContent).toContain('0/100 completed');

    buttonByLabel(root, 'Back').click();
    buttonByLabel(root, 'Generated').click();
    expect(root.querySelectorAll('.preset-row').length).toBeGreaterThan(0);
    buttonByLabel(root, 'Back').click();
    expect(root.textContent).toContain('The 100');
  });

  it('filters a pack grid by size and difficulty', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountMain(root);
    buttonByLabel(root, 'Level Packs').click();
    buttonByLabel(root, 'Open Outliers').click();
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(2);

    const sizes = root.querySelector<HTMLInputElement>('input[aria-label="Sizes 16×16"]');
    if (sizes === null) throw new Error('size filter missing');
    setCheckbox(sizes, true);
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(1);

    const difficulty = root.querySelector<HTMLInputElement>('input[aria-label="Difficulties D6"]');
    if (difficulty === null) throw new Error('difficulty filter missing');
    setCheckbox(difficulty, true);
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(0);
    expect(root.textContent).toContain('No levels match these filters.');

    setCheckbox(sizes, false);
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(1);

    setCheckbox(difficulty, false);
    setCheckbox(sizes, true);
    root.querySelector<HTMLButtonElement>('.pack-level-card')?.click();
    expect(root.querySelectorAll('button.cell')).toHaveLength(256);
    buttonByLabel(root, 'Back').click();
    expect(root.querySelector<HTMLInputElement>('input[aria-label="Sizes 16×16"]')?.checked).toBe(
      true,
    );
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(1);
  });

  it('tracks completion, hides completed by default, and ignores Show solution', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountMain(root);
    buttonByLabel(root, 'The 100').click();

    const first = the100Pack.levels[0]!;
    const second = the100Pack.levels[1]!;
    root.querySelector<HTMLButtonElement>('.pack-level-card')?.click();
    const firstSolution = parseLevel(first.text).solution;
    if (firstSolution === undefined) throw new Error('missing first solution');
    for (let row = 0; row < firstSolution.length; row += 1) {
      cellAt(root, row, firstSolution[row] ?? 0).click();
    }
    expect(root.querySelector('.status')?.textContent).toBe('Solved.');
    buttonByLabel(root, 'Back').click();
    expect(root.textContent).toContain('1/100 completed');
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(99);

    const showCompleted = root.querySelector<HTMLInputElement>(
      'input[aria-label="Show completed"]',
    );
    if (showCompleted === null) throw new Error('show completed missing');
    setCheckbox(showCompleted, true);
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(100);
    expect(root.querySelector('.pack-level-card.completed')?.textContent).toContain('#01');
    setCheckbox(showCompleted, false);
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(99);

    // Show solution on the second level must not mark it completed.
    const secondCard = [...root.querySelectorAll<HTMLButtonElement>('.pack-level-card')].find(
      (card) => card.textContent?.includes(second.name),
    );
    if (secondCard === undefined) throw new Error('second level card missing');
    secondCard.click();
    buttonByLabel(root, 'Game options').click();
    buttonByText(root, 'Show solution').click();
    root.querySelector<HTMLButtonElement>('.dialog .primary-button')?.click();
    expect(root.querySelector('.status')?.textContent).toBe('Solved.');
    buttonByLabel(root, 'Back').click();
    expect(root.textContent).toContain('1/100 completed');
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(99);
  });

  it('hides generation controls in pack levels and loads matching state only', () => {
    const bridge = { saveText: vi.fn(), openText: vi.fn(), shareText: vi.fn() };
    window.KnotdokuNative = bridge;
    const root = document.createElement('div');
    document.body.append(root);
    mountMain(root);
    buttonByLabel(root, 'The 100').click();
    root.querySelector<HTMLButtonElement>('.pack-level-card')?.click();

    expect(root.querySelector('button[aria-label="Size options"]')).toBeNull();
    buttonByLabel(root, 'Game options').click();
    const menuLabels = [...root.querySelectorAll('.menu-item')].map((item) => item.textContent);
    expect(menuLabels).not.toContain('New game');

    const entry = the100Pack.levels[0]!;
    const level = parseLevel(entry.text);
    const save = {
      format: 'knotdoku-save',
      version: 1,
      levelId: entry.id,
      levelHash: hashLevel(level),
      size: entry.size,
      cells: ['*x...', '.....', '.....', '.....', '.....'],
      mode: 'place',
    };

    buttonByText(root, 'Load…').click();
    expect(root.querySelector<HTMLElement>('.overlay')?.dataset.overlay).toBe('load-state');
    buttonByText(root, 'Open saved state').click();
    expect(bridge.openText).toHaveBeenCalledTimes(1);

    window.knotdokuNativeOpenResult?.(entry.text, 'level.kdoku');
    expect(root.querySelector('.status')?.textContent).toContain(
      'Pack levels only accept saved pin/cross state.',
    );

    buttonByLabel(root, 'Game options').click();
    buttonByText(root, 'Load…').click();
    buttonByText(root, 'Open saved state').click();
    window.knotdokuNativeOpenResult?.(
      JSON.stringify({ ...save, levelHash: '00000000' }),
      'wrong.json',
    );
    expect(root.querySelector('.status')?.textContent).toContain('save levelHash');

    buttonByLabel(root, 'Game options').click();
    buttonByText(root, 'Load…').click();
    buttonByText(root, 'Open saved state').click();
    const otherLevel = exampleText.replace('AAAAA', 'ABAAA');
    window.knotdokuNativeOpenResult?.(
      JSON.stringify({
        format: 'knotdoku-bundle',
        version: 1,
        level: otherLevel,
        save,
        name: 'Wrong level',
      }),
      'wrong-level.json',
    );
    expect(root.querySelector('.status')?.textContent).toContain(
      'Saved level metadata does not match this pack level.',
    );

    buttonByLabel(root, 'Game options').click();
    buttonByText(root, 'Load…').click();
    buttonByText(root, 'Open saved state').click();
    window.knotdokuNativeOpenResult?.(JSON.stringify(save), 'right.json');
    expect(root.querySelector('.status')?.textContent).toBe('Saved state loaded.');
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
    expect(cellAt(root, 0, 1).querySelector('.cross-icon')).not.toBeNull();
    expect(root.querySelector('button[aria-label="Size options"]')).toBeNull();
  });

  it('walks back through pack screens with system back', () => {
    const root = document.createElement('div');
    document.body.append(root);
    mountMain(root);
    buttonByLabel(root, 'Level Packs').click();
    buttonByLabel(root, 'Open Outliers').click();
    expect(root.querySelectorAll('.pack-level-card')).toHaveLength(2);
    expect(window.knotdokuBackPressed?.()).toBe(true);
    expect(root.textContent).toContain('Tricky 8–12');
    expect(window.knotdokuBackPressed?.()).toBe(true);
    expect(root.textContent).toContain('The 100');
    expect(window.knotdokuBackPressed?.()).toBe(false);
  });

  it('imports, persists, and removes a pack', async () => {
    const bridge = { saveText: vi.fn(), openText: vi.fn(), shareText: vi.fn() };
    window.KnotdokuNative = bridge;
    const root = document.createElement('div');
    document.body.append(root);
    mountMain(root);
    buttonByLabel(root, 'Level Packs').click();
    buttonByLabel(root, 'Import pack').click();
    expect(bridge.openText).toHaveBeenCalledTimes(1);
    window.knotdokuNativeOpenResult?.(miniPackJson(), 'mini.kdokupack');
    await tick();
    expect(root.textContent).toContain('Mini Pack');
    expect(root.textContent).toContain('Imported');

    const second = document.createElement('div');
    document.body.append(second);
    mountMain(second);
    await tick();
    buttonByLabel(second, 'Level Packs').click();
    await tick();
    expect(second.textContent).toContain('Mini Pack');

    buttonByLabel(root, 'Remove Mini Pack').click();
    root.querySelector<HTMLButtonElement>('.dialog .primary-button')?.click();
    await tick();
    expect(
      [...root.querySelectorAll('.pack-card-title')].some(
        (title) => title.textContent === 'Mini Pack',
      ),
    ).toBe(false);
    expect(root.textContent).toContain('Removed Mini Pack.');
    expect(window.localStorage.getItem('knotdoku.importedPacks.v1')).toBe('[]');
  });

  it('shows Resume only from the main menu when an autosave exists', () => {
    const first = document.createElement('div');
    document.body.append(first);
    mountApp(first, bundledLevels, { startScreen: 'game' });
    cellAt(first, 0, 0).click();
    expect(cellAt(first, 0, 0).querySelector('.pin-icon')).not.toBeNull();

    const root = document.createElement('div');
    document.body.append(root);
    mountMain(root);
    expect(root.querySelectorAll('button.cell')).toHaveLength(0);
    const resume = buttonByLabel(root, 'Resume');
    expect(resume.textContent).toContain('Example 5×5');
    resume.click();
    expect(cellAt(root, 0, 0).querySelector('.pin-icon')).not.toBeNull();
  });

  it('resumes a pack level with its pack context and back target', async () => {
    const first = document.createElement('div');
    document.body.append(first);
    mountMain(first);
    buttonByLabel(first, 'The 100').click();
    first.querySelector<HTMLButtonElement>('.pack-level-card')?.click();
    const firstEntry = the100Pack.levels[0]!;
    const solution = parseLevel(firstEntry.text).solution;
    if (solution === undefined) throw new Error('missing solution');
    for (let row = 0; row < solution.length; row += 1) {
      cellAt(first, row, solution[row] ?? 0).click();
    }

    const second = document.createElement('div');
    document.body.append(second);
    mountMain(second);
    await tick();
    const resume = buttonByLabel(second, 'Resume');
    expect(resume.textContent).toContain('The 100 · #01');
    resume.click();
    expect(second.querySelectorAll('button.cell')).toHaveLength(25);
    expect(second.querySelector('button[aria-label="Size options"]')).toBeNull();
    buttonByLabel(second, 'Back').click();
    expect(second.textContent).toContain('1/100 completed');
  });
});
