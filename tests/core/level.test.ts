import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LevelParseError, parseLevel } from '../../src/core/level';

const exampleText = readFileSync(new URL('../../levels/example-5.kdoku', import.meta.url), 'utf8');

describe('parseLevel', () => {
  it('parses the example level', () => {
    const level = parseLevel(exampleText);

    expect(level.puzzle.size).toBe(5);
    expect(level.puzzle.id).toBe('knot-example-5');
    expect(level.puzzle.connectivity).toBe('connected4');
    expect(level.solution).toEqual([0, 2, 4, 1, 3]);
    expect(level.puzzle.colors).toEqual([
      [0, 0, 0, 0, 0],
      [1, 1, 2, 3, 3],
      [1, 3, 3, 3, 3],
      [1, 1, 1, 1, 1],
      [4, 4, 4, 4, 4],
    ]);
  });

  it('parses without pins and with regions any', () => {
    const level = parseLevel(`
      format knotdoku-level
      version 1
      size 2
      regions any

      colors
      AB
      BA
    `);

    expect(level.puzzle.size).toBe(2);
    expect(level.puzzle.connectivity).toBe('any');
    expect(level.solution).toBeUndefined();
  });

  it('ignores comments and grid whitespace', () => {
    const level = parseLevel(`
      # header
      format knotdoku-level
      version 1
      size 2

      colors
      A B
      B A
    `);

    expect(level.puzzle.colors).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it('normalizes lower-case color letters', () => {
    const level = parseLevel(`
      format knotdoku-level
      version 1
      size 2

      colors
      aa
      bb
    `);

    expect(level.puzzle.colors).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it('rejects a missing required header', () => {
    expect(() =>
      parseLevel(`
        format knotdoku-level
        version 1

        colors
        AB
        BA
      `),
    ).toThrow(LevelParseError);
  });

  it('rejects an unsupported format', () => {
    expect(() =>
      parseLevel(`
        format something-else
        version 1
        size 2

        colors
        AB
        BA
      `),
    ).toThrow(/unsupported format/);
  });

  it('rejects the wrong number of color rows', () => {
    expect(() =>
      parseLevel(`
        format knotdoku-level
        version 1
        size 2

        colors
        AB
      `),
    ).toThrow(/expected 2 color rows/);
  });

  it('rejects a wrong number of distinct colors', () => {
    expect(() =>
      parseLevel(`
        format knotdoku-level
        version 1
        size 2

        colors
        AA
        AA
      `),
    ).toThrow(/expected 2 distinct colors/);
  });

  it('rejects a pins row without exactly one pin', () => {
    expect(() =>
      parseLevel(`
        format knotdoku-level
        version 1
        size 2

        colors
        AB
        BA

        pins
        **
        ..
      `),
    ).toThrow(/exactly one pin/);
  });

  it('rejects pins before colors', () => {
    expect(() =>
      parseLevel(`
        format knotdoku-level
        version 1
        size 2

        pins
        *.
        ..

        colors
        AB
        BA
      `),
    ).toThrow(/before 'colors'/);
  });

  it('rejects unexpected trailing content', () => {
    expect(() =>
      parseLevel(`
        format knotdoku-level
        version 1
        size 2

        colors
        AB
        BA

        extra
      `),
    ).toThrow(/unexpected content/);
  });
});
