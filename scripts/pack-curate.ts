import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseLevel } from '../src/core/level';
import type { Level } from '../src/core/model';
import { rate, ratingLabel, ratingScore } from '../src/core/rating';
import { serializeLevel } from '../src/core/serialize';
import { validateLevel } from '../src/core/validation';
import { canonicalPartitionKey, packFileText, shapeStats } from './pack-utils';
import type { KnotdokuPack, PackLevelEntry } from './pack-utils';

type Pool = 'tricky' | 'd6' | 'd7' | 'outliers' | 'the100' | 'd8';

export interface StagedEntry {
  readonly jobId: string;
  readonly bucketId: string;
  readonly pool: Pool | null;
  readonly accepted: boolean;
  readonly duplicate: boolean;
  readonly size: number;
  readonly seed: number;
  readonly seedMode: string;
  readonly growthMode: string;
  readonly targetTier: number;
  readonly status: string;
  readonly rating: string | null;
  readonly score: number | null;
  readonly max: boolean | null;
  readonly work: number | null;
  readonly ms: number;
  readonly canonical: string | null;
  readonly file: string | null;
  readonly reason?: string;
}

export interface StagedLevel {
  readonly entry: StagedEntry;
  readonly level: Level;
  readonly canonical: string;
  readonly rating: string;
  readonly score: number;
}

interface CliOptions {
  readonly stage: string;
  readonly outDir: string;
  readonly pack: 'tricky' | 'd6-d7' | 'outliers' | 'the-100' | 'd8';
  readonly target: Readonly<Record<string, number>>;
  readonly verify: boolean;
  readonly selection: string | undefined;
}

function parseCli(argv: string[]): CliOptions {
  const get = (name: string, fallback: string): string => {
    const prefix = `--${name}=`;
    const found = argv.find((arg) => arg.startsWith(prefix));
    return found === undefined ? fallback : found.slice(prefix.length);
  };
  const targetSpec = get('target', '');
  const target: Record<string, number> = {};
  for (const part of targetSpec.split(',')) {
    if (part.trim() === '') continue;
    const [key, value] = part.split('=');
    if (key !== undefined && value !== undefined && Number.isFinite(Number(value))) {
      target[key] = Number(value);
    }
  }
  const pack = get('pack', 'tricky');
  if (
    pack !== 'tricky' &&
    pack !== 'd6-d7' &&
    pack !== 'outliers' &&
    pack !== 'the-100' &&
    pack !== 'd8'
  ) {
    throw new Error(`unknown pack '${pack}'`);
  }
  return {
    stage: resolve(get('stage', '.pack-staging/pools')),
    outDir: resolve(get('outdir', 'levels/packs')),
    pack,
    target,
    verify: get('verify', '1') !== '0',
    selection: get('selection', '') || undefined,
  };
}

export function readEntries(stage: string): StagedEntry[] {
  const logPath = join(stage, 'jobs.jsonl');
  if (!existsSync(logPath)) {
    throw new Error(`missing staging log ${logPath}`);
  }
  const entries: StagedEntry[] = [];
  const seen = new Set<string>();
  for (const line of readFileSync(logPath, 'utf8').split('\n')) {
    if (line.trim() === '') continue;
    const entry = JSON.parse(line) as StagedEntry;
    if (seen.has(entry.jobId)) continue;
    seen.add(entry.jobId);
    entries.push(entry);
  }
  return entries;
}

export function loadStagedLevels(stage: string): StagedLevel[] {
  const results: StagedLevel[] = [];
  for (const entry of readEntries(stage)) {
    if (!entry.accepted || entry.file === null || entry.pool === null) continue;
    const size = entry.size;
    const file = join(stage, entry.file);
    if (!existsSync(file)) continue;
    let level: Level;
    try {
      level = parseLevel(readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    if (level.puzzle.size !== size || level.solution === undefined) continue;
    const canonical = canonicalPartitionKey(level.puzzle);
    if (entry.canonical !== null && entry.canonical !== canonical) continue;
    const ratingResult =
      entry.rating === null || entry.score === null
        ? rate(level.puzzle, { assumeUnique: true })
        : undefined;
    const rating =
      entry.rating ?? (ratingResult === undefined ? 'unknown' : ratingLabel(ratingResult));
    const score = entry.score ?? (ratingResult === undefined ? -1 : ratingScore(ratingResult));
    results.push({ entry, level, canonical, rating, score });
  }
  return results;
}

export function verifyStaged(level: StagedLevel): boolean {
  const validation = validateLevel(level.level);
  if (!validation.ok) {
    console.error(
      `invalid ${level.entry.jobId}:`,
      validation.issues.map((issue) => issue.code),
    );
    return false;
  }
  const rated = rate(level.level.puzzle, { assumeUnique: true });
  if (ratingLabel(rated) !== level.rating || ratingScore(rated) !== level.score) {
    console.error(
      `rating mismatch ${level.entry.jobId}: ${level.rating}/${level.score} vs ${ratingLabel(rated)}`,
    );
    return false;
  }
  return true;
}

export function makeEntry(
  level: StagedLevel,
  id: string,
  name: string,
  tags: readonly string[],
): PackLevelEntry {
  return {
    id,
    name,
    size: level.level.puzzle.size,
    rating: level.rating,
    tags,
    text: serializeLevel(level.level, id),
  };
}

export function generatorMetadata(): { readonly version?: string; readonly createdAt?: string } {
  return {
    version: '1.2.0-dev',
    createdAt: new Date().toISOString(),
  };
}

export function writePack(outDir: string, pack: KnotdokuPack): void {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `${pack.id}.kdokupack`);
  writeFileSync(file, packFileText(pack), 'utf8');
  const levelsText = pack.levels.map((level) => level.text).join('\n');
  const hashes = pack.levels.map((level) => level.text.length);
  console.log(
    `wrote ${file}: ${pack.levels.length} levels, ${(levelsText.length / 1024).toFixed(1)} KiB, min text ${Math.min(...hashes)} max text ${Math.max(...hashes)}`,
  );
}

export function existingCanonicalKeys(outDir: string, excludePackId?: string): Set<string> {
  const keys = new Set<string>();
  if (!existsSync(outDir)) return keys;
  for (const file of [
    'tricky-8-12.kdokupack',
    'd6-d7.kdokupack',
    'outliers.kdokupack',
    'the-100.kdokupack',
  ]) {
    if (excludePackId !== undefined && file === `${excludePackId}.kdokupack`) continue;
    const path = join(outDir, file);
    if (!existsSync(path)) continue;
    const pack = JSON.parse(readFileSync(path, 'utf8')) as KnotdokuPack;
    for (const entry of pack.levels) {
      keys.add(canonicalPartitionKey(parseLevel(entry.text).puzzle));
    }
  }
  return keys;
}

function selectByTarget(
  levels: readonly StagedLevel[],
  target: Readonly<Record<string, number>>,
  used: Set<string>,
  splitByScore: boolean,
): StagedLevel[] {
  const groups = new Map<string, StagedLevel[]>();
  for (const level of levels) {
    if (used.has(level.canonical)) continue;
    const key = splitByScore ? `${level.entry.bucketId}:D${level.score}` : level.entry.bucketId;
    const group = groups.get(key) ?? [];
    group.push(level);
    groups.set(key, group);
  }
  const selected: StagedLevel[] = [];
  for (const [key, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const bucketId = group[0]?.entry.bucketId ?? key;
    const pool = group[0]?.entry.pool ?? '';
    const desired = splitByScore
      ? (target[key] ?? target[bucketId] ?? 0)
      : (target[key] ?? target[pool] ?? group.length);
    group.sort(
      (a, b) =>
        a.score - b.score ||
        a.entry.seed - b.entry.seed ||
        a.entry.jobId.localeCompare(b.entry.jobId),
    );
    for (const level of group.slice(0, desired)) {
      if (used.has(level.canonical)) continue;
      used.add(level.canonical);
      selected.push(level);
    }
  }
  return selected;
}

function buildPoolPack(options: CliOptions): KnotdokuPack {
  let levels = loadStagedLevels(options.stage);
  const packId =
    options.pack === 'tricky' ? 'tricky-8-12' : options.pack === 'd6-d7' ? 'd6-d7' : 'outliers';
  const used = existingCanonicalKeys(options.outDir, packId);
  if (options.pack === 'tricky') {
    levels = levels.filter(
      (level) =>
        level.entry.pool === 'tricky' &&
        (level.score === 3 || level.score === 4) &&
        level.entry.size >= 8 &&
        level.entry.size <= 12,
    );
  } else if (options.pack === 'd6-d7') {
    levels = levels.filter(
      (level) =>
        (level.entry.pool === 'd6' || level.entry.pool === 'd7') &&
        (level.score === 6 || level.score === 7) &&
        level.entry.size >= 9 &&
        level.entry.size <= 14,
    );
  } else if (options.pack === 'outliers') {
    levels = levels.filter((level) => level.entry.pool === 'outliers');
  } else {
    throw new Error(`pack ${options.pack} needs custom curation`);
  }
  if (options.verify) {
    levels = levels.filter((level) => verifyStaged(level));
  }
  const selected = selectByTarget(levels, options.target, used, options.pack === 'd6-d7');
  if (options.pack === 'tricky') {
    selected.sort(
      (left, right) =>
        left.entry.size - right.entry.size ||
        left.score - right.score ||
        left.entry.seedMode.localeCompare(right.entry.seedMode) ||
        left.entry.jobId.localeCompare(right.entry.jobId),
    );
    const counters = new Map<number, number>();
    const entries = selected.map((level) => {
      const size = level.entry.size;
      const index = (counters.get(size) ?? 0) + 1;
      counters.set(size, index);
      const id = `tricky-${size}-${String(index).padStart(3, '0')}`;
      return makeEntry(level, id, `Tricky ${size}×${size} #${index}`, [
        level.rating,
        level.entry.seedMode,
        level.entry.growthMode,
      ]);
    });
    return {
      format: 'knotdoku-pack',
      version: 1,
      id: 'tricky-8-12',
      title: 'Tricky 8–12',
      description: 'A large pool of carefully checked Tricky (D3–D4) puzzles from 8×8 to 12×12.',
      order: 'unordered',
      license: 'GPL-3.0-or-later',
      generator: generatorMetadata(),
      levels: entries,
    };
  }
  if (options.pack === 'd6-d7') {
    selected.sort(
      (left, right) =>
        right.score - left.score ||
        left.entry.size - right.entry.size ||
        left.entry.seedMode.localeCompare(right.entry.seedMode) ||
        left.entry.jobId.localeCompare(right.entry.jobId),
    );
    const counters = new Map<number, number>();
    const entries = selected.map((level) => {
      const size = level.entry.size;
      const index = (counters.get(size) ?? 0) + 1;
      counters.set(size, index);
      const id = `d6-d7-${size}-${String(index).padStart(3, '0')}`;
      const label = level.score === 6 ? 'Hard' : 'Expert';
      return makeEntry(level, id, `${label} ${size}×${size} #${index}`, [
        level.rating,
        level.entry.seedMode,
        level.entry.growthMode,
      ]);
    });
    return {
      format: 'knotdoku-pack',
      version: 1,
      id: 'd6-d7',
      title: 'Hard & Expert 9–14',
      description: 'A large pool of exact D6 and D7 puzzles from 9×9 to 14×14.',
      order: 'unordered',
      license: 'GPL-3.0-or-later',
      generator: generatorMetadata(),
      levels: entries,
    };
  }
  selected.sort(
    (left, right) =>
      left.entry.size - right.entry.size ||
      left.score - right.score ||
      left.entry.jobId.localeCompare(right.entry.jobId),
  );
  const counters = new Map<number, number>();
  const entries = selected.map((level) => {
    const size = level.entry.size;
    const index = (counters.get(size) ?? 0) + 1;
    counters.set(size, index);
    const id = `outlier-${size}-${String(index).padStart(2, '0')}`;
    return makeEntry(level, id, `Outlier ${size}×${size} #${index}`, [
      level.rating,
      level.entry.seedMode,
      level.entry.growthMode,
    ]);
  });
  return {
    format: 'knotdoku-pack',
    version: 1,
    id: 'outliers',
    title: 'Outliers',
    description: 'Unusually large and unusual puzzles that sit outside the standard packs.',
    order: 'unordered',
    license: 'GPL-3.0-or-later',
    generator: generatorMetadata(),
    levels: entries,
  };
}

function main(): void {
  const options = parseCli(process.argv.slice(2));
  if (options.pack === 'the-100' || options.pack === 'd8') {
    throw new Error(`pack ${options.pack} needs custom selection input`);
  }
  const pack = buildPoolPack(options);
  writePack(options.outDir, pack);
  const shapeSummary = pack.levels.slice(0, 3).map((entry) => shapeStats(parseLevel(entry.text)));
  void shapeSummary;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
