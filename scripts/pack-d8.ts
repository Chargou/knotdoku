import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseLevel } from '../src/core/level';
import { rate, ratingLabel, ratingScore } from '../src/core/rating';
import { serializeLevel } from '../src/core/serialize';
import { validateLevel } from '../src/core/validation';
import { canonicalPartitionKey, shapeStats } from './pack-utils';

interface StagedEntry {
  readonly jobId: string;
  readonly bucketId: string;
  readonly pool: string | null;
  readonly accepted: boolean;
  readonly size: number;
  readonly seed: number;
  readonly seedMode: string;
  readonly growthMode: string;
  readonly rating: string | null;
  readonly score: number | null;
  readonly max: boolean | null;
  readonly work: number | null;
  readonly ms: number;
  readonly canonical: string | null;
  readonly file: string | null;
}

interface D8ManifestLevel {
  readonly file: string;
  readonly id: string;
  readonly source: string;
  readonly bucketId: string;
  readonly jobId: string;
  readonly size: number;
  readonly rating: string;
  readonly score: number;
  readonly max: boolean;
  readonly seed: number;
  readonly seedMode: string;
  readonly growthMode: string;
  readonly work: number | null;
  readonly ms: number;
  readonly sizes: readonly number[];
  readonly min: number;
  readonly median: number;
  readonly maxRegion: number;
}

function getArg(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const found = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return found === undefined ? fallback : found.slice(prefix.length);
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function main(): void {
  const stages = getArg('stages', '.pack-staging/pools')
    .split(',')
    .map((stage) => resolve(stage.trim()))
    .filter((stage) => stage.length > 0);
  const outDir = resolve(getArg('outdir', 'analysis/generated-hard/d8'));
  const entries: D8ManifestLevel[] = [];
  const seen = new Set<string>();
  let counter = 0;

  for (const stage of stages) {
    const logPath = join(stage, 'jobs.jsonl');
    if (!existsSync(logPath)) continue;
    const seenJobs = new Set<string>();
    for (const line of readFileSync(logPath, 'utf8').split('\n')) {
      if (line.trim() === '') continue;
      const entry = JSON.parse(line) as StagedEntry;
      if (seenJobs.has(entry.jobId)) continue;
      seenJobs.add(entry.jobId);
      if (!entry.accepted || entry.file === null) continue;
      if (entry.pool !== 'd8' && entry.max !== true && (entry.score ?? -1) < 8.1) continue;
      const sourceFile = join(stage, entry.file);
      if (!existsSync(sourceFile)) continue;
      const raw = parseLevel(readFileSync(sourceFile, 'utf8'));
      if (raw.solution === undefined) continue;
      const canonical = canonicalPartitionKey(raw.puzzle);
      if (seen.has(canonical)) continue;
      const validation = validateLevel(raw);
      if (!validation.ok) {
        console.error(
          `invalid D8 ${entry.jobId}:`,
          validation.issues.map((issue) => issue.code),
        );
        continue;
      }
      const rated = rate(raw.puzzle, { assumeUnique: true });
      const rating = ratingLabel(rated);
      const score = ratingScore(rated);
      if (!rated.max && score < 8.1) continue;
      seen.add(canonical);
      counter += 1;
      const source = stage.replace(/^.*[/\\]\.pack-staging[/\\]/, '').replaceAll(/[/\\]/g, '-');
      const id = `d8-${String(counter).padStart(3, '0')}-n${entry.size}-${entry.bucketId.replace(/[^A-Za-z0-9-]+/g, '-')}`;
      const file = `${id}.kdoku`;
      const shape = shapeStats(raw);
      const text = [
        '# D8+ research level discovered during bundled-pack pre-generation.',
        `# rating: ${rating}`,
        `# source stage: ${source}`,
        `# bucket: ${entry.bucketId}`,
        `# job: ${entry.jobId}`,
        `# seed: ${entry.seed}`,
        `# seedMode: ${entry.seedMode}`,
        `# growthMode: ${entry.growthMode}`,
        `# work: ${entry.work ?? 'n/a'}`,
        `# workerMs: ${Math.round(entry.ms)}`,
        '',
        serializeLevel({ puzzle: raw.puzzle, solution: raw.solution }, id),
      ].join('\n');
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, file), text, 'utf8');
      entries.push({
        file,
        id,
        source,
        bucketId: entry.bucketId,
        jobId: entry.jobId,
        size: entry.size,
        rating,
        score,
        max: rated.max,
        seed: entry.seed,
        seedMode: entry.seedMode,
        growthMode: entry.growthMode,
        work: entry.work,
        ms: entry.ms,
        sizes: shape.sizes,
        min: shape.min,
        median: median(shape.sizes),
        maxRegion: shape.maxSize,
      });
    }
  }

  if (entries.length === 0) {
    console.log('no D8+ levels found');
    return;
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, 'manifest.json'),
    `${JSON.stringify(
      {
        note: 'D8.1, D8.2, or max (D8.3+) research levels found during pack pre-generation. These are not included in player packs. All validate as unique 4-connected levels.',
        levels: entries,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  const lines = entries.map(
    (entry) =>
      `| \`${entry.file}\` | ${entry.size}×${entry.size} | ${entry.rating} | ${entry.bucketId} | ${entry.seedMode}-${entry.growthMode} | ${entry.sizes.join(', ')} |`,
  );
  writeFileSync(
    join(outDir, 'README.md'),
    [
      '# D8+ research corpus',
      '',
      'Levels discovered during the 2026 bundled-pack pre-generation run that rated',
      'D8.1, D8.2, or max (D8.3+) rather than the requested tier. They are kept for',
      'research and are deliberately excluded from all player packs.',
      '',
      'All are validated unique, 4-connected levels produced by the in-repo generator',
      'and are covered by the repository license (GPL-3.0-or-later).',
      '',
      '| file | size | rating | bucket | modes | region sizes |',
      '| --- | --- | --- | --- | --- | --- |',
      ...lines,
      '',
      'See `manifest.json` for seeds, work counts, and shape metadata.',
      '',
    ].join('\n'),
    'utf8',
  );
  console.log(`wrote ${entries.length} D8+ research level(s) to ${outDir}`);
}

main();
