import type { BoardState, CellStatus, Level } from './model';
import { hashLevel } from './serialize';
import type { ValidationIssue } from './validation';

export type SaveMode = 'place' | 'cross';

export interface SaveSelection {
  readonly row: number;
  readonly column: number;
}

export interface SaveState {
  readonly format: 'knotdoku-save';
  readonly version: 1;
  readonly levelId: string;
  readonly levelHash: string;
  readonly size: number;
  readonly cells: readonly string[];
  readonly selected?: SaveSelection;
  readonly mode: SaveMode;
  readonly elapsedMs?: number;
}

export class SaveParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaveParseError';
  }
}

const CELL_CHARACTER = /^[.*x]$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new SaveParseError(`'${key}' must be a non-empty string`);
  }
  return value;
}

function requiredSize(record: Record<string, unknown>): number {
  const value = record['size'];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new SaveParseError("'size' must be a positive safe integer");
  }
  return value;
}

function parseCells(record: Record<string, unknown>, size: number): string[] {
  const value = record['cells'];
  if (!Array.isArray(value) || value.length !== size) {
    throw new SaveParseError(`'cells' must be an array of ${size} strings`);
  }
  const cells: string[] = [];
  for (let row = 0; row < size; row += 1) {
    const rowValue = value[row];
    if (typeof rowValue !== 'string') {
      throw new SaveParseError(`cells row ${row} must be a string`);
    }
    if (rowValue.length !== size) {
      throw new SaveParseError(`cells row ${row} must contain ${size} characters`);
    }
    for (const character of rowValue) {
      if (!CELL_CHARACTER.test(character)) {
        throw new SaveParseError(`invalid cell character '${character}' in row ${row}`);
      }
    }
    cells.push(rowValue);
  }
  return cells;
}

function parseSelected(record: Record<string, unknown>, size: number): SaveSelection | undefined {
  const value = record['selected'];
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value)) {
    throw new SaveParseError("'selected' must be an object");
  }
  const row = value['row'];
  const column = value['column'];
  if (typeof row !== 'number' || !Number.isInteger(row) || row < 0 || row >= size) {
    throw new SaveParseError("'selected.row' is out of range");
  }
  if (typeof column !== 'number' || !Number.isInteger(column) || column < 0 || column >= size) {
    throw new SaveParseError("'selected.column' is out of range");
  }
  return { row, column };
}

function parseMode(record: Record<string, unknown>): SaveMode {
  const value = record['mode'];
  if (value === 'place' || value === 'cross') {
    return value;
  }
  throw new SaveParseError("'mode' must be 'place' or 'cross'");
}

function parseElapsed(record: Record<string, unknown>): number | undefined {
  const value = record['elapsedMs'];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new SaveParseError("'elapsedMs' must be a non-negative finite number");
  }
  return value;
}

export function parseSaveObject(value: unknown): SaveState {
  if (!isRecord(value)) {
    throw new SaveParseError('save must be a JSON object');
  }
  if (value['format'] !== 'knotdoku-save') {
    throw new SaveParseError("'format' must be 'knotdoku-save'");
  }
  if (value['version'] !== 1) {
    throw new SaveParseError("'version' must be 1");
  }

  const levelId = requiredString(value, 'levelId');
  const levelHash = requiredString(value, 'levelHash');
  const size = requiredSize(value);
  const cells = parseCells(value, size);
  const selected = parseSelected(value, size);
  const mode = parseMode(value);
  const elapsedMs = parseElapsed(value);

  return {
    format: 'knotdoku-save',
    version: 1,
    levelId,
    levelHash,
    size,
    cells,
    ...(selected === undefined ? {} : { selected }),
    mode,
    ...(elapsedMs === undefined ? {} : { elapsedMs }),
  };
}

export function parseSave(text: string): SaveState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SaveParseError('save is not valid JSON');
  }
  return parseSaveObject(parsed);
}

const SAVE_STATUS: Readonly<Record<string, CellStatus>> = {
  '.': 'unknown',
  '*': 'pin',
  x: 'crossed',
};

export function boardStateFromSave(save: SaveState): BoardState {
  const cells: CellStatus[] = [];
  for (const row of save.cells) {
    for (const character of row) {
      const status = SAVE_STATUS[character];
      if (status === undefined) {
        throw new SaveParseError(`invalid cell character '${character}'`);
      }
      cells.push(status);
    }
  }
  return { size: save.size, cells };
}

export function validateSaveForLevel(save: SaveState, level: Level): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (save.size !== level.puzzle.size) {
    issues.push({
      code: 'save-size-mismatch',
      message: `save size ${save.size} does not match level size ${level.puzzle.size}`,
    });
  }
  if (level.puzzle.id !== undefined && save.levelId !== level.puzzle.id) {
    issues.push({
      code: 'save-level-id-mismatch',
      message: `save levelId '${save.levelId}' does not match level id '${level.puzzle.id}'`,
    });
  }
  const expectedHash = hashLevel(level);
  if (save.levelHash !== expectedHash) {
    issues.push({
      code: 'save-level-hash-mismatch',
      message: `save levelHash '${save.levelHash}' does not match level hash '${expectedHash}'`,
    });
  }
  return issues;
}
