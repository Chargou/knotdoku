import { parseLevel } from './level';
import type { Level } from './model';

export type PackOrder = 'ordered' | 'unordered';

export interface PackLevelEntry {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly rating: string;
  readonly tags?: readonly string[];
  readonly text: string;
}

export interface KnotdokuPack {
  readonly format: 'knotdoku-pack';
  readonly version: 1;
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly order: PackOrder;
  readonly license: string;
  readonly generator?: {
    readonly version?: string;
    readonly createdAt?: string;
  };
  readonly levels: readonly PackLevelEntry[];
}

export interface PackValidationError {
  readonly path: string;
  readonly message: string;
}

export type PackValidationResult =
  | { readonly ok: true; readonly pack: KnotdokuPack }
  | { readonly ok: false; readonly errors: readonly PackValidationError[] };

const PACK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LEVEL_ID = /^[A-Za-z0-9_-]+$/;
const MAX_PACK_LEVELS = 5000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(
  value: unknown,
  path: string,
  errors: PackValidationError[],
  maxLength: number,
): string | undefined {
  if (typeof value !== 'string' || value.trim().length === 0) {
    errors.push({ path, message: 'expected a non-empty string' });
    return undefined;
  }
  if (value.length > maxLength) {
    errors.push({ path, message: `string exceeds ${maxLength} characters` });
    return undefined;
  }
  return value;
}

/** Structural validation for `*.kdokupack` JSON. Does not solve levels. */
export function validatePackData(value: unknown): PackValidationResult {
  const errors: PackValidationError[] = [];
  if (!isRecord(value)) {
    return { ok: false, errors: [{ path: '$', message: 'expected a JSON object' }] };
  }
  if (value.format !== 'knotdoku-pack') {
    errors.push({ path: '$.format', message: "expected 'knotdoku-pack'" });
  }
  if (value.version !== 1) {
    errors.push({ path: '$.version', message: 'expected version 1' });
  }
  const id = requiredString(value.id, '$.id', errors, 64);
  if (id !== undefined && !PACK_ID.test(id)) {
    errors.push({ path: '$.id', message: 'expected lowercase letters, digits, and hyphens' });
  }
  const title = requiredString(value.title, '$.title', errors, 200);
  const description = requiredString(value.description, '$.description', errors, 2000);
  if (value.order !== 'ordered' && value.order !== 'unordered') {
    errors.push({ path: '$.order', message: "expected 'ordered' or 'unordered'" });
  }
  const license = requiredString(value.license, '$.license', errors, 200);
  let generator: KnotdokuPack['generator'];
  if (value.generator !== undefined) {
    if (!isRecord(value.generator)) {
      errors.push({ path: '$.generator', message: 'expected an object' });
    } else {
      const version = value.generator.version;
      const createdAt = value.generator.createdAt;
      if (version !== undefined && typeof version !== 'string') {
        errors.push({ path: '$.generator.version', message: 'expected a string' });
      }
      if (createdAt !== undefined && typeof createdAt !== 'string') {
        errors.push({ path: '$.generator.createdAt', message: 'expected a string' });
      }
      generator = {
        ...(typeof version === 'string' ? { version } : {}),
        ...(typeof createdAt === 'string' ? { createdAt } : {}),
      };
    }
  }

  const levels: PackLevelEntry[] = [];
  if (!Array.isArray(value.levels)) {
    errors.push({ path: '$.levels', message: 'expected an array' });
  } else if (value.levels.length === 0) {
    errors.push({ path: '$.levels', message: 'pack must contain at least one level' });
  } else if (value.levels.length > MAX_PACK_LEVELS) {
    errors.push({ path: '$.levels', message: `pack exceeds ${MAX_PACK_LEVELS} levels` });
  } else {
    const seen = new Set<string>();
    for (let index = 0; index < value.levels.length; index += 1) {
      const raw = value.levels[index];
      const path = `$.levels[${index}]`;
      if (!isRecord(raw)) {
        errors.push({ path, message: 'expected an object' });
        continue;
      }
      const levelId = requiredString(raw.id, `${path}.id`, errors, 128);
      if (levelId !== undefined) {
        if (!LEVEL_ID.test(levelId)) {
          errors.push({
            path: `${path}.id`,
            message: 'expected letters, digits, underscores, or hyphens',
          });
        }
        if (seen.has(levelId)) {
          errors.push({ path: `${path}.id`, message: `duplicate level id '${levelId}'` });
        }
        seen.add(levelId);
      }
      const name = requiredString(raw.name, `${path}.name`, errors, 200);
      const size = raw.size;
      if (!Number.isInteger(size) || (typeof size === 'number' && (size < 5 || size > 36))) {
        errors.push({ path: `${path}.size`, message: 'expected an integer from 5 to 36' });
      }
      const rating = requiredString(raw.rating, `${path}.rating`, errors, 32);
      const text = requiredString(raw.text, `${path}.text`, errors, 5_000_000);
      let tags: readonly string[] | undefined;
      if (raw.tags !== undefined) {
        if (
          !Array.isArray(raw.tags) ||
          raw.tags.length > 32 ||
          raw.tags.some((tag) => typeof tag !== 'string' || tag.length > 64)
        ) {
          errors.push({ path: `${path}.tags`, message: 'expected an array of short strings' });
        } else {
          tags = raw.tags as string[];
        }
      }
      if (
        levelId !== undefined &&
        name !== undefined &&
        typeof size === 'number' &&
        rating !== undefined &&
        text !== undefined
      ) {
        levels.push({
          id: levelId,
          name,
          size,
          rating,
          ...(tags === undefined ? {} : { tags }),
          text,
        });
      }
    }
  }

  if (
    errors.length > 0 ||
    id === undefined ||
    title === undefined ||
    description === undefined ||
    license === undefined ||
    (value.order !== 'ordered' && value.order !== 'unordered')
  ) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    pack: {
      format: 'knotdoku-pack',
      version: 1,
      id,
      title,
      description,
      order: value.order,
      license,
      ...(generator === undefined ? {} : { generator }),
      levels,
    },
  };
}

export function parsePackJson(text: string): PackValidationResult {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    return {
      ok: false,
      errors: [
        {
          path: '$',
          message: `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
        },
      ],
    };
  }
  return validatePackData(value);
}

/** Parses an entry's knotdoku-level text and verifies its declared size. */
export function parsePackLevel(entry: PackLevelEntry): Level {
  const level = parseLevel(entry.text);
  if (level.puzzle.size !== entry.size) {
    throw new Error(
      `pack level '${entry.id}' declares size ${entry.size} but contains size ${level.puzzle.size}`,
    );
  }
  return level;
}
