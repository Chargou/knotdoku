import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePackJson, parsePackLevel, validatePackData } from '../../src/core/pack';

function examplePack(): Record<string, unknown> {
  const text = readFileSync('levels/example-5.kdoku', 'utf8');
  return {
    format: 'knotdoku-pack',
    version: 1,
    id: 'test-pack',
    title: 'Test Pack',
    description: 'A test pack.',
    order: 'ordered',
    license: 'GPL-3.0-or-later',
    generator: { version: '1.2.0-dev', createdAt: '2026-12-29T00:00:00.000Z' },
    levels: [
      {
        id: 'example-5',
        name: 'Example 5×5',
        size: 5,
        rating: 'D2',
        tags: ['D2', 'connected', 'varied'],
        text,
      },
    ],
  };
}

describe('pack format', () => {
  it('accepts a valid pack file', () => {
    const result = validatePackData(examplePack());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pack.id).toBe('test-pack');
    expect(result.pack.levels).toHaveLength(1);
    const level = parsePackLevel(result.pack.levels[0]!);
    expect(level.puzzle.size).toBe(5);
  });

  it('rejects malformed metadata and duplicate level ids', () => {
    const pack = examplePack();
    pack.format = 'other';
    pack.id = 'Bad Id';
    pack.levels = [
      { id: 'dup', name: 'One', size: 5, rating: 'D2', text: 'x' },
      { id: 'dup', name: 'Two', size: 5, rating: 'D2', text: 'y' },
    ];
    const result = validatePackData(pack);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const paths = result.errors.map((error) => error.path);
    expect(paths).toContain('$.format');
    expect(paths).toContain('$.id');
    expect(paths).toContain('$.levels[1].id');
  });

  it('rejects invalid JSON and empty pack levels', () => {
    expect(parsePackJson('not json').ok).toBe(false);
    const pack = examplePack();
    pack.levels = [];
    const result = validatePackData(pack);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((error) => error.path === '$.levels')).toBe(true);
  });

  it('rejects a level whose declared size does not match its text', () => {
    const result = validatePackData(examplePack());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(() => parsePackLevel({ ...result.pack.levels[0]!, size: 6 })).toThrow(/declares size 6/);
  });
});
