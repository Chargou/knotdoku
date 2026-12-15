import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../src/core/level';
import { validateLevel } from '../../src/core/validation';

const levelsDirectory = 'levels';
const levelFiles = readdirSync(levelsDirectory)
  .filter((file) => file.endsWith('.kdoku'))
  .sort();

describe('bundled levels', () => {
  it('contains the expected official levels', () => {
    expect(levelFiles).toEqual(['example-5.kdoku']);
  });

  it.each(levelFiles)('%s is a valid unique official level', (file) => {
    const text = readFileSync(`${levelsDirectory}/${file}`, 'utf8');
    const level = parseLevel(text);
    const result = validateLevel(level);

    expect(result.issues).toEqual([]);
    expect(result.uniqueness?.status).toBe('unique');
  });

  it('rejects the multi-solution test fixture', () => {
    const text = readFileSync('tests/fixtures/multi-solution-5.kdoku', 'utf8');
    const level = parseLevel(text);
    const result = validateLevel(level, { official: false });

    expect(result.ok).toBe(false);
    expect(result.uniqueness?.status).toBe('multiple');
    expect(result.issues.some((issue) => issue.code === 'multiple-solutions')).toBe(true);
  });
});
