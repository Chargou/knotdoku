import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { createEmptyState } from '../../src/core/model';
import { findTechniqueStep } from '../../src/core/solver';

const exampleText = readFileSync(new URL('../../levels/example-5.kdoku', import.meta.url), 'utf8');

describe('D8 bounded search', () => {
  it('finds D8.1, D8.2, and D8.3 contradictions on the example', () => {
    const level = parseLevel(exampleText);
    if (level.solution === undefined) {
      throw new Error('example should contain pins');
    }

    for (const technique of ['D8.1', 'D8.2', 'D8.3'] as const) {
      const step = findTechniqueStep(level.puzzle, createEmptyState(level.puzzle.size), technique);
      expect(step?.technique).toBe(technique);
      expect(step?.tier).toBe(8);
      expect(step?.crossings.length).toBeGreaterThan(0);
      expect(step?.contradiction?.issues.length).toBeGreaterThan(0);
      const crossing = step?.crossings[0];
      if (crossing !== undefined) {
        expect(level.solution[crossing.row]).not.toBe(crossing.column);
      }
    }
  });
});
