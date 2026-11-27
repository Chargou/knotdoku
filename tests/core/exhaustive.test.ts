import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { solveExhaustive } from '../../src/core/exhaustive';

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
