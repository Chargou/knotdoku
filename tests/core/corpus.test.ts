import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { validateLevel } from '../../src/core/validation';

const levelsDirectory = 'levels';
const levelFiles = readdirSync(levelsDirectory)
  .filter((file) => file.endsWith('.kdoku'))
  .sort();
const validFiles = levelFiles.filter((file) => file !== 'meow7.kdoku');

describe('translated level corpus', () => {
  it('contains the expected official levels', () => {
    expect(validFiles).toEqual(
      expect.arrayContaining([
        'example-5.kdoku',
        'meow1.kdoku',
        'meow224.kdoku',
        'meow225.kdoku',
        'meow226.kdoku',
        'meow4.kdoku',
        'meow5.kdoku',
        'meow6.kdoku',
        'meow7correct.kdoku',
        'meowg1.kdoku',
      ]),
    );
  });

  it.each(validFiles)('%s is a valid unique official level', (file) => {
    const text = readFileSync(`${levelsDirectory}/${file}`, 'utf8');
    const level = parseLevel(text);
    const result = validateLevel(level);

    expect(result.issues).toEqual([]);
    expect(result.uniqueness?.status).toBe('unique');
    expect(level.solution).toBeDefined();
  });

  it('keeps the known-incorrect meow7 as a multi-solution fixture', () => {
    const text = readFileSync(`${levelsDirectory}/meow7.kdoku`, 'utf8');
    const level = parseLevel(text);
    const result = validateLevel(level, { official: false });

    expect(result.ok).toBe(false);
    expect(result.uniqueness?.status).toBe('multiple');
    expect(result.issues.some((issue) => issue.code === 'multiple-solutions')).toBe(true);
  });
});
