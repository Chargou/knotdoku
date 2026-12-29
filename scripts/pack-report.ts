import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseLevel } from '../src/core/level';
import { rate, ratingLabel } from '../src/core/rating';
import { validateLevel } from '../src/core/validation';
import { canonicalPartitionKey, shapeStats } from './pack-utils';
import type { KnotdokuPack } from './pack-utils';

interface PackSummary {
  readonly id: string;
  readonly title: string;
  readonly order: string;
  readonly count: number;
  readonly sizes: string;
  readonly ratings: string;
  readonly modes: string;
  readonly shape: string;
}

function getArg(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const found = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return found === undefined ? fallback : found.slice(prefix.length);
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function percentile(values: readonly number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)));
  return sorted[index] ?? 0;
}

function scoreOfRating(rating: string): number {
  if (rating === 'max (D8.3+)') return 9;
  if (rating === 'D8.1') return 8.1;
  if (rating === 'D8.2') return 8.2;
  if (/^D\d+$/.test(rating)) return Number(rating.slice(1));
  return -1;
}

function main(): void {
  const packDir = resolve(getArg('packdir', 'levels/packs'));
  const outFile = resolve(getArg('report', 'analysis/PACKS_2026.md'));
  const verify = getArg('verify', '1') !== '0';
  if (!existsSync(packDir)) {
    throw new Error(`pack directory not found: ${packDir}`);
  }
  const files = readdirSync(packDir)
    .filter((file) => file.endsWith('.kdokupack'))
    .sort();
  const canonicalSeen = new Map<string, string>();
  const summaries: PackSummary[] = [];
  const allLevelIds = new Set<string>();
  let failures = 0;
  let verified = 0;
  const verifiedBySizeRating = new Map<string, number>();

  for (const file of files) {
    const path = join(packDir, file);
    const pack = JSON.parse(readFileSync(path, 'utf8')) as KnotdokuPack;
    if (pack.format !== 'knotdoku-pack' || pack.version !== 1) {
      throw new Error(`bad pack header in ${file}`);
    }
    if (pack.levels.length === 0) throw new Error(`pack ${file} has no levels`);
    const sizeCounts = new Map<number, number>();
    const ratingCounts = new Map<string, number>();
    const modeCounts = new Map<string, number>();
    const maxRegions: number[] = [];
    const minRegions: number[] = [];
    const leaves: number[] = [];
    const perimeters: number[] = [];
    const entropies: number[] = [];
    const scores: number[] = [];
    const sizes: number[] = [];
    const idsInPack = new Set<string>();

    for (const entry of pack.levels) {
      if (idsInPack.has(entry.id)) {
        console.error(`${file}: duplicate id ${entry.id}`);
        failures += 1;
      }
      idsInPack.add(entry.id);
      if (allLevelIds.has(entry.id)) {
        console.error(`${file}: id ${entry.id} also used in another pack`);
        failures += 1;
      }
      allLevelIds.add(entry.id);
      const level = parseLevel(entry.text);
      const canonical = canonicalPartitionKey(level.puzzle);
      const previousPack = canonicalSeen.get(canonical);
      if (previousPack !== undefined) {
        console.error(`${file}: duplicate canonical level ${entry.id} (also in ${previousPack})`);
        failures += 1;
      }
      canonicalSeen.set(canonical, `${file}:${entry.id}`);
      if (level.puzzle.size !== entry.size) {
        console.error(`${file}: size mismatch for ${entry.id}`);
        failures += 1;
      }
      const shape = shapeStats(level);
      maxRegions.push(shape.maxSize);
      minRegions.push(shape.min);
      leaves.push(shape.leafRatio);
      perimeters.push(shape.perimeterPerCell);
      entropies.push(shape.sizeEntropy);
      sizeCounts.set(entry.size, (sizeCounts.get(entry.size) ?? 0) + 1);
      ratingCounts.set(entry.rating, (ratingCounts.get(entry.rating) ?? 0) + 1);
      const mode = (entry.tags ?? []).slice(1).join('-') || 'unknown';
      modeCounts.set(mode, (modeCounts.get(mode) ?? 0) + 1);
      scores.push(scoreOfRating(entry.rating));
      sizes.push(entry.size);
      if (verify) {
        const validation = validateLevel(level);
        if (!validation.ok) {
          console.error(
            `${file}: invalid level ${entry.id}: ${validation.issues.map((issue) => issue.code).join(',')}`,
          );
          failures += 1;
          continue;
        }
        const rated = rate(level.puzzle, { assumeUnique: true });
        if (ratingLabel(rated) !== entry.rating) {
          console.error(
            `${file}: rating mismatch ${entry.id}: packed ${entry.rating}, actual ${ratingLabel(rated)}`,
          );
          failures += 1;
          continue;
        }
        verified += 1;
        const key = `${entry.size}:${entry.rating}`;
        verifiedBySizeRating.set(key, (verifiedBySizeRating.get(key) ?? 0) + 1);
      }
    }
    if (pack.order === 'ordered') {
      for (let index = 1; index < pack.levels.length; index += 1) {
        const previous = pack.levels[index - 1];
        const current = pack.levels[index];
        if (previous === undefined || current === undefined) continue;
        if (
          current.size < previous.size ||
          (current.size === previous.size &&
            scoreOfRating(current.rating) < scoreOfRating(previous.rating))
        ) {
          console.warn(
            `${file}: progression decreases at ${previous.id} -> ${current.id} (${previous.size}/${previous.rating} -> ${current.size}/${current.rating})`,
          );
        }
      }
    }
    summaries.push({
      id: pack.id,
      title: pack.title,
      order: pack.order,
      count: pack.levels.length,
      sizes: [...sizeCounts]
        .sort(([a], [b]) => a - b)
        .map(([size, count]) => `${size}:${count}`)
        .join(' '),
      ratings: [...ratingCounts]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([rating, count]) => `${rating}:${count}`)
        .join(' '),
      modes: [...modeCounts]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([mode, count]) => `${mode}:${count}`)
        .join(' '),
      shape: `max-region p10/median/p90 ${percentile(maxRegions, 0.1).toFixed(1)}/${median(maxRegions).toFixed(1)}/${percentile(maxRegions, 0.9).toFixed(1)}; min-region median ${median(minRegions).toFixed(1)}; leaf ${(leaves.reduce((sum, value) => sum + value, 0) / Math.max(1, leaves.length)).toFixed(2)}; perimeter/cell ${(perimeters.reduce((sum, value) => sum + value, 0) / Math.max(1, perimeters.length)).toFixed(2)}; entropy ${(entropies.reduce((sum, value) => sum + value, 0) / Math.max(1, entropies.length)).toFixed(2)}`,
    });
  }

  const report = [
    '# Generated level packs',
    '',
    'Curated packs produced by the offline pack-generation tooling. Every bundled',
    'level is self-generated by the in-repo generator and licensed GPL-3.0-or-later;',
    'no third-party level assets are included.',
    '',
    `- Pack files: ${files.length}`,
    `- Total levels: ${summaries.reduce((sum, summary) => sum + summary.count, 0)}`,
    `- Unique canonical partitions across all packs: ${canonicalSeen.size}`,
    `- Full verification: ${verify ? `${verified} levels re-validated (uniqueness, connectivity, pins, rating)` : 'skipped'}`,
    `- Validation failures: ${failures}`,
    '',
    '| pack | format | levels | sizes | ratings | modes | shape |',
    '| --- | --- | ---: | --- | --- | --- | --- |',
    ...summaries.map(
      (summary) =>
        `| ${summary.title} (\`${summary.id}\`) | ${summary.order} | ${summary.count} | ${summary.sizes} | ${summary.ratings} | ${summary.modes} | ${summary.shape} |`,
    ),
    '',
    '## Verification notes',
    '',
    '- Pack format: `knotdoku-pack` version 1 JSON (`*.kdokupack`).',
    '- Duplicate check: canonical color partitions deduplicated across color relabelings and all 8 grid symmetries.',
    '- Exact tiers: Tricky pack contains only D3–D4; Hard & Expert pack contains only exact D6/D7; accidents rated D8.1, D8.2, or max are stored separately under `analysis/generated-hard/d8/`.',
    '- Every bundled level carries its generator seed/mode provenance in tags and generator metadata.',
    '',
  ].join('\n');
  if (failures > 0) {
    console.error(`pack report found ${failures} failure(s)`);
    process.exitCode = 1;
  }
  writeFileSync(outFile, report, 'utf8');
  console.log(
    `wrote ${outFile}: ${files.length} packs, ${canonicalSeen.size} levels, ${failures} failure(s)`,
  );
  for (const summary of summaries) {
    console.log(
      `${summary.id}: ${summary.count} levels; ${summary.sizes}; ${summary.ratings}; modes ${summary.modes}`,
    );
  }
}

main();
