import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { boardStateFromSave, parseSave, validateSaveForLevel } from '../../src/core/save';
import { hashLevel, serializeLevel } from '../../src/core/serialize';

const exampleText = readFileSync('levels/example-5.kdoku', 'utf8');

describe('serializeLevel', () => {
  it('round-trips colours and solution', () => {
    const level = parseLevel(exampleText);
    const roundTripped = parseLevel(serializeLevel(level, 'round-trip'));

    expect(roundTripped.puzzle.size).toBe(level.puzzle.size);
    expect(roundTripped.puzzle.colors).toEqual(level.puzzle.colors);
    expect(roundTripped.solution).toEqual(level.solution);
  });

  it('builds a save bundle that matches a serialized level', () => {
    const level = parseLevel(exampleText);
    const text = serializeLevel(level, 'test-level');
    const roundTripped = parseLevel(text);
    const save = parseSave(
      JSON.stringify({
        format: 'knotdoku-save',
        version: 1,
        levelId: 'test-level',
        levelHash: hashLevel(level),
        size: 5,
        cells: ['*xxxx', 'xxxxx', 'xxxxx', 'xxxxx', 'xxxxx'],
        selected: { row: 0, column: 0 },
        mode: 'place',
      }),
    );

    expect(validateSaveForLevel(save, roundTripped)).toEqual([]);
    const state = boardStateFromSave(save);
    expect(state.cells[0]).toBe('pin');
    expect(state.cells[1]).toBe('crossed');
  });

  it('round-trips more than 26 colors', () => {
    const size = 27;
    const colors = Array.from({ length: size }, (_, row) => Array<number>(size).fill(row));
    const level = {
      puzzle: { size, colors, connectivity: 'connected4' as const },
      solution: undefined,
    };
    const roundTripped = parseLevel(serializeLevel(level, 'many-colors'));
    expect(roundTripped.puzzle.colors).toEqual(colors);
  });

  it('produces a stable hash per level', () => {
    const level = parseLevel(exampleText);
    expect(hashLevel(level)).toBe(hashLevel(level));
    expect(hashLevel(level)).toMatch(/^[0-9a-f]{8}$/);
  });
});
