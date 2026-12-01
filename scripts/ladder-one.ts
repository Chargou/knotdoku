import { mkdirSync, writeFileSync } from 'node:fs';
import { generateRated, generateTargeted } from '../src/core/generator';
import type { GrowthMode, TargetedSeedMode } from '../src/core/generator';
import { ratingLabel, ratingScore } from '../src/core/rating';
import type { SolverTier } from '../src/core/solver';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

interface Method {
  readonly strategy: 'rated' | 'pool';
  readonly seedMode: TargetedSeedMode;
  readonly growthMode: GrowthMode;
  readonly label: string;
  readonly oldSearch: boolean;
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
  const requestedTarget = Number(args[0]);
  const target = (
    Number.isFinite(requestedTarget) ? Math.max(0, Math.min(8, Math.floor(requestedTarget))) : 6
  ) as SolverTier;
  const size = Number(args[1]);
  const method = parseMethod(args[2] ?? 'rated:connected:varied');
  const outDir = args[3] ?? '/tmp/opencode/ladder';
  const budgetMs = Number(args[4] ?? 60_000);
  mkdirSync(outDir, { recursive: true });

  const started = performance.now();
  const tiers: Record<string, number> = {};
  let attempts = 0;
  for (let seed = 1; performance.now() - started < budgetMs; seed += 1) {
    attempts += 1;
    const result =
      method.strategy === 'rated'
        ? generateRated({
            size,
            seed,
            targetTier: target,
            seedMode: method.seedMode,
            growthMode: method.growthMode,
            rateResult: true,
            ...(method.oldSearch
              ? { lookahead: 1, warmRestarts: 0, maxHillMoves: 300, maxCandidates: 1 }
              : {}),
          })
        : generateTargeted({
            size,
            seed,
            maxAttempts: 6,
            maxMoves: 120,
            seedMode: method.seedMode,
            growthMode: method.growthMode,
            rateResult: true,
          });
    const elapsed = Math.round(performance.now() - started);
    if (result.status !== 'found' || result.rating === undefined || result.level === undefined) {
      tiers.failed = (tiers.failed ?? 0) + 1;
      continue;
    }
    const label = ratingLabel(result.rating);
    tiers[label] = (tiers[label] ?? 0) + 1;
    if (result.rating.max || ratingScore(result.rating) !== target) {
      continue;
    }
    const solution = result.level.solution;
    if (solution === undefined) {
      continue;
    }
    const id = `ladder-${target}-n${size}-${method.label.replaceAll(':', '-')}`;
    const file = `${outDir}/${id}.kdoku`;
    const header = [
      '# generated size-ladder sample',
      `# target: D${target}`,
      `# rating: ${label}`,
      `# method: ${method.label}`,
      `# seed: ${seed}`,
      `# elapsedMs: ${elapsed}`,
      `# attempts: ${attempts}`,
      '',
      'format knotdoku-level',
      'version 1',
      `id ${id}`,
      `size ${size}`,
      'regions connected4',
      '',
    ].join('\n');
    writeFileSync(
      file,
      `${header}${serialize(size, result.level.puzzle.colors, solution)}`,
      'utf8',
    );
    console.log(
      JSON.stringify({
        ok: true,
        target,
        size,
        method: method.label,
        seconds: +(elapsed / 1000).toFixed(2),
        attempts,
        seed,
        rating: label,
        file,
      }),
    );
    return;
  }

  console.log(
    JSON.stringify({
      ok: false,
      target,
      size,
      method: method.label,
      seconds: +(Math.max(1, performance.now() - started) / 1000).toFixed(2),
      attempts,
      tiers,
    }),
  );
  process.exitCode = 2;
}

main();
