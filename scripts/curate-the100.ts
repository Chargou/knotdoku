import { resolve } from 'node:path';
import { parseLevel } from '../src/core/level';
import {
  existingCanonicalKeys,
  generatorMetadata,
  loadStagedLevels,
  makeEntry,
  verifyStaged,
  writePack,
} from './pack-curate';
import type { StagedLevel } from './pack-curate';
import type { KnotdokuPack } from './pack-utils';
import { shapeStats } from './pack-utils';

function getArg(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const found = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return found === undefined ? fallback : found.slice(prefix.length);
}

const SIZE_RANGES: Readonly<Record<number, readonly [number, number]>> = {
  5: [0, 2],
  6: [0, 3],
  7: [0, 4],
  8: [3, 4],
  9: [3, 5],
  10: [4, 6],
  11: [5, 6],
  12: [5, 6],
};

const BASE_COUNTS: Readonly<Record<number, number>> = {
  5: 5,
  6: 7,
  7: 9,
  8: 11,
  9: 13,
  10: 14,
  11: 15,
};

function pickModeBalanced(group: readonly StagedLevel[], count: number): StagedLevel[] {
  const byMode = new Map<string, StagedLevel[]>();
  for (const level of group) {
    const mode = `${level.entry.seedMode}-${level.entry.growthMode}`;
    const bucket = byMode.get(mode) ?? [];
    bucket.push(level);
    byMode.set(mode, bucket);
  }
  const modes = [...byMode.keys()].sort();
  for (const mode of modes) {
    byMode.get(mode)?.sort((left, right) => left.entry.jobId.localeCompare(right.entry.jobId));
  }
  const picked: StagedLevel[] = [];
  let cursor = 0;
  while (picked.length < count) {
    let added = false;
    for (let offset = 0; offset < modes.length && picked.length < count; offset += 1) {
      const mode = modes[(cursor + offset) % modes.length];
      if (mode === undefined) continue;
      const bucket = byMode.get(mode);
      const next = bucket?.shift();
      if (next !== undefined) {
        picked.push(next);
        added = true;
      }
    }
    if (!added) break;
    cursor = (cursor + 1) % Math.max(1, modes.length);
  }
  return picked;
}

function selectForSize(
  levels: readonly StagedLevel[],
  size: number,
  count: number,
  exclude: ReadonlySet<string>,
  scoreRange: readonly [number, number],
): StagedLevel[] {
  if (count <= 0) return [];
  const [minimum, maximum] = scoreRange;
  const candidates = levels.filter(
    (level) =>
      level.entry.size === size &&
      level.score >= minimum &&
      level.score <= maximum &&
      !exclude.has(level.entry.jobId),
  );
  const groups = new Map<number, StagedLevel[]>();
  for (const level of candidates) {
    const group = groups.get(level.score) ?? [];
    group.push(level);
    groups.set(level.score, group);
  }
  const scores = [...groups.keys()].sort((left, right) => left - right);
  const totalAvailable = candidates.length;
  if (totalAvailable <= count) {
    return candidates.sort(
      (left, right) =>
        left.score - right.score ||
        left.entry.seedMode.localeCompare(right.entry.seedMode) ||
        left.entry.jobId.localeCompare(right.entry.jobId),
    );
  }
  const allocation = new Map<number, number>();
  let allocated = 0;
  // Give every available rating a slot first, then distribute the rest
  // proportionally so higher-rated variants are represented.
  for (const score of scores) {
    if (allocated >= count) break;
    allocation.set(score, 1);
    allocated += 1;
  }
  const remaining = count - allocated;
  if (remaining > 0) {
    const spare = scores.map((score) => ({
      score,
      available: Math.max(0, (groups.get(score)?.length ?? 0) - (allocation.get(score) ?? 0)),
    }));
    const spareTotal = spare.reduce((sum, row) => sum + row.available, 0);
    let distributed = 0;
    for (const row of spare) {
      const extra = spareTotal === 0 ? 0 : Math.floor((remaining * row.available) / spareTotal);
      allocation.set(row.score, (allocation.get(row.score) ?? 0) + extra);
      distributed += extra;
    }
    let left = remaining - distributed;
    for (const score of [...scores].reverse()) {
      if (left <= 0) break;
      const row = spare.find((candidate) => candidate.score === score);
      if (row === undefined) continue;
      const current = allocation.get(score) ?? 0;
      const available = groups.get(score)?.length ?? 0;
      if (left > 0 && current < available) {
        allocation.set(score, current + 1);
        left -= 1;
      }
    }
    // If rounding still leaves slots, fill from any group with remaining capacity.
    for (const score of scores) {
      if (left <= 0) break;
      const current = allocation.get(score) ?? 0;
      const available = groups.get(score)?.length ?? 0;
      const add = Math.min(left, Math.max(0, available - current));
      if (add > 0) {
        allocation.set(score, current + add);
        left -= add;
      }
    }
  }
  const selected: StagedLevel[] = [];
  for (const score of scores) {
    const take = allocation.get(score) ?? 0;
    const group = groups.get(score) ?? [];
    selected.push(...pickModeBalanced(group, take));
  }
  return selected;
}

function main(): void {
  const stages = getArg('stages', '.pack-staging/the100')
    .split(',')
    .map((stage) => resolve(stage.trim()))
    .filter((stage) => stage.length > 0);
  const outDir = resolve(getArg('outdir', 'levels/packs'));
  const verify = getArg('verify', '1') !== '0';
  const used = existingCanonicalKeys(outDir, 'the-100');
  const byCanonical = new Map<string, StagedLevel>();
  for (const stage of stages) {
    for (const level of loadStagedLevels(stage)) {
      if (level.entry.pool !== 'the100') continue;
      if (verify && !verifyStaged(level)) continue;
      if (used.has(level.canonical) || byCanonical.has(level.canonical)) continue;
      byCanonical.set(level.canonical, level);
    }
  }
  const levels = [...byCanonical.values()];
  console.log(`loaded ${levels.length} valid The 100 candidates from ${stages.length} stage(s)`);

  const finaleCandidates = levels
    .filter((level) => level.score === 7 && level.entry.size >= 12)
    .sort(
      (left, right) =>
        right.entry.size - left.entry.size ||
        left.entry.seedMode.localeCompare(right.entry.seedMode) ||
        left.entry.jobId.localeCompare(right.entry.jobId),
    );
  const chosenFinale: StagedLevel[] = finaleCandidates.slice(0, 2);
  // Prefer nearby sizes if a larger finale was not found, and tolerate a
  // missing second D7 by falling back to the strongest 12x12 levels.
  if (chosenFinale.length < 2) {
    const fallback = levels
      .filter(
        (level) =>
          level.entry.size === 12 &&
          !chosenFinale.some((chosen) => chosen.entry.jobId === level.entry.jobId),
      )
      .sort(
        (left, right) =>
          right.score - left.score || left.entry.jobId.localeCompare(right.entry.jobId),
      );
    for (const level of fallback) {
      if (chosenFinale.length >= 2) break;
      chosenFinale.push(level);
    }
  }
  chosenFinale.sort(
    (left, right) =>
      left.entry.size - right.entry.size ||
      left.score - right.score ||
      left.entry.jobId.localeCompare(right.entry.jobId),
  );
  console.log(
    'finale:',
    chosenFinale.map(
      (level) =>
        `${level.entry.size}x${level.entry.size} ${level.rating} ${level.entry.seedMode}-${level.entry.growthMode}`,
    ),
  );
  if (chosenFinale.length !== 2) {
    throw new Error(`expected 2 finale levels, found ${chosenFinale.length}`);
  }

  const finaleJobs = new Set(chosenFinale.map((level) => level.entry.jobId));
  const outsideFinale = chosenFinale.filter((level) => level.entry.size >= 13).length;
  const finaleAt12 = chosenFinale.filter((level) => level.entry.size === 12).length;
  const targetAt12 = 26 - outsideFinale;
  const selected: StagedLevel[] = [];
  for (const [sizeText, count] of Object.entries(BASE_COUNTS)) {
    const size = Number(sizeText);
    const range = SIZE_RANGES[size];
    if (range === undefined) throw new Error(`missing range for size ${size}`);
    const picked = selectForSize(levels, size, count, finaleJobs, range);
    if (picked.length < count) {
      console.warn(`size ${size}: wanted ${count}, only found ${picked.length}`);
    }
    selected.push(...picked);
  }
  const range12 = SIZE_RANGES[12];
  if (range12 === undefined) throw new Error('missing size 12 range');
  const additional12 = targetAt12 - finaleAt12;
  const picked12 = selectForSize(levels, 12, additional12, finaleJobs, range12);
  if (picked12.length < additional12) {
    console.warn(`size 12: wanted ${additional12}, only found ${picked12.length}`);
  }
  selected.push(...picked12);
  selected.sort(
    (left, right) =>
      left.entry.size - right.entry.size ||
      left.score - right.score ||
      left.entry.seedMode.localeCompare(right.entry.seedMode) ||
      left.entry.jobId.localeCompare(right.entry.jobId),
  );
  const ordered = [...selected, ...chosenFinale];
  if (ordered.length !== 100) {
    throw new Error(`The 100 has ${ordered.length} levels; expected 100`);
  }

  const entries = ordered.map((level, index) => {
    const number = index + 1;
    const id = `the-100-${String(number).padStart(3, '0')}`;
    return makeEntry(level, id, `#${String(number).padStart(2, '0')}`, [
      level.rating,
      level.entry.seedMode,
      level.entry.growthMode,
    ]);
  });
  const pack: KnotdokuPack = {
    format: 'knotdoku-pack',
    version: 1,
    id: 'the-100',
    title: 'The 100',
    description:
      'An ordered journey through 100 puzzles, growing in size and difficulty from 5×5 to a towering expert finale.',
    order: 'ordered',
    license: 'GPL-3.0-or-later',
    generator: generatorMetadata(),
    levels: entries,
  };
  writePack(outDir, pack);

  const counts = new Map<string, number>();
  for (const entry of entries) {
    const key = `${entry.size}x${entry.size} ${entry.rating}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  console.log('distribution:', [...counts].map(([key, count]) => `${key}:${count}`).join(' '));
  const shapes = entries.map((entry) => shapeStats(parseLevel(entry.text)));
  const maxRegions = shapes.map((shape) => shape.maxSize);
  console.log(
    `shape max-region mean ${(maxRegions.reduce((sum, value) => sum + value, 0) / maxRegions.length).toFixed(1)}, min ${Math.min(...maxRegions)}, max ${Math.max(...maxRegions)}`,
  );
}

main();
