import { solveExhaustiveFast } from '../core/exhaustive';
import type { Puzzle } from '../core/model';
import { rate } from '../core/rating';
import type { RatingResult } from '../core/rating';

export type AnalyzeRequest =
  | { readonly type: 'rate'; readonly id: number; readonly puzzle: Puzzle }
  | {
      readonly type: 'solution';
      readonly id: number;
      readonly puzzle: Puzzle;
      readonly maxNodes?: number;
    };

export type AnalyzeResult =
  | { readonly type: 'rate'; readonly id: number; readonly ok: true; readonly rating: RatingResult }
  | { readonly type: 'rate'; readonly id: number; readonly ok: false }
  | {
      readonly type: 'solution';
      readonly id: number;
      readonly ok: true;
      readonly solution?: readonly number[];
    }
  | {
      readonly type: 'solution';
      readonly id: number;
      readonly ok: false;
      readonly message?: string;
    };

const scope = self as unknown as {
  postMessage: (message: unknown) => void;
  onmessage: ((event: MessageEvent<AnalyzeRequest>) => void) | null;
};

scope.onmessage = (event) => {
  const request = event.data;
  if (request.type === 'rate') {
    try {
      const rating = rate(request.puzzle);
      const response: AnalyzeResult = { type: 'rate', id: request.id, ok: true, rating };
      scope.postMessage(response);
    } catch {
      const response: AnalyzeResult = { type: 'rate', id: request.id, ok: false };
      scope.postMessage(response);
    }
    return;
  }

  try {
    const result = solveExhaustiveFast(request.puzzle, {
      maxSolutions: 2,
      ...(request.maxNodes === undefined ? {} : { maxNodes: request.maxNodes }),
    });
    const solution = result.status === 'unique' ? result.solutions[0] : undefined;
    const response: AnalyzeResult = {
      type: 'solution',
      id: request.id,
      ok: true,
      ...(solution === undefined ? {} : { solution }),
    };
    scope.postMessage(response);
  } catch (error) {
    const response: AnalyzeResult = {
      type: 'solution',
      id: request.id,
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
    scope.postMessage(response);
  }
};
