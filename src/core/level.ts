import type { Level, Puzzle, RegionConnectivity } from './model';

const ALLOWED_HEADER_KEYS = new Set(['format', 'version', 'id', 'size', 'regions']);
const COLOR_CHARACTER = /^[0-9A-Za-z]$/;
const PIN_CHARACTER = /^[.*]$/;

interface SourceLine {
  readonly text: string;
  readonly line: number;
}

export class LevelParseError extends Error {
  readonly line: number | undefined;

  constructor(message: string, line?: number) {
    super(line === undefined ? message : `line ${line}: ${message}`);
    this.name = 'LevelParseError';
    this.line = line;
  }
}

function collectSourceLines(text: string): SourceLine[] {
  const lines: SourceLine[] = [];
  const rawLines = text.split(/\r?\n/);
  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index] ?? '';
    const withoutComment = raw.split('#', 1)[0] ?? '';
    const trimmed = withoutComment.trim();
    if (trimmed.length > 0) {
      lines.push({ text: trimmed, line: index + 1 });
    }
  }
  return lines;
}

function headerValue(
  header: ReadonlyMap<string, string>,
  key: string,
  required: boolean,
): string | undefined {
  const value = header.get(key);
  if (value === undefined || value.length === 0) {
    if (required) {
      throw new LevelParseError(`missing required header '${key}'`);
    }
    return undefined;
  }
  return value;
}

function parseSize(value: string | undefined): number {
  if (value === undefined || !/^\d+$/.test(value)) {
    throw new LevelParseError(`invalid size '${value ?? ''}': expected a positive integer`);
  }
  const size = Number(value);
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new LevelParseError(`invalid size '${value}': expected a positive safe integer`);
  }
  return size;
}

function parseConnectivity(value: string | undefined): RegionConnectivity {
  if (value === undefined) {
    return 'connected4';
  }
  if (value === 'connected4' || value === 'any') {
    return value;
  }
  throw new LevelParseError(`invalid regions value '${value}': expected 'connected4' or 'any'`);
}

function compactGridLine(entry: SourceLine, size: number, section: string): string {
  const compact = entry.text.replace(/[ \t]/g, '');
  if (compact.length !== size) {
    throw new LevelParseError(
      `${section} row has ${compact.length} cells; expected ${size}`,
      entry.line,
    );
  }
  return compact;
}

export function parseLevel(text: string): Level {
  const lines = collectSourceLines(text);
  if (lines.length === 0) {
    throw new LevelParseError('empty level file');
  }

  const header = new Map<string, string>();
  let index = 0;

  while (index < lines.length) {
    const entry = lines[index];
    if (entry === undefined) {
      break;
    }
    const textValue = entry.text;

    if (textValue === 'colors') {
      break;
    }
    if (textValue === 'pins') {
      throw new LevelParseError("'pins' cannot appear before 'colors'", entry.line);
    }

    const firstWhitespace = textValue.search(/\s/);
    const key = firstWhitespace === -1 ? textValue : textValue.slice(0, firstWhitespace);
    const value = firstWhitespace === -1 ? '' : textValue.slice(firstWhitespace + 1).trim();

    if (!ALLOWED_HEADER_KEYS.has(key)) {
      throw new LevelParseError(`unknown header key '${key}'`, entry.line);
    }
    if (header.has(key)) {
      throw new LevelParseError(`duplicate header key '${key}'`, entry.line);
    }
    header.set(key, value);
    index += 1;
  }

  const format = headerValue(header, 'format', true);
  if (format !== 'knotdoku-level') {
    throw new LevelParseError(`unsupported format '${format ?? ''}'`);
  }

  const version = headerValue(header, 'version', true);
  if (version !== '1') {
    throw new LevelParseError(`unsupported format version '${version ?? ''}'`);
  }

  const size = parseSize(headerValue(header, 'size', true));
  const connectivity = parseConnectivity(headerValue(header, 'regions', false));
  const id = headerValue(header, 'id', false);

  const colorsLine = lines[index];
  if (colorsLine === undefined || colorsLine.text !== 'colors') {
    throw new LevelParseError("missing 'colors' section");
  }
  index += 1;

  const colorRows: string[] = [];
  for (let row = 0; row < size; row += 1) {
    const entry = lines[index];
    if (entry === undefined) {
      throw new LevelParseError(`expected ${size} color rows, found ${row}`);
    }
    colorRows.push(compactGridLine(entry, size, 'colors'));
    index += 1;
  }

  const colorIds = new Map<string, number>();
  const colors: number[][] = colorRows.map((row) => {
    const result: number[] = [];
    for (const rawCharacter of row) {
      const character = rawCharacter.toUpperCase();
      if (!COLOR_CHARACTER.test(character)) {
        throw new LevelParseError(`invalid color character '${rawCharacter}'`);
      }
      let colorId = colorIds.get(character);
      if (colorId === undefined) {
        colorId = colorIds.size;
        colorIds.set(character, colorId);
      }
      result.push(colorId);
    }
    return result;
  });

  if (colorIds.size !== size) {
    throw new LevelParseError(
      `expected ${size} distinct colors, found ${colorIds.size}`,
      colorsLine.line,
    );
  }

  let solution: number[] | undefined;
  const pinsLine = lines[index];
  if (pinsLine !== undefined) {
    if (pinsLine.text !== 'pins') {
      throw new LevelParseError(`unexpected content '${pinsLine.text}'`, pinsLine.line);
    }
    index += 1;

    solution = [];
    for (let row = 0; row < size; row += 1) {
      const entry = lines[index];
      if (entry === undefined) {
        throw new LevelParseError(`expected ${size} pin rows, found ${row}`);
      }
      const compact = compactGridLine(entry, size, 'pins');
      for (const character of compact) {
        if (!PIN_CHARACTER.test(character)) {
          throw new LevelParseError(`invalid pin character '${character}'`, entry.line);
        }
      }
      const pinColumns: number[] = [];
      for (let column = 0; column < compact.length; column += 1) {
        if (compact[column] === '*') {
          pinColumns.push(column);
        }
      }
      if (pinColumns.length !== 1) {
        throw new LevelParseError(
          `pins row must contain exactly one pin; found ${pinColumns.length}`,
          entry.line,
        );
      }
      const pinColumn = pinColumns[0];
      if (pinColumn === undefined) {
        throw new LevelParseError('internal error: missing pin column', entry.line);
      }
      solution.push(pinColumn);
      index += 1;
    }
  }

  const extra = lines[index];
  if (extra !== undefined) {
    throw new LevelParseError(`unexpected content '${extra.text}'`, extra.line);
  }

  const puzzle: Puzzle = {
    size,
    colors,
    connectivity,
    ...(id === undefined ? {} : { id }),
  };

  return { puzzle, solution };
}
