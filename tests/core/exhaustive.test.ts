import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { solveExhaustive, solveExhaustiveFast } from '../../src/core/exhaustive';

const exampleText = readFileSync(new URL('../../levels/example-5.kdoku', import.meta.url), 'utf8');

function rowColoredLevel(size: number) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const rows: string[] = [];
  for (let row = 0; row < size; row += 1) {
    rows.push((letters[row] ?? '?').repeat(size));
  }
  return parseLevel(`
    format knotdoku-level
    version 1
    size ${size}
    regions any

    colors
    ${rows.join('\n')}
  `);
}

describe('solveExhaustive', () => {
  it('finds the unique solution of the example', () => {
    const level = parseLevel(exampleText);
    const result = solveExhaustive(level.puzzle);

    expect(result.status).toBe('unique');
    expect(result.solutions).toHaveLength(1);
    expect(result.solutions[0]).toEqual([0, 2, 4, 1, 3]);
  });

  it('counts all valid placements when every row has its own color', () => {
    const level = rowColoredLevel(5);
    const result = solveExhaustive(level.puzzle, { maxSolutions: 100 });

    expect(result.status).toBe('multiple');
    expect(result.solutions).toHaveLength(14);
  });

  it('reports no solution for n=2 and n=3', () => {
    expect(solveExhaustive(rowColoredLevel(2).puzzle).status).toBe('none');
    expect(solveExhaustive(rowColoredLevel(3).puzzle).status).toBe('none');
  });

  it('reports unknown when the node budget is exhausted', () => {
    const level = rowColoredLevel(5);
    const result = solveExhaustive(level.puzzle, { maxNodes: 0 });

    expect(result.status).toBe('unknown');
    expect(result.solutions).toHaveLength(0);
  });

  it('reports multiple as soon as a second solution exists', () => {
    const level = rowColoredLevel(5);
    const result = solveExhaustive(level.puzzle, { maxSolutions: 2 });

    expect(result.status).toBe('multiple');
    expect(result.solutions).toHaveLength(2);
  });
});

describe('solveExhaustiveFast', () => {
  it('finds the unique solution of the example', () => {
    const level = parseLevel(exampleText);
    const result = solveExhaustiveFast(level.puzzle);

    expect(result.status).toBe('unique');
    expect(result.solutions).toHaveLength(1);
    expect(result.solutions[0]).toEqual([0, 2, 4, 1, 3]);
  });

  it('agrees with the exhaustive search on multiple and none cases', () => {
    expect(solveExhaustiveFast(rowColoredLevel(5).puzzle).status).toBe('multiple');
    expect(solveExhaustiveFast(rowColoredLevel(2).puzzle).status).toBe('none');
    expect(solveExhaustiveFast(rowColoredLevel(3).puzzle).status).toBe('none');
  });

  it('reports unknown when the node budget is exhausted', () => {
    const level = rowColoredLevel(5);
    const result = solveExhaustiveFast(level.puzzle, { maxNodes: 0 });

    expect(result.status).toBe('unknown');
    expect(result.solutions).toHaveLength(0);
  });

  it('collects several solutions when asked', () => {
    const level = rowColoredLevel(5);
    const result = solveExhaustiveFast(level.puzzle, { maxSolutions: 4 });

    expect(result.status).toBe('multiple');
    expect(result.solutions).toHaveLength(4);
    expect(result.solutions[0]).not.toEqual(result.solutions[1]);
  });

  it('agrees with the exhaustive search on bundled and fixture levels', () => {
    const paths = [
      '../../levels/example-5.kdoku',
      '../fixtures/generated-d3-8.kdoku',
      '../fixtures/multi-solution-5.kdoku',
    ];
    for (const path of paths) {
      const text = readFileSync(new URL(path, import.meta.url), 'utf8');
      const puzzle = parseLevel(text).puzzle;
      const fast = solveExhaustiveFast(puzzle);
      const full = solveExhaustive(puzzle, { maxSolutions: 2 });
      expect(fast.status).toBe(full.status);
      if (fast.status === 'unique') {
        expect(fast.solutions).toHaveLength(1);
      }
    }
  });
});
