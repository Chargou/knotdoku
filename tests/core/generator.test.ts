import { describe, expect, it } from 'vitest';
import {
  generateConnected,
  generateRated,
  generateRowBand,
  generateTargeted,
} from '../../src/core/generator';
import { validateLevel } from '../../src/core/validation';

describe('row-band generator prototype', () => {
  it('generates a valid unique small level', () => {
    const result = generateRowBand({ size: 5, seed: 1, maxAttempts: 20 });
    expect(result.status).toBe('found');
    expect(result.metrics.finalRainbow).toBe(1);
    if (result.level === undefined) {
      throw new Error('expected a generated level');
    }

    const validation = validateLevel(result.level);
    expect(validation.ok).toBe(true);
    expect(validation.uniqueness?.status).toBe('unique');
  });

  it('generates an 8x8 unique level from the row-band repair prototype', () => {
    const result = generateRowBand({ size: 8, seed: 2, maxAttempts: 10 });
    expect(result.status).toBe('found');
    if (result.level === undefined) {
      throw new Error('expected a generated level');
    }

    const validation = validateLevel(result.level);
    expect(validation.ok).toBe(true);
    expect(validation.uniqueness?.status).toBe('unique');
    expect(result.level.puzzle.size).toBe(8);
  });

  it('generates a connected-growth level with small regions', () => {
    const result = generateConnected({ size: 7, seed: 2, maxAttempts: 20, rateResult: true });
    expect(result.status).toBe('found');
    if (result.level === undefined) {
      throw new Error('expected a connected-growth level');
    }

    const level = result.level;
    const validation = validateLevel(level);
    expect(validation.ok).toBe(true);
    expect(validation.uniqueness?.status).toBe('unique');
    const sizes = Array.from(
      { length: 7 },
      (_, color) => level.puzzle.colors.flat().filter((cellColor) => cellColor === color).length,
    );
    expect(Math.min(...sizes)).toBeLessThanOrEqual(2);
    expect(result.rating?.status).toBe('rated');
  });

  it('generates an 8x8 connected-growth level', () => {
    const result = generateConnected({ size: 8, seed: 2, maxAttempts: 10 });
    expect(result.status).toBe('found');
    if (result.level === undefined) {
      throw new Error('expected a connected-growth level');
    }
    const validation = validateLevel(result.level);
    expect(validation.ok).toBe(true);
    expect(validation.uniqueness?.status).toBe('unique');
  });

  it('generates a unique 9x9 level with targeted repair', () => {
    const result = generateTargeted({ size: 9, seed: 1, maxAttempts: 5, rateResult: true });
    expect(result.status).toBe('found');
    if (result.level === undefined) {
      throw new Error('expected a targeted level');
    }
    const validation = validateLevel(result.level);
    expect(validation.ok).toBe(true);
    expect(validation.uniqueness?.status).toBe('unique');
    expect(result.rating?.status).toBe('rated');
  });

  it('generates a unique 11x11 level with targeted repair', () => {
    const result = generateTargeted({ size: 11, seed: 4, maxAttempts: 5 });
    expect(result.status).toBe('found');
    if (result.level === undefined) {
      throw new Error('expected a targeted level');
    }
    const validation = validateLevel(result.level);
    expect(validation.ok).toBe(true);
    expect(validation.uniqueness?.status).toBe('unique');
    expect(result.level.puzzle.size).toBe(11);
  });

  it('supports wavy and extreme growth modes', () => {
    const wavy = generateTargeted({
      size: 9,
      seed: 1,
      maxAttempts: 5,
      seedMode: 'wavy',
      rateResult: true,
    });
    const extreme = generateTargeted({
      size: 9,
      seed: 1,
      maxAttempts: 5,
      growthMode: 'extreme',
      rateResult: true,
    });
    const sprawl = generateTargeted({
      size: 9,
      seed: 1,
      maxAttempts: 5,
      seedMode: 'sprawl',
      growthMode: 'extreme',
      rateResult: true,
    });
    const maze = generateTargeted({
      size: 9,
      seed: 2,
      maxAttempts: 5,
      seedMode: 'maze',
      growthMode: 'varied',
      rateResult: true,
    });

    expect(wavy.status).toBe('found');
    expect(extreme.status).toBe('found');
    expect(sprawl.status).toBe('found');
    expect(maze.status).toBe('found');
    if (
      wavy.level === undefined ||
      extreme.level === undefined ||
      sprawl.level === undefined ||
      maze.level === undefined
    ) {
      throw new Error('expected generated levels');
    }
    expect(validateLevel(wavy.level).uniqueness?.status).toBe('unique');
    expect(validateLevel(extreme.level).uniqueness?.status).toBe('unique');
    expect(validateLevel(sprawl.level).uniqueness?.status).toBe('unique');
    expect(validateLevel(maze.level).uniqueness?.status).toBe('unique');
    expect(wavy.rating?.status).toBe('rated');
    expect(extreme.rating?.status).toBe('rated');
    expect(sprawl.rating?.status).toBe('rated');
    expect(maze.rating?.status).toBe('rated');
  });

  it('supports Hamiltonian-path and spiral seeds', () => {
    const path = generateTargeted({
      size: 9,
      seed: 1,
      maxAttempts: 5,
      seedMode: 'path',
      rateResult: true,
    });
    const spiral = generateTargeted({
      size: 9,
      seed: 1,
      maxAttempts: 5,
      seedMode: 'spiral',
      rateResult: true,
    });

    expect(path.status).toBe('found');
    expect(spiral.status).toBe('found');
    if (path.level === undefined || spiral.level === undefined) {
      throw new Error('expected generated levels');
    }
    expect(validateLevel(path.level).uniqueness?.status).toBe('unique');
    expect(validateLevel(spiral.level).uniqueness?.status).toBe('unique');
    expect(path.rating?.status).toBe('rated');
    expect(spiral.rating?.status).toBe('rated');
  });

  it('can hill-climb toward a requested rating', () => {
    const result = generateRated({
      size: 9,
      seed: 1,
      targetTier: 4,
      maxCandidates: 2,
      maxHillMoves: 100,
      rateResult: true,
    });
    expect(result.status).toBe('found');
    if (result.level === undefined || result.rating === undefined) {
      throw new Error('expected a rated level');
    }
    const validation = validateLevel(result.level);
    expect(validation.ok).toBe(true);
    expect(validation.uniqueness?.status).toBe('unique');
    expect(result.rating.max || Number(String(result.rating.rating).replace('D', '')) >= 4).toBe(
      true,
    );
  });

  it('supports lookahead and warm restarts while targeting a rating', () => {
    const result = generateRated({
      size: 8,
      seed: 1,
      targetTier: 3,
      maxCandidates: 2,
      maxHillMoves: 20,
      lookahead: 2,
      warmRestarts: 1,
      rateResult: true,
    });
    expect(result.status).toBe('found');
    if (result.level === undefined || result.rating === undefined) {
      throw new Error('expected a rated level');
    }
    const validation = validateLevel(result.level);
    expect(validation.ok).toBe(true);
    expect(validation.uniqueness?.status).toBe('unique');
    expect(result.rating.status).toBe('rated');
  });

  it('is deterministic for a fixed seed', () => {
    const first = generateRowBand({ size: 6, seed: 2, maxAttempts: 20 });
    const second = generateRowBand({ size: 6, seed: 2, maxAttempts: 20 });

    expect(first.status).toBe('found');
    expect(second.status).toBe('found');
    expect(first.level?.puzzle.colors).toEqual(second.level?.puzzle.colors);
    expect(first.level?.solution).toEqual(second.level?.solution);
  });

  it('can attach a rating', () => {
    const result = generateRowBand({ size: 5, seed: 1, maxAttempts: 20, rateResult: true });

    expect(result.status).toBe('found');
    expect(result.rating?.status).toBe('rated');
    expect(result.rating?.max).toBe(false);
  });

  it('rejects sizes below the official minimum', () => {
    const result = generateRowBand({ size: 4, seed: 1 });
    expect(result.status).toBe('unsupported');
    expect(result.level).toBeUndefined();
  });
});
