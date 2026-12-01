import { mkdirSync, writeFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import type { GrowthMode, TargetedSeedMode } from '../src/core/generator';
import type { SolverTier } from '../src/core/solver';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

interface Method {
  readonly strategy: 'rated' | 'pool';
  readonly seedMode: TargetedSeedMode;
  readonly growthMode: GrowthMode;
  readonly label: string;
  readonly oldSearch: boolean;
}

interface SuccessMessage {
  readonly type: 'success';
  readonly seed: number;
  readonly attempts: number;
  readonly elapsedMs: number;
  readonly rating: string;
  readonly size: number;
  readonly colors: number[][];
  readonly solution: number[];
}

interface DoneMessage {
  readonly type: 'done';
  readonly attempts: number;
  readonly elapsedMs: number;
  readonly tiers: Record<string, number>;
}

function parseMethod(spec: string): Method {
  const [strategy, seedMode, growthMode, variant] = spec.split(':');
  if ((strategy !== 'rated' && strategy !== 'pool') || seedMode === undefined) {
    throw new Error(`bad method spec: ${spec}`);
  }
  return {
    strategy,
    seedMode: seedMode as TargetedSeedMode,
    growthMode: (growthMode ?? 'varied') as GrowthMode,
    label: spec,
    oldSearch: variant === 'old',
  };
}

function serialize(
  size: number,
  colors: readonly (readonly number[])[],
  solution: readonly number[],
): string {
  const body = colors.map((row) => row.map((color) => LETTERS[color] ?? '?').join('')).join('\n');
  const pins = solution
    .map((column) => {
      const cells = Array<string>(size).fill('.');
      cells[column] = '*';
      return cells.join('');
    })
    .join('\n');
  return `colors\n${body}\n\npins\n${pins}\n`;
}

function main(): void {
  const args = process.argv.slice(2);
  const requestedTarget = Number(args[0] ?? 6);
  const target = (
    Number.isFinite(requestedTarget) ? Math.max(0, Math.min(8, Math.floor(requestedTarget))) : 6
  ) as SolverTier;
  const size = Number(args[1] ?? 11);
  const method = parseMethod(args[2] ?? 'rated:connected:varied');
  const workerCount = Math.max(1, Number(args[3] ?? 8));
  const budgetMs = Math.max(1000, Number(args[4] ?? 600_000));
  const outDir = args[5] ?? 'analysis/generated-hard/ladder';
  const seedBase = Math.max(1, Number(args[6] ?? 1));
  mkdirSync(outDir, { recursive: true });

  const started = performance.now();
  let finished = false;
  let doneCount = 0;
  const aggregateTiers: Record<string, number> = {};
  const workers: Worker[] = [];

  const finish = (code: number, payload: Record<string, unknown>): void => {
    if (finished) {
      return;
    }
    finished = true;
    for (const worker of workers) {
      void worker.terminate();
    }
    console.log(JSON.stringify(payload));
    process.exitCode = code;
    setTimeout(() => process.exit(code), 100);
  };

  for (let index = 0; index < workerCount; index += 1) {
    const worker = new Worker(new URL('./generate-worker.ts', import.meta.url), {
      workerData: {
        target,
        size,
        strategy: method.strategy,
        seedMode: method.seedMode,
        growthMode: method.growthMode,
        oldSearch: method.oldSearch,
        seedStart: seedBase + index,
        seedStride: workerCount,
        budgetMs,
      },
      execArgv: ['--import', 'tsx'],
    });
    workers.push(worker);

    worker.on('message', (message: SuccessMessage | DoneMessage) => {
      if (finished) {
        return;
      }
      if (message.type === 'done') {
        for (const [tier, count] of Object.entries(message.tiers)) {
          aggregateTiers[tier] = (aggregateTiers[tier] ?? 0) + count;
        }
        return;
      }
      const elapsed = performance.now() - started;
      const id = `parallel-${target}-n${size}-${method.label.replaceAll(':', '-')}-s${seedBase}-w${index}`;
      const file = `${outDir}/${id}.kdoku`;
      const header = [
        '# generated with parallel seed workers',
        `# target: D${target}`,
        `# rating: ${message.rating}`,
        `# method: ${method.label}`,
        `# worker: ${index}`,
        `# seedBase: ${seedBase}`,
        `# seed: ${message.seed}`,
        `# workerElapsedMs: ${Math.round(message.elapsedMs)}`,
        `# wallMs: ${Math.round(elapsed)}`,
        '',
        'format knotdoku-level',
        'version 1',
        `id ${id}`,
        `size ${size}`,
        'regions connected4',
        '',
      ].join('\n');
      writeFileSync(file, `${header}${serialize(size, message.colors, message.solution)}`, 'utf8');
      finish(0, {
        ok: true,
        target,
        size,
        method: method.label,
        workers: workerCount,
        worker: index,
        seedBase,
        seed: message.seed,
        attempts: message.attempts,
        seconds: +(elapsed / 1000).toFixed(2),
        rating: message.rating,
        file,
      });
    });

    worker.on('error', (error) => {
      if (!finished) {
        console.error(`worker ${index} error:`, error);
      }
    });

    worker.on('exit', () => {
      doneCount += 1;
      if (!finished && doneCount === workerCount) {
        finish(2, {
          ok: false,
          target,
          size,
          method: method.label,
          workers: workerCount,
          seedBase,
          seconds: +((performance.now() - started) / 1000).toFixed(2),
          tiers: aggregateTiers,
          reason: 'all workers exhausted the budget',
        });
      }
    });
  }

  setTimeout(() => {
    if (!finished) {
      finish(2, {
        ok: false,
        target,
        size,
        method: method.label,
        workers: workerCount,
        seconds: +((performance.now() - started) / 1000).toFixed(2),
        tiers: aggregateTiers,
        reason: 'overall timeout',
      });
    }
  }, budgetMs + 15_000);
}

main();
