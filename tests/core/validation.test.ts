import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import {
  findConflicts,
  isSolved,
  validateLevel,
  validateSolution,
} from '../../src/core/validation';
import { stateFromSolution } from '../../src/core/model';

const exampleText = readFileSync(new URL('../../levels/example-5.kdoku', import.meta.url), 'utf8');

describe('validateSolution', () => {
  it('accepts the example solution', () => {
    const level = parseLevel(exampleText);
    expect(level.solution).toBeDefined();
    if (level.solution === undefined) {
      throw new Error('example should contain pins');
    }
    expect(validateSolution(level.puzzle, level.solution)).toEqual([]);
  });

  it('rejects a duplicate column and touching pins', () => {
    const level = parseLevel(exampleText);
    const issues = validateSolution(level.puzzle, [0, 2, 4, 1, 1]);
    const codes = issues.map((entry) => entry.code);

    expect(codes).toContain('solution-duplicate-column');
    expect(codes).toContain('solution-touching');
  });
});

describe('validateLevel', () => {
  it('accepts the unique example', () => {
    const level = parseLevel(exampleText);
    const result = validateLevel(level);

    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.uniqueness?.status).toBe('unique');
  });

  it('rejects a disconnected official level', () => {
    const level = parseLevel(`
      format knotdoku-level
      version 1
      size 5

      colors
      AABBC
      AABBC
      DDEEE
      DDEEE
      CCCCA
    `);

    const result = validateLevel(level, {
      official: false,
      requireUnique: false,
      checkConnectivity: true,
    });

    expect(result.ok).toBe(false);
    expect(result.issues.some((entry) => entry.code === 'regions-disconnected')).toBe(true);
  });

  it('rejects a multi-solution level', () => {
    const level = parseLevel(`
      format knotdoku-level
      version 1
      size 5
      regions any

      colors
      AAAAA
      BBBBB
      CCCCC
      DDDDD
      EEEEE
    `);

    const result = validateLevel(level, { official: false, requireUnique: true });

    expect(result.ok).toBe(false);
    expect(result.uniqueness?.status).toBe('multiple');
    expect(result.issues.some((entry) => entry.code === 'multiple-solutions')).toBe(true);
  });

  it('reports unknown uniqueness when the budget is exhausted', () => {
    const level = parseLevel(`
      format knotdoku-level
      version 1
      size 5
      regions any

      colors
      AAAAA
      BBBBB
      CCCCC
      DDDDD
      EEEEE
    `);

    const result = validateLevel(level, {
      official: false,
      requireUnique: true,
      maxNodes: 0,
    });

    expect(result.ok).toBe(false);
    expect(result.uniqueness?.status).toBe('unknown');
    expect(result.issues.some((entry) => entry.code === 'uniqueness-unknown')).toBe(true);
  });
});

describe('board state checks', () => {
  it('detects a solved example state', () => {
    const level = parseLevel(exampleText);
    if (level.solution === undefined) {
      throw new Error('example should contain pins');
    }
    const state = stateFromSolution(level.puzzle.size, level.solution);

    expect(isSolved(level.puzzle, state)).toBe(true);
    expect(findConflicts(level.puzzle, state)).toEqual([]);
  });

  it('detects duplicate columns and touching pins', () => {
    const level = parseLevel(exampleText);
    const state = stateFromSolution(level.puzzle.size, [0, 0, 2, 3, 4]);
    const conflicts = findConflicts(level.puzzle, state);

    expect(conflicts.some((conflict) => conflict.type === 'column')).toBe(true);
    expect(conflicts.some((conflict) => conflict.type === 'touch')).toBe(true);
    expect(isSolved(level.puzzle, state)).toBe(false);
  });

  it('does not consider a partial board solved', () => {
    const level = parseLevel(exampleText);
    const state = stateFromSolution(level.puzzle.size, [0, 2, 4, 1, 3]);
    const cells = state.cells.slice();
    const lastPinIndex = cells.lastIndexOf('pin');
    cells[lastPinIndex] = 'crossed';

    expect(isSolved(level.puzzle, { size: state.size, cells })).toBe(false);
  });
});
