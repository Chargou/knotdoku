import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { GameSession, targetStatus } from '../../src/ui/session';
import { countCells } from '../../src/core/model';

const exampleText = readFileSync(new URL('../../levels/example-5.kdoku', import.meta.url), 'utf8');

function exampleSession(): GameSession {
  return new GameSession(parseLevel(exampleText));
}

describe('targetStatus', () => {
  it('toggles the primary and secondary actions', () => {
    expect(targetStatus('unknown', 'place')).toBe('pin');
    expect(targetStatus('pin', 'place')).toBe('unknown');
    expect(targetStatus('crossed', 'place')).toBe('pin');
    expect(targetStatus('unknown', 'cross')).toBe('crossed');
    expect(targetStatus('crossed', 'cross')).toBe('unknown');
    expect(targetStatus('pin', 'cross')).toBe('crossed');
  });
});

describe('GameSession', () => {
  it('starts empty and unsolved', () => {
    const session = exampleSession();
    expect(session.solved).toBe(false);
    expect(session.canUndo).toBe(false);
    expect(session.canRedo).toBe(false);
    expect(session.state.cells.every((status) => status === 'unknown')).toBe(true);
  });

  it('places, crosses, and toggles cells', () => {
    const session = exampleSession();

    expect(session.apply(0, 0)).toBe(true);
    expect(session.state.cells[0]).toBe('pin');
    expect(session.apply(0, 0)).toBe(true);
    expect(session.state.cells[0]).toBe('unknown');

    session.setMode('cross');
    expect(session.apply(0, 0)).toBe(true);
    expect(session.state.cells[0]).toBe('crossed');

    expect(session.apply(0, 1, true)).toBe(true);
    expect(session.state.cells[1]).toBe('pin');
  });

  it('undoes, redoes, and restarts', () => {
    const session = exampleSession();
    session.apply(0, 0);
    session.apply(1, 2);

    expect(session.canUndo).toBe(true);
    expect(session.undo()).toBe(true);
    expect(session.state.cells[7]).toBe('unknown');
    expect(session.canRedo).toBe(true);
    expect(session.redo()).toBe(true);
    expect(session.state.cells[7]).toBe('pin');

    session.restart();
    expect(session.state.cells.every((status) => status === 'unknown')).toBe(true);
    expect(session.canUndo).toBe(false);
    expect(session.canRedo).toBe(false);
  });

  it('solves the example', () => {
    const session = exampleSession();
    const level = session.level;
    if (level.solution === undefined) {
      throw new Error('example should contain pins');
    }
    for (let row = 0; row < level.puzzle.size; row += 1) {
      const column = level.solution[row];
      if (column === undefined) {
        throw new Error('missing solution column');
      }
      session.apply(row, column);
    }

    expect(session.conflicts).toEqual([]);
    expect(session.solved).toBe(true);
  });

  it('reports conflicts for duplicate and touching pins', () => {
    const session = exampleSession();
    session.apply(0, 0);
    session.apply(1, 0);

    const types = new Set(session.conflicts.map((conflict) => conflict.type));
    expect(types.has('column')).toBe(true);
    expect(types.has('touch')).toBe(true);
    expect(session.solved).toBe(false);
  });

  it('groups a move and auto-applied rules into one undo step', () => {
    const session = exampleSession();
    const result = session.applyWithAuto(0, 0, false, 0);

    expect(result.changed).toBe(true);
    expect(result.autoSteps.length).toBeGreaterThan(0);
    expect(session.solved).toBe(true);
    expect(session.canUndo).toBe(true);

    expect(session.undo()).toBe(true);
    expect(session.state.cells.every((status) => status === 'unknown')).toBe(true);
    expect(session.canUndo).toBe(false);

    expect(session.redo()).toBe(true);
    expect(session.solved).toBe(true);
  });

  it('leaves existing pins and crosses untouched while painting a stroke', () => {
    const session = exampleSession();
    session.apply(0, 0);

    session.setMode('cross');
    session.beginStroke();
    expect(session.paintStroke(0, 0).changed).toBe(false);
    expect(session.paintStroke(0, 1).changed).toBe(true);
    expect(session.paintStroke(0, 1).changed).toBe(false);
    expect(session.endStroke()).toBe(true);
    expect(session.state.cells[0]).toBe('pin');
    expect(session.state.cells[1]).toBe('crossed');

    session.setMode('place');
    session.beginStroke();
    expect(session.paintStroke(0, 1).changed).toBe(false);
    expect(session.paintStroke(0, 2).changed).toBe(true);
    expect(session.endStroke()).toBe(true);
    expect(session.state.cells[1]).toBe('crossed');
    expect(session.state.cells[2]).toBe('pin');

    expect(session.undo()).toBe(true);
    expect(session.state.cells[1]).toBe('crossed');
    expect(session.state.cells[2]).toBe('unknown');
  });

  it('erases matching marks along a drag stroke as one undo step', () => {
    const session = exampleSession();
    session.setMode('cross');
    expect(session.apply(0, 0)).toBe(true);
    expect(session.apply(0, 1)).toBe(true);
    expect(session.apply(0, 2)).toBe(true);
    session.setMode('place');
    expect(session.apply(1, 0)).toBe(true);

    session.setMode('cross');
    session.beginStroke();
    expect(session.paintStroke(0, 0).changed).toBe(true);
    expect(session.paintStroke(0, 1).changed).toBe(true);
    expect(session.paintStroke(0, 2).changed).toBe(true);
    // Erase strokes leave empty cells and the opposite mark type untouched.
    expect(session.paintStroke(0, 3).changed).toBe(false);
    expect(session.paintStroke(1, 0).changed).toBe(false);
    expect(session.endStroke()).toBe(true);

    expect(session.state.cells[0]).toBe('unknown');
    expect(session.state.cells[1]).toBe('unknown');
    expect(session.state.cells[2]).toBe('unknown');
    expect(session.state.cells[5]).toBe('pin');

    expect(session.undo()).toBe(true);
    expect(session.state.cells[0]).toBe('crossed');
    expect(session.state.cells[1]).toBe('crossed');
    expect(session.state.cells[2]).toBe('crossed');
    expect(session.state.cells[5]).toBe('pin');
  });

  it('shows the solution and undoes it', () => {
    const session = exampleSession();
    expect(session.showSolution()).toBe(true);
    expect(session.solved).toBe(true);
    expect(session.canUndo).toBe(true);

    expect(session.undo()).toBe(true);
    expect(session.state.cells.every((status) => status === 'unknown')).toBe(true);
  });

  it('skips forced placements but keeps applying crossing rules', () => {
    const session = exampleSession();
    session.setCrossingsOnlyAuto(true);
    const result = session.autoApply(1);

    // The first deduction on an empty board is a forced pin (color B). It must
    // not be placed, but the line-lock crossings that do not depend on it still
    // apply.
    expect(result.changed).toBe(true);
    expect(result.autoSteps.length).toBeGreaterThan(0);
    expect(countCells(session.state, 'pin')).toBe(0);
    expect(countCells(session.state, 'crossed')).toBeGreaterThan(0);
  });

  it('crosses only from pins already on the board', () => {
    const session = exampleSession();
    session.apply(0, 0);
    session.setCrossingsOnlyAuto(true);
    const result = session.autoApply(7);

    expect(result.changed).toBe(true);
    expect(countCells(session.state, 'pin')).toBe(1);
    expect(countCells(session.state, 'crossed')).toBeGreaterThan(0);
  });

  it('shows a provided solution even when the level has none stored', () => {
    const level = parseLevel(exampleText);
    const session = new GameSession({ puzzle: level.puzzle, solution: undefined });

    expect(session.showSolution([0, 2, 4, 1, 3])).toBe(true);
    expect(session.solved).toBe(true);
  });

  it('restores a saved board without an undo stack', () => {
    const session = exampleSession();
    session.apply(0, 0);
    session.restore({ size: 5, cells: Array.from({ length: 25 }, () => 'crossed') });

    expect(session.state.cells.every((status) => status === 'crossed')).toBe(true);
    expect(session.canUndo).toBe(false);
    expect(session.canRedo).toBe(false);
  });

  it('auto-applies the current board when a tier is selected', () => {
    const session = exampleSession();
    const result = session.autoApply(0);

    expect(result.changed).toBe(true);
    expect(result.autoSteps.length).toBeGreaterThan(0);
    expect(session.solved).toBe(true);

    session.undo();
    expect(session.state.cells.every((status) => status === 'unknown')).toBe(true);
  });
});
