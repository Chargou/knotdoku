import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { boardStateFromSave, parseSave, validateSaveForLevel } from '../../src/core/save';
import { hashLevel } from '../../src/core/serialize';
import { isSolved } from '../../src/core/validation';

const exampleText = readFileSync(new URL('../../levels/example-5.kdoku', import.meta.url), 'utf8');
const exampleLevel = parseLevel(exampleText);

const validSave = JSON.stringify({
  format: 'knotdoku-save',
  version: 1,
  levelId: 'knot-example-5',
  levelHash: hashLevel(exampleLevel),
  size: 5,
  cells: ['*....', '..*..', '....*', '.*...', '...*.'],
  selected: { row: 0, column: 0 },
  mode: 'place',
  elapsedMs: 0,
});

describe('parseSave', () => {
  it('parses a valid save and converts it to a board state', () => {
    const save = parseSave(validSave);
    const level = parseLevel(exampleText);
    const state = boardStateFromSave(save);

    expect(save.size).toBe(5);
    expect(save.selected).toEqual({ row: 0, column: 0 });
    expect(isSolved(level.puzzle, state)).toBe(true);
    expect(validateSaveForLevel(save, level)).toEqual([]);
  });

  it('rejects invalid JSON', () => {
    expect(() => parseSave('{')).toThrow(/not valid JSON/);
  });

  it('rejects a wrong format or version', () => {
    expect(() => parseSave(JSON.stringify({ ...JSON.parse(validSave), format: 'other' }))).toThrow(
      /format/,
    );
    expect(() => parseSave(JSON.stringify({ ...JSON.parse(validSave), version: 2 }))).toThrow(
      /version/,
    );
  });

  it('rejects invalid cell characters and dimensions', () => {
    const badCell = JSON.parse(validSave) as Record<string, unknown>;
    badCell['cells'] = ['?....', '..*..', '....*', '.*...', '...*.'];
    expect(() => parseSave(JSON.stringify(badCell))).toThrow(/invalid cell character/);

    const badDimensions = JSON.parse(validSave) as Record<string, unknown>;
    badDimensions['cells'] = ['*....'];
    expect(() => parseSave(JSON.stringify(badDimensions))).toThrow(/array of 5 strings/);
  });

  it('rejects an out-of-range selection', () => {
    const badSelection = JSON.parse(validSave) as Record<string, unknown>;
    badSelection['selected'] = { row: 5, column: 0 };
    expect(() => parseSave(JSON.stringify(badSelection))).toThrow(/out of range/);
  });

  it('rejects an invalid mode', () => {
    const badMode = JSON.parse(validSave) as Record<string, unknown>;
    badMode['mode'] = 'maybe';
    expect(() => parseSave(JSON.stringify(badMode))).toThrow(/mode/);
  });

  it('reports a level id, size, or hash mismatch', () => {
    const save = parseSave(validSave);
    const wrongId = { ...save, levelId: 'other' };
    const wrongSize = { ...save, size: 6 };
    const wrongHash = { ...save, levelHash: '00000000' };

    expect(
      validateSaveForLevel(wrongId, exampleLevel).some(
        (entry) => entry.code === 'save-level-id-mismatch',
      ),
    ).toBe(true);
    expect(
      validateSaveForLevel(wrongSize, exampleLevel).some(
        (entry) => entry.code === 'save-size-mismatch',
      ),
    ).toBe(true);
    expect(
      validateSaveForLevel(wrongHash, exampleLevel).some(
        (entry) => entry.code === 'save-level-hash-mismatch',
      ),
    ).toBe(true);
  });

  it('allows conflicting in-progress pins in saves', () => {
    const save = parseSave(
      JSON.stringify({
        ...JSON.parse(validSave),
        cells: ['**...', '.....', '.....', '.....', '.....'],
      }),
    );
    expect(validateSaveForLevel(save, exampleLevel)).toEqual([]);
  });
});
