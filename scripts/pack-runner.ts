import { existsSync, mkdirSync, appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { GrowthMode, TargetedSeedMode } from '../src/core/generator';
import { deriveSeed } from '../src/core/generator';
import { workBudgetFor } from '../src/ui/generate-client';
import { BUCKETS, DEFAULT_QUOTAS } from './pack-config';
import type { BucketSpec, PackPool } from './pack-config';
import type { PackWorkerJob, PackWorkerResult } from './pack-worker';

type Mode = 'calibrate' | 'generate';

interface CliOptions {
  readonly mode: Mode;
  readonly workers: number;
  readonly stage: string;
  readonly samples: number;
  readonly budgetMs: number;
  readonly buckets: readonly string[] | undefined;
  readonly quotas: Readonly<Record<string, number>>;
  readonly bucketQuotas: Readonly<Record<string, number>>;
  readonly seedBase: number;
  readonly progressMs: number;
}

function parseCli(argv: string[]): CliOptions {
  const mode: Mode = argv[0] === 'generate' ? 'generate' : 'calibrate';
  const get = (name: string, fallback: string): string => {
    const prefix = `--${name}=`;
    const found = argv.find((arg) => arg.startsWith(prefix));
    return found === undefined ? fallback : found.slice(prefix.length);
  };
  const quotas: Record<string, number> = { ...DEFAULT_QUOTAS };
  const quotaSpec = get('quotas', '');
  if (quotaSpec.length > 0) {
    for (const part of quotaSpec.split(',')) {
      const [key, value] = part.split('=');
      if (key !== undefined && value !== undefined && Number.isFinite(Number(value))) {
        quotas[key] = Number(value);
      }
    }
  }
  const bucketQuotas: Record<string, number> = {};
  const bucketQuotaSpec = get('bucket-quotas', '');
  if (bucketQuotaSpec.length > 0) {
    for (const part of bucketQuotaSpec.split(',')) {
      const [key, value] = part.split('=');
      if (key !== undefined && value !== undefined && Number.isFinite(Number(value))) {
        bucketQuotas[key] = Number(value);
      }
    }
  }
  const bucketSpec = get('buckets', '');
  return {
    mode,
    workers: Math.max(1, Number(get('workers', '8'))),
    stage: resolve(get('stage', '.pack-staging')),
    samples: Math.max(1, Number(get('samples', '3'))),
    budgetMs: Math.max(0, Number(get('budget-seconds', '0')) * 1000),
    buckets: bucketSpec.length === 0 ? undefined : bucketSpec.split(','),
    quotas,
    bucketQuotas,
    seedBase: Math.max(1, Number(get('seed-base', '20261229'))),
    progressMs: Math.max(1000, Number(get('progress-seconds', '15')) * 1000),
  };
}

interface JobContext {
  readonly jobId: string;
  readonly bucket: BucketSpec;
  readonly index: number;
  readonly seed: number;
  readonly mode: { seedMode: TargetedSeedMode; growthMode: GrowthMode };
  readonly maxWork: number;
  readonly startedAt: number;
}

interface CompletedEntry {
  readonly jobId: string;
  readonly bucketId: string;
  readonly pool: PackPool | null;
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

function safeId(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]+/g, '-');
}

function poolForResult(bucket: BucketSpec, result: PackWorkerResult): { pool: PackPool | null } {
  if (result.status !== 'found' || result.score === undefined || result.max === undefined) {
    return { pool: null };
  }
  const score = result.score;
  if (result.max || score >= 8.1) {
    return { pool: 'd8' };
  }
  if (bucket.pool === 'outliers') return { pool: 'outliers' };
  if (bucket.pool === 'the100') return { pool: 'the100' };
  if (score === 3 || score === 4) return { pool: 'tricky' };
  if (score === 6) return { pool: 'd6' };
  if (score === 7) return { pool: 'd7' };
  return { pool: null };
}

function findBucket(id: string): BucketSpec | undefined {
  return BUCKETS.find((bucket) => bucket.id === id);
}

function makeJob(
  bucket: BucketSpec,
  bucketIndex: number,
  index: number,
  seedBase: number,
): PackWorkerJob {
  const seed = deriveSeed(seedBase, bucketIndex + 1, index + 1);
  const mode = bucket.modes[index % bucket.modes.length] ?? {
    seedMode: 'connected',
    growthMode: 'varied',
  };
  const jobId = `${bucket.id}:${index}`;
  const maxWork = Math.round(
    workBudgetFor(bucket.size, bucket.difficulty, 0) * (bucket.budgetFactor ?? 1),
  );
  return {
    type: 'generate',
    id: jobId,
    levelId: safeId(jobId),
    size: bucket.size,
    seed,
    targetTier: bucket.targetTier,
    ...(bucket.strategy === undefined ? {} : { strategy: bucket.strategy }),
    ...(bucket.maxScore === undefined ? {} : { maxScore: bucket.maxScore }),
    seedMode: mode.seedMode,
    growthMode: mode.growthMode,
    maxWork,
  };
}

function emptyRatingCounts(): Record<string, number> {
  return {};
}

function summarize(
  mode: Mode,
  wallMs: number,
  perBucket: Map<
    string,
    { jobs: number; accepted: number; times: number[]; ratings: Record<string, number> }
  >,
  counts: Record<string, number>,
): void {
  console.log('');
  console.log(mode === 'calibrate' ? 'Calibration summary' : 'Generation summary');
  console.log(`wall: ${(wallMs / 1000).toFixed(1)} s`);
  console.log('| bucket | jobs | accepted | mean ms | p50 ms | p90 ms | ratings |');
  console.log('|---|---:|---:|---:|---:|---:|---|');
  for (const [id, row] of [...perBucket].sort()) {
    const sorted = [...row.times].sort((a, b) => a - b);
    const pct = (q: number): number => {
      if (sorted.length === 0) return 0;
      return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))] ?? 0;
    };
    const mean = sorted.reduce((sum, value) => sum + value, 0) / Math.max(1, sorted.length);
    const ratings = Object.entries(row.ratings)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}:${value}`)
      .join(' ');
    console.log(
      `| ${id} | ${row.jobs} | ${row.accepted} | ${mean.toFixed(0)} | ${pct(0.5).toFixed(0)} | ${pct(0.9).toFixed(0)} | ${ratings} |`,
    );
  }
  console.log('pool counts:', counts);
}

async function main(): Promise<void> {
  const options = parseCli(process.argv.slice(2));
  const bucketList =
    options.buckets === undefined
      ? BUCKETS
      : BUCKETS.filter((bucket) => options.buckets?.includes(bucket.id));
  if (bucketList.length === 0) {
    throw new Error('No buckets selected');
  }
  mkdirSync(options.stage, { recursive: true });
  const levelsDir = join(options.stage, 'levels');
  mkdirSync(levelsDir, { recursive: true });
  const logPath = join(options.stage, 'jobs.jsonl');

  const completedIds = new Set<string>();
  const canonicalSeen = new Set<string>();
  const nextIndices = new Map<string, number>();
  const counts: Record<string, number> = { tricky: 0, d6: 0, d7: 0, d8: 0, outliers: 0, the100: 0 };
  const bucketAccepted = new Map<string, number>();
  const bucketState = new Map<
    string,
    { jobs: number; accepted: number; times: number[]; ratings: Record<string, number> }
  >();
  for (const bucket of bucketList) {
    bucketState.set(bucket.id, { jobs: 0, accepted: 0, times: [], ratings: emptyRatingCounts() });
  }

  if (options.mode === 'generate' && existsSync(logPath)) {
    for (const line of readFileSync(logPath, 'utf8').split('\n')) {
      if (line.trim() === '') continue;
      const entry = JSON.parse(line) as CompletedEntry;
      completedIds.add(entry.jobId);
      if (entry.canonical !== null) canonicalSeen.add(entry.canonical);
      if (entry.accepted && entry.pool !== null) {
        counts[entry.pool] = (counts[entry.pool] ?? 0) + 1;
        const entryBucket = findBucket(entry.bucketId);
        if (entryBucket !== undefined && entryBucket.pool === entry.pool) {
          bucketAccepted.set(entry.bucketId, (bucketAccepted.get(entry.bucketId) ?? 0) + 1);
        }
      }
      const jobIndex = Number(entry.jobId.slice(entry.jobId.lastIndexOf(':') + 1));
      if (Number.isFinite(jobIndex)) {
        nextIndices.set(
          entry.bucketId,
          Math.max(nextIndices.get(entry.bucketId) ?? 0, jobIndex + 1),
        );
      }
    }
    console.log(
      `Resumed with ${completedIds.size} completed jobs and counts ${JSON.stringify(counts)}`,
    );
  }

  const bucketIndices = bucketList.map((bucket) => BUCKETS.indexOf(bucket));
  const dispatchedByBucket = new Map<string, number>();
  const startedAt = performance.now();
  const deadline = options.budgetMs > 0 ? startedAt + options.budgetMs : Number.POSITIVE_INFINITY;
  let finished = false;

  const workers: Worker[] = [];
  const idle: Worker[] = [];
  const active = new Map<Worker, JobContext>();

  const finish = (): void => {
    if (finished) return;
    finished = true;
    for (const worker of workers) {
      void worker.terminate();
    }
    summarize(options.mode, performance.now() - startedAt, bucketState, counts);
    process.exit(0);
  };

  const nextJob = (): PackWorkerJob | undefined => {
    if (performance.now() >= deadline) return undefined;
    const startPos = Math.floor(Math.random() * bucketList.length);
    for (let offset = 0; offset < bucketList.length; offset += 1) {
      const position = (startPos + offset) % bucketList.length;
      const bucket = bucketList[position];
      const bucketIndex = bucketIndices[position];
      if (bucket === undefined || bucketIndex === undefined) continue;
      const state = bucketState.get(bucket.id);
      if (state === undefined) continue;
      if (options.mode === 'calibrate') {
        const dispatched = dispatchedByBucket.get(bucket.id) ?? 0;
        if (dispatched >= options.samples) continue;
        let index = nextIndices.get(bucket.id) ?? 0;
        let job = makeJob(bucket, bucketIndex, index, options.seedBase);
        while (completedIds.has(job.id)) {
          index += 1;
          job = makeJob(bucket, bucketIndex, index, options.seedBase);
        }
        nextIndices.set(bucket.id, index + 1);
        dispatchedByBucket.set(bucket.id, dispatched + 1);
        return job;
      }
      const bucketQuota = options.bucketQuotas[bucket.id];
      if (bucketQuota !== undefined) {
        if ((bucketAccepted.get(bucket.id) ?? 0) >= bucketQuota) continue;
      } else {
        const quota = options.quotas[bucket.pool];
        if (quota !== undefined && (counts[bucket.pool] ?? 0) >= quota) continue;
      }
      let index = nextIndices.get(bucket.id) ?? 0;
      let job = makeJob(bucket, bucketIndex, index, options.seedBase);
      while (completedIds.has(job.id)) {
        index += 1;
        job = makeJob(bucket, bucketIndex, index, options.seedBase);
      }
      nextIndices.set(bucket.id, index + 1);
      return job;
    }
    return undefined;
  };

  const recordResult = (context: JobContext, result: PackWorkerResult): void => {
    const bucket = context.bucket;
    const state = bucketState.get(bucket.id);
    if (state !== undefined) {
      state.jobs += 1;
      state.times.push(result.ms);
      const rating = result.ratingLabel ?? 'failed';
      state.ratings[rating] = (state.ratings[rating] ?? 0) + 1;
    }
    const classification = poolForResult(bucket, result);
    const pool = classification.pool;
    const duplicate = result.canonical !== undefined && canonicalSeen.has(result.canonical);
    const bucketQuota = options.bucketQuotas[bucket.id];
    const quotaAllowed =
      options.mode === 'calibrate' ||
      pool === null ||
      (bucketQuota !== undefined
        ? pool !== bucket.pool || (bucketAccepted.get(bucket.id) ?? 0) < bucketQuota
        : (counts[pool] ?? 0) < (options.quotas[pool] ?? Number.POSITIVE_INFINITY));
    const accepted =
      pool !== null &&
      !duplicate &&
      quotaAllowed &&
      result.text !== undefined &&
      (options.mode === 'generate' || bucket.pool === pool);
    let file: string | null = null;
    if (accepted && state !== undefined) {
      state.accepted += 1;
    }
    if (options.mode === 'generate' && accepted && pool !== null && result.text !== undefined) {
      const relative = join('levels', pool, `${safeId(context.jobId)}.kdoku`);
      const absolute = join(options.stage, relative);
      mkdirSync(join(options.stage, 'levels', pool), { recursive: true });
      // Preserve the level text with a stable provisional id; curation rewrites ids.
      writeFileSync(absolute, result.text, 'utf8');
      file = relative;
      canonicalSeen.add(result.canonical ?? '');
      counts[pool] = (counts[pool] ?? 0) + 1;
      if (pool === bucket.pool) {
        bucketAccepted.set(bucket.id, (bucketAccepted.get(bucket.id) ?? 0) + 1);
      }
    }
    const entry: CompletedEntry = {
      jobId: context.jobId,
      bucketId: bucket.id,
      pool,
      accepted: accepted && options.mode === 'generate',
      duplicate,
      size: context.bucket.size,
      seed: context.seed,
      seedMode: context.mode.seedMode,
      growthMode: context.mode.growthMode,
      targetTier: context.bucket.targetTier,
      status: result.status,
      rating: result.ratingLabel ?? null,
      score: result.score ?? null,
      max: result.max ?? null,
      work: result.work ?? null,
      ms: result.ms,
      canonical: result.canonical ?? null,
      file,
      ...(result.reason === undefined ? {} : { reason: result.reason }),
    };
    if (options.mode === 'generate') {
      appendFileSync(logPath, `${JSON.stringify(entry)}\n`);
    }
  };

  let lastProgress = performance.now();
  const progress = (): void => {
    const now = performance.now();
    if (now - lastProgress < options.progressMs) return;
    lastProgress = now;
    const totalJobs = [...bucketState.values()].reduce((sum, row) => sum + row.jobs, 0);
    console.log(
      `[${((now - startedAt) / 1000).toFixed(0)}s] jobs=${totalJobs} counts=${JSON.stringify(counts)} active=${active.size}`,
    );
  };

  const pump = (): void => {
    if (finished) return;
    if (performance.now() >= deadline) {
      for (const [worker, context] of active) {
        void worker;
        active.delete(worker);
        // Jobs terminated by deadline will be retried on resume.
        void context;
      }
      finish();
      return;
    }
    while (idle.length > 0) {
      const worker = idle.pop();
      if (worker === undefined) break;
      const job = nextJob();
      if (job === undefined) {
        idle.push(worker);
        break;
      }
      const bucket = findBucket(job.id.split(':')[0] ?? '');
      if (bucket === undefined) throw new Error(`Unknown bucket for job ${job.id}`);
      const index = Number(job.id.split(':')[1] ?? '0');
      const context: JobContext = {
        jobId: job.id,
        bucket,
        index,
        seed: 'seed' in job ? job.seed : 0,
        mode: {
          seedMode: ('seedMode' in job ? job.seedMode : undefined) ?? 'connected',
          growthMode: ('growthMode' in job ? job.growthMode : undefined) ?? 'varied',
        },
        maxWork: 'maxWork' in job ? (job.maxWork ?? 0) : 0,
        startedAt: performance.now(),
      };
      active.set(worker, context);
      worker.postMessage(job);
    }
    if (active.size === 0) {
      const anyPending = nextJob();
      if (anyPending !== undefined) {
        // Should not happen while workers exist; restart if a worker died.
        for (const worker of workers) idle.push(worker);
        pump();
        return;
      }
      if (options.mode === 'calibrate' || finished === false) {
        // In calibration, all samples have returned; in generation, all quotas/deadline met.
        if (options.mode === 'calibrate') finish();
        else {
          const quotasMet = bucketList.every((bucket) => {
            const bucketQuota = options.bucketQuotas[bucket.id];
            if (bucketQuota !== undefined) {
              return (bucketAccepted.get(bucket.id) ?? 0) >= bucketQuota;
            }
            if (bucket.pool === 'd8') return true;
            return (
              (counts[bucket.pool] ?? 0) >=
              (options.quotas[bucket.pool] ?? Number.POSITIVE_INFINITY)
            );
          });
          if (quotasMet) finish();
        }
      }
    }
  };

  const progressTimer = setInterval(progress, options.progressMs);

  for (let index = 0; index < options.workers; index += 1) {
    const worker = new Worker(new URL('./pack-worker.ts', import.meta.url), {
      execArgv: ['--import', 'tsx'],
    });
    workers.push(worker);
    idle.push(worker);
    worker.on('message', (message: PackWorkerResult) => {
      if (message === null || typeof message !== 'object' || message.type !== 'result') return;
      const context = active.get(worker);
      if (context === undefined) return;
      active.delete(worker);
      recordResult(context, message);
      idle.push(worker);
      progress();
      pump();
    });
    worker.on('error', (error) => {
      console.error('worker error:', error);
      if (!finished) {
        clearInterval(progressTimer);
        for (const other of workers) void other.terminate();
        process.exitCode = 1;
        finished = true;
      }
    });
  }
  pump();
  // Keep the process alive until finish/exit.
  const keepAlive = setInterval(() => {
    if (!finished && performance.now() >= deadline) {
      clearInterval(keepAlive);
      finish();
    }
  }, 1000);
  void keepAlive;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
