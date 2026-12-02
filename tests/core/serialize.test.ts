import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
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

  it('produces a stable hash per level', () => {
    const level = parseLevel(exampleText);
    expect(hashLevel(level)).toBe(hashLevel(level));
    expect(hashLevel(level)).toMatch(/^[0-9a-f]{8}$/);
  });
});
