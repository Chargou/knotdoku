import type {
  Difficulty,
  GenerateDone,
  GenerateFailed,
  GenerateProgress,
  GenerateRequest,
} from '../workers/generate.worker';

export type { Difficulty };

export interface GeneratedLevel {
  readonly text: string;
  readonly rating: string;
  readonly seed: number;
  readonly attempts: number;
}

export interface GenerationHandle {
  readonly promise: Promise<GeneratedLevel>;
  readonly cancel: () => void;
}

export interface GenerationOptions extends GenerateRequest {
  readonly onProgress?: (progress: GenerateProgress) => void;
}

export function generateLevel(options: GenerationOptions): GenerationHandle {
  if (typeof Worker === 'undefined') {
    return {
      promise: Promise.reject(new Error('This browser does not support background generation.')),
      cancel: () => undefined,
    };
  }

  const worker = new Worker(new URL('../workers/generate.worker.ts', import.meta.url), {
    type: 'module',
  });
  let settled = false;

  const promise = new Promise<GeneratedLevel>((resolve, reject) => {
    worker.addEventListener('message', (event: MessageEvent<unknown>) => {
      const message = event.data as GenerateProgress | GenerateDone | GenerateFailed;
      if (message.type === 'progress') {
        options.onProgress?.(message);
        return;
      }
      settled = true;
      worker.terminate();
      if (message.type === 'done') {
        resolve({
          text: message.text,
          rating: message.rating,
          seed: message.seed,
          attempts: message.attempts,
        });
      } else {
        reject(new Error(message.reason));
      }
    });
    worker.addEventListener('error', (event) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      reject(new Error(event.message || 'Level generation failed.'));
    });
  });

  const request: GenerateRequest = {
    size: options.size,
    difficulty: options.difficulty,
    ...(options.seed === undefined ? {} : { seed: options.seed }),
  };
  worker.postMessage(request);

  return {
    promise,
    cancel: () => {
      if (settled) return;
      settled = true;
      worker.terminate();
    },
  };
}
