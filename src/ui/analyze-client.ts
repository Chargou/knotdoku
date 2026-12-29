import { solveExhaustiveFast } from '../core/exhaustive';
import type { Puzzle } from '../core/model';
import { rate } from '../core/rating';
import type { RatingResult } from '../core/rating';
import type { AnalyzeResult } from '../workers/analyze.worker';

const MAX_SOLUTION_NODES = 20_000_000;

type AnalyzeRequestInput =
  | { readonly type: 'rate'; readonly puzzle: Puzzle }
  | { readonly type: 'solution'; readonly puzzle: Puzzle; readonly maxNodes?: number };

interface PendingRequest {
  readonly resolve: (result: AnalyzeResult) => void;
  readonly reject: (reason: Error) => void;
}

let worker: Worker | null = null;
let workerUnavailable = false;
let nextId = 1;
const pending = new Map<number, PendingRequest>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined' || workerUnavailable) {
    return null;
  }
  if (worker !== null) {
    return worker;
  }
  try {
    const created = new Worker(new URL('../workers/analyze.worker.ts', import.meta.url), {
      type: 'module',
    });
    created.addEventListener('message', (event: MessageEvent<unknown>) => {
      const message = event.data as AnalyzeResult;
      if (message === null || typeof message !== 'object' || typeof message.id !== 'number') return;
      const entry = pending.get(message.id);
      if (entry === undefined) return;
      pending.delete(message.id);
      entry.resolve(message);
    });
    created.addEventListener('error', (event) => {
      const error = new Error(event.message || 'Background analysis failed.');
      for (const entry of pending.values()) {
        entry.reject(error);
      }
      pending.clear();
      created.terminate();
      worker = null;
      workerUnavailable = true;
    });
    worker = created;
    return created;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

function request(message: AnalyzeRequestInput): Promise<AnalyzeResult> {
  const active = getWorker();
  if (active === null) {
    if (message.type === 'rate') {
      return Promise.resolve().then(() => ({
        type: 'rate' as const,
        id: 0,
        ok: true as const,
        rating: rate(message.puzzle),
      }));
    }
    return Promise.resolve().then(() => {
      try {
        const result = solveExhaustiveFast(message.puzzle, {
          maxSolutions: 2,
          maxNodes: message.maxNodes ?? MAX_SOLUTION_NODES,
        });
        const solution = result.status === 'unique' ? result.solutions[0] : undefined;
        return {
          type: 'solution' as const,
          id: 0,
          ok: true as const,
          ...(solution === undefined ? {} : { solution }),
        };
      } catch (error) {
        return {
          type: 'solution' as const,
          id: 0,
          ok: false as const,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    });
  }

  const id = nextId;
  nextId += 1;
  return new Promise<AnalyzeResult>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    active.postMessage({ ...message, id });
  });
}

export async function analyzeRating(puzzle: Puzzle): Promise<RatingResult | undefined> {
  try {
    const result = await request({ type: 'rate', puzzle });
    if (result.type === 'rate' && result.ok) {
      return result.rating;
    }
  } catch {
    // Background analysis is best-effort; the UI shows the rating as unknown.
  }
  return undefined;
}

export async function computeSolutionAsync(puzzle: Puzzle): Promise<readonly number[] | undefined> {
  try {
    const result = await request({
      type: 'solution',
      puzzle,
      maxNodes: MAX_SOLUTION_NODES,
    });
    if (result.type === 'solution' && result.ok) {
      return result.solution;
    }
  } catch {
    // Fall through to undefined; callers report no stored/computed solution.
  }
  return undefined;
}
