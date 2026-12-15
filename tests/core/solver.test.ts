import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { createEmptyState, stateFromSolution, withCell } from '../../src/core/model';
import type { BoardState, Puzzle } from '../../src/core/model';
import { solveExhaustive } from '../../src/core/exhaustive';
import { applyStep, findNextStep, findTechniqueStep, solve } from '../../src/core/solver';

const exampleText = readFileSync(new URL('../../levels/example-5.kdoku', import.meta.url), 'utf8');

function consistentSolutions(puzzle: Puzzle, state: BoardState): number[][] {
  const result = solveExhaustive(puzzle, { maxSolutions: 1000 });
  const size = puzzle.size;
  return result.solutions
    .map((solution) => [...solution])
    .filter((solution) => {
      for (let row = 0; row < size; row += 1) {
        for (let column = 0; column < size; column += 1) {
          const status = state.cells[row * size + column];
          if (status === 'pin' && solution[row] !== column) {
            return false;
          }
          if (status === 'crossed' && solution[row] === column) {
            return false;
          }
        }
      }
      return true;
    });
}

function checkStepSoundness(
  puzzle: Puzzle,
  state: BoardState,
  step: ReturnType<typeof findNextStep>,
) {
  if (step.kind !== 'step') {
    return;
  }
  const consistent = consistentSolutions(puzzle, state);
  expect(consistent.length).toBeGreaterThan(0);
  for (const placement of step.step.placements) {
    for (const solution of consistent) {
      expect(solution[placement.row]).toBe(placement.column);
    }
  }
  for (const crossing of step.step.crossings) {
    for (const solution of consistent) {
      expect(solution[crossing.row]).not.toBe(crossing.column);
    }
  }
}

describe('human solver D0-D3', () => {
  it('solves the example from an empty board', () => {
    const level = parseLevel(exampleText);
    const result = solve(level.puzzle, createEmptyState(level.puzzle.size));

    expect(result.status).toBe('solved');
    expect(result.tier).toBe(0);
    expect(result.steps.length).toBeGreaterThan(0);
    expect(result.steps.every((step) => step.tier === 0)).toBe(true);
  });

  it('can be driven step-by-step as a hint engine', () => {
    const level = parseLevel(exampleText);
    let state = createEmptyState(level.puzzle.size);
    let steps = 0;

    while (steps < 100) {
      const next = findNextStep(level.puzzle, state);
      if (next.kind === 'solved') {
        break;
      }
      expect(next.kind).toBe('step');
      if (next.kind !== 'step') {
        throw new Error('unexpected non-step');
      }
      expect(next.step.placements.length + next.step.crossings.length).toBeGreaterThan(0);
      state = applyStep(state, next.step);
      steps += 1;
    }

    expect(steps).toBeGreaterThan(0);
    expect(findNextStep(level.puzzle, state).kind).toBe('solved');
  });

  it('can skip forced placements when only crossings are wanted', () => {
    const level = parseLevel(exampleText);
    const state = createEmptyState(level.puzzle.size);

    const normal = findNextStep(level.puzzle, state);
    expect(normal.kind).toBe('step');
    if (normal.kind !== 'step') throw new Error('expected a step');
    expect(normal.step.placements.length).toBeGreaterThan(0);

    const crossings = findNextStep(level.puzzle, state, { skipPlacements: true, maxTier: 1 });
    expect(crossings.kind).toBe('step');
    if (crossings.kind !== 'step') throw new Error('expected a step');
    expect(crossings.step.placements).toHaveLength(0);
    expect(crossings.step.crossings.length).toBeGreaterThan(0);
  });

  it('uses D1 and cluster techniques on a harder unique level', () => {
    const level = parseLevel(
      readFileSync(new URL('../fixtures/generated-d6-8.kdoku', import.meta.url), 'utf8'),
    );
    const result = solve(level.puzzle, createEmptyState(level.puzzle.size));
    const techniques = new Set(result.steps.map((step) => step.technique));

    expect(result.status).toBe('solved');
    expect(result.tier).toBeGreaterThanOrEqual(1);
    expect([...techniques].some((technique) => technique.startsWith('D1'))).toBe(true);
    expect([...techniques].some((technique) => /^D[245]\./.test(technique))).toBe(true);
  });

  it('does not pretend to solve a multi-solution level', () => {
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
    const result = solve(level.puzzle, createEmptyState(level.puzzle.size));

    expect(result.status).not.toBe('solved');
    expect(result.status).toBe('stuck');
  });

  it('does not pretend to solve a multi-solution fixture', () => {
    const level = parseLevel(
      readFileSync(new URL('../fixtures/multi-solution-5.kdoku', import.meta.url), 'utf8'),
    );
    const result = solve(level.puzzle, createEmptyState(level.puzzle.size));

    expect(result.status).not.toBe('solved');
  });

  it('keeps D0-D3 steps sound against the exhaustive oracle', () => {
    const levels = [
      parseLevel(exampleText),
      parseLevel(`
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
      `),
    ];

    for (const level of levels) {
      let state = createEmptyState(level.puzzle.size);
      for (let count = 0; count < 100; count += 1) {
        const next = findNextStep(level.puzzle, state);
        if (next.kind !== 'step') {
          break;
        }
        checkStepSoundness(level.puzzle, state, next);
        state = applyStep(state, next.step);
      }
    }
  });

  it('keeps D1-D6 steps sound against the known unique solutions', () => {
    const files = ['generated-d1-8.kdoku', 'generated-d3-8.kdoku', 'generated-d6-8.kdoku'];
    for (const file of files) {
      const level = parseLevel(
        readFileSync(new URL(`../fixtures/${file}`, import.meta.url), 'utf8'),
      );
      if (level.solution === undefined) {
        throw new Error(`${file} should contain pins`);
      }
      const solution = level.solution;
      let state = createEmptyState(level.puzzle.size);
      for (let count = 0; count < 200; count += 1) {
        const next = findNextStep(level.puzzle, state);
        if (next.kind !== 'step') {
          break;
        }
        for (const placement of next.step.placements) {
          expect(solution[placement.row]).toBe(placement.column);
        }
        for (const crossing of next.step.crossings) {
          expect(solution[crossing.row]).not.toBe(crossing.column);
        }
        state = applyStep(state, next.step);
      }
      expect(findNextStep(level.puzzle, state).kind).toBe('solved');
    }
  });

  it('reports a contradiction for touching pins', () => {
    const level = parseLevel(exampleText);
    let state = createEmptyState(level.puzzle.size);
    state = withCell(state, 0, 0, 'pin');
    state = withCell(state, 1, 1, 'pin');

    const next = findNextStep(level.puzzle, state);
    expect(next.kind).toBe('contradiction');
    expect(solve(level.puzzle, state).status).toBe('contradiction');
  });

  it('finds an occupied-unit crossing after a pin is placed', () => {
    const level = parseLevel(exampleText);
    let state = createEmptyState(level.puzzle.size);
    state = withCell(state, 0, 0, 'pin');

    const next = findNextStep(level.puzzle, state);
    expect(next.kind).toBe('step');
    if (next.kind === 'step') {
      expect(next.step.technique).toBe('D0.2');
      expect(next.step.crossings.length).toBeGreaterThan(0);
    }
  });

  it('finds a D2.2 line-cluster step', () => {
    const puzzle: Puzzle = {
      size: 5,
      connectivity: 'any',
      colors: [
        [0, 0, 1, 1, 1],
        [0, 0, 1, 1, 1],
        [0, 2, 3, 4, 1],
        [0, 2, 3, 4, 1],
        [0, 2, 3, 4, 1],
      ],
    };

    const step = findTechniqueStep(puzzle, createEmptyState(5), 'D2.2');
    expect(step).toBeDefined();
    expect(step?.technique).toBe('D2.2');
    expect(step?.crossings.length).toBeGreaterThan(0);
  });

  it('assigns 3-line and 4+-line clusters to D4/D5', () => {
    const threeLinePuzzle: Puzzle = {
      size: 6,
      connectivity: 'any',
      colors: [
        [0, 1, 2, 0, 1, 2],
        [0, 1, 2, 0, 1, 2],
        [0, 1, 2, 0, 1, 2],
        [0, 1, 2, 3, 4, 5],
        [3, 4, 5, 0, 1, 2],
        [2, 3, 4, 5, 0, 1],
      ],
    };
    const fourLinePuzzle: Puzzle = {
      size: 6,
      connectivity: 'any',
      colors: [
        [0, 1, 2, 3, 0, 1],
        [0, 1, 2, 3, 0, 1],
        [0, 1, 2, 3, 0, 1],
        [0, 1, 2, 3, 0, 1],
        [0, 1, 2, 3, 4, 5],
        [4, 5, 0, 1, 2, 3],
      ],
    };

    const d42 = findTechniqueStep(threeLinePuzzle, createEmptyState(6), 'D4.2');
    const d52 = findTechniqueStep(fourLinePuzzle, createEmptyState(6), 'D5.2');

    expect(d42?.technique).toBe('D4.2');
    expect(d42?.tier).toBe(4);
    expect(d52?.technique).toBe('D5.2');
    expect(d52?.tier).toBe(5);
  });

  it('finds a D7 contradiction on the example', () => {
    const level = parseLevel(exampleText);
    const step = findTechniqueStep(level.puzzle, createEmptyState(level.puzzle.size), 'D7');

    expect(step).toBeDefined();
    expect(step?.technique).toBe('D7');
    expect(step?.crossings.length).toBeGreaterThan(0);
    expect(step?.contradiction?.issues.length).toBeGreaterThan(0);
  });

  it('uses D3 and D6 on levels that need them', () => {
    const d3Level = parseLevel(
      readFileSync(new URL('../fixtures/generated-d3-8.kdoku', import.meta.url), 'utf8'),
    );
    const d6Level = parseLevel(
      readFileSync(new URL('../fixtures/generated-d6-8.kdoku', import.meta.url), 'utf8'),
    );
    const d3Result = solve(d3Level.puzzle, createEmptyState(d3Level.puzzle.size));
    const d6Result = solve(d6Level.puzzle, createEmptyState(d6Level.puzzle.size));
    const d3Techniques = new Set(d3Result.steps.map((step) => step.technique));
    const d6Techniques = new Set(d6Result.steps.map((step) => step.technique));
    const d3Step = d3Result.steps.find((step) => step.technique === 'D3');
    const d6Step = d6Result.steps.find((step) => step.technique === 'D6');

    expect(d3Result.status).toBe('solved');
    expect(d3Techniques.has('D3')).toBe(true);
    expect(d3Step?.contradiction).toBeDefined();
    expect(d3Step?.contradiction?.issues.length).toBeGreaterThan(0);
    expect(d3Step?.contradiction?.state.size).toBe(d3Level.puzzle.size);
    expect(d6Result.status).toBe('solved');
    expect(d6Techniques.has('D6')).toBe(true);
    expect(d6Step?.contradiction).toBeDefined();
    expect(d6Step?.contradiction?.issues.length).toBeGreaterThan(0);
    expect(d6Step?.contradiction?.state.size).toBe(d6Level.puzzle.size);
  });

  it('honors a technique-tier cap', () => {
    const level = parseLevel(
      readFileSync(new URL('../fixtures/generated-d1-8.kdoku', import.meta.url), 'utf8'),
    );
    const d0Only = solve(level.puzzle, createEmptyState(level.puzzle.size), { maxTier: 0 });
    const d1Cap = solve(level.puzzle, createEmptyState(level.puzzle.size), { maxTier: 1 });

    expect(d0Only.status).toBe('stuck');
    expect(d0Only.steps.every((step) => step.tier === 0)).toBe(true);
    expect(d1Cap.status).toBe('solved');
    expect(d1Cap.steps.every((step) => step.tier <= 1)).toBe(true);
  });

  it('can solve a prepared solved state without steps', () => {
    const level = parseLevel(exampleText);
    if (level.solution === undefined) {
      throw new Error('example should contain pins');
    }
    const state = stateFromSolution(level.puzzle.size, level.solution);
    const result = solve(level.puzzle, state);

    expect(result.status).toBe('solved');
    expect(result.tier).toBe(0);
    expect(result.steps).toEqual([]);
  });
});
