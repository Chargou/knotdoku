// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RatingResult } from '../../src/core/rating';
import { generateLevel } from '../../src/ui/generate-client';
import type { AttemptRequest, AttemptResult } from '../../src/workers/generate.worker';

function rating(value: RatingResult['rating']): RatingResult {
  return {
    status: 'rated',
    rating: value,
    max: value === 'max',
    steps: [],
    uniqueness: 'unique',
    version: 1,
  };
}

class ScriptedWorker {
  static instances: ScriptedWorker[] = [];
  static requests: AttemptRequest[] = [];
  terminated = false;
  private listeners = new Map<string, ((event: unknown) => void)[]>();

  constructor() {
    ScriptedWorker.instances.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      list.filter((entry) => entry !== listener),
    );
  }

  postMessage(message: AttemptRequest): void {
    ScriptedWorker.requests.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(result: AttemptResult): void {
    for (const listener of this.listeners.get('message') ?? []) {
      listener({ data: result });
    }
  }
}

describe('generateLevel', () => {
  const originalWorker = window.Worker;

  beforeEach(() => {
    ScriptedWorker.instances = [];
    ScriptedWorker.requests = [];
    window.Worker = ScriptedWorker as unknown as typeof Worker;
  });

  afterEach(() => {
    window.Worker = originalWorker;
  });

  it('keeps random generation running past the old overall timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const handle = generateLevel({ size: 14, difficulty: 'tricky' });
      let settled = false;
      void handle.promise.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );
      await vi.advanceTimersByTimeAsync(120_000);
      expect(settled).toBe(false);
      expect(ScriptedWorker.requests.length).toBeGreaterThanOrEqual(1);

      const cancelled = handle.promise.catch(() => undefined);
      handle.cancel();
      await cancelled;
      expect(settled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps explicit-seed rounds going past 60 failed rounds', async () => {
    const handle = generateLevel({
      size: 9,
      difficulty: 'tricky',
      seed: 1234,
      explicit: true,
    });
    let settled = false;
    void handle.promise.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    const [worker0, worker1] = ScriptedWorker.instances;
    if (worker0 === undefined || worker1 === undefined) {
      throw new Error('expected two explicit streams');
    }
    for (let round = 0; round < 61; round += 1) {
      const [request0, request1] = ScriptedWorker.requests.slice(-2);
      if (request0 === undefined || request1 === undefined) {
        throw new Error('expected two round requests');
      }
      worker0.emit({
        type: 'attempt',
        id: request0.id,
        seed: request0.seed,
        status: 'failed',
        work: 1,
      });
      worker1.emit({
        type: 'attempt',
        id: request1.id,
        seed: request1.seed,
        status: 'failed',
        work: 1,
      });
    }
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(ScriptedWorker.requests).toHaveLength(2 + 61 * 2);

    const cancelled = handle.promise.catch(() => undefined);
    handle.cancel();
    await cancelled;
    expect(settled).toBe(true);
  });

  it('picks the lowest-index successful explicit stream and finishes early', async () => {
    const handle = generateLevel({
      size: 9,
      difficulty: 'tricky',
      seed: 1234,
      explicit: true,
    });
    expect(ScriptedWorker.instances).toHaveLength(2);
    const [worker0, worker1] = ScriptedWorker.instances;
    const [request0, request1] = ScriptedWorker.requests;
    if (
      worker0 === undefined ||
      worker1 === undefined ||
      request0 === undefined ||
      request1 === undefined
    ) {
      throw new Error('expected two explicit streams');
    }
    expect(request0.seedMode).toBe('connected');
    expect(request1.seedMode).toBe('connected');
    expect(request0.growthMode).toBe('varied');
    expect(request1.growthMode).toBe('uniform');

    worker1.emit({
      type: 'attempt',
      id: request1.id,
      seed: request1.seed,
      status: 'found',
      text: 'from-stream-1',
      rating: rating(3),
      work: 300,
    });
    let settled = false;
    void handle.promise.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    worker0.emit({
      type: 'attempt',
      id: request0.id,
      seed: request0.seed,
      status: 'found',
      text: 'from-stream-0',
      rating: rating(3),
      work: 500,
    });

    const result = await handle.promise;
    expect(result.text).toBe('from-stream-0');
    expect(result.seed).toBe(request0.seed);
    expect(ScriptedWorker.instances.every((worker) => worker.terminated)).toBe(true);
  });

  it('falls through to the second explicit stream when the first fails', async () => {
    const handle = generateLevel({
      size: 9,
      difficulty: 'tricky',
      seed: 1234,
      explicit: true,
    });
    const [worker0, worker1] = ScriptedWorker.instances;
    const [request0, request1] = ScriptedWorker.requests;
    if (
      worker0 === undefined ||
      worker1 === undefined ||
      request0 === undefined ||
      request1 === undefined
    ) {
      throw new Error('expected two explicit streams');
    }
    worker1.emit({
      type: 'attempt',
      id: request1.id,
      seed: request1.seed,
      status: 'found',
      text: 'from-stream-1',
      rating: rating(3),
      work: 400,
    });
    worker0.emit({
      type: 'attempt',
      id: request0.id,
      seed: request0.seed,
      status: 'failed',
      work: 400,
    });

    const result = await handle.promise;
    expect(result.text).toBe('from-stream-1');
    expect(result.seed).toBe(request1.seed);
  });

  it('rotates four logical streams across fewer available workers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    Object.defineProperty(window.navigator, 'hardwareConcurrency', {
      value: 2,
      configurable: true,
    });
    try {
      const handle = generateLevel({ size: 9, difficulty: 'tricky' });
      expect(ScriptedWorker.instances).toHaveLength(1);
      expect(ScriptedWorker.requests).toHaveLength(1);
      expect(ScriptedWorker.requests[0]).toMatchObject({
        seedMode: 'connected',
        growthMode: 'varied',
      });

      vi.advanceTimersByTime(1500);
      expect(ScriptedWorker.instances).toHaveLength(2);
      expect(ScriptedWorker.requests[1]).toMatchObject({
        seedMode: 'connected',
        growthMode: 'uniform',
      });

      vi.advanceTimersByTime(10_000);
      expect(ScriptedWorker.instances).toHaveLength(2);

      const [worker0, worker1] = ScriptedWorker.instances;
      const [request0, request1] = ScriptedWorker.requests;
      if (
        worker0 === undefined ||
        worker1 === undefined ||
        request0 === undefined ||
        request1 === undefined
      ) {
        throw new Error('expected two physical workers');
      }
      worker0.emit({
        type: 'attempt',
        id: request0.id,
        seed: request0.seed,
        status: 'failed',
        work: 1,
      });
      expect(ScriptedWorker.requests[2]).toMatchObject({
        seedMode: 'sprawl',
        growthMode: 'varied',
      });
      worker1.emit({
        type: 'attempt',
        id: request1.id,
        seed: request1.seed,
        status: 'failed',
        work: 1,
      });
      expect(ScriptedWorker.requests[3]).toMatchObject({
        seedMode: 'path',
        growthMode: 'varied',
      });

      const cancelled = handle.promise.catch(() => undefined);
      handle.cancel();
      await cancelled;
    } finally {
      vi.useRealTimers();
      delete (window.navigator as { hardwareConcurrency?: number }).hardwareConcurrency;
    }
  });

  it('re-runs the in-flight explicit round after cancel and continue', async () => {
    const handle = generateLevel({
      size: 9,
      difficulty: 'tricky',
      seed: 1234,
      explicit: true,
    });
    const firstRound = ScriptedWorker.requests.slice(0, 2);
    expect(firstRound).toHaveLength(2);
    const snapshot = handle.snapshot();
    expect(snapshot).toEqual({ mode: 'explicit', baseSeed: 1234, round: 0 });

    const cancelled = handle.promise.catch(() => undefined);
    handle.cancel();
    await cancelled;

    const resumed = generateLevel({
      size: 9,
      difficulty: 'tricky',
      seed: 1234,
      explicit: true,
      resume: snapshot,
    });
    const resumedRound = ScriptedWorker.requests.slice(2, 4);
    expect(resumedRound.map((request) => request.seed)).toEqual(
      firstRound.map((request) => request.seed),
    );
    expect(resumedRound.map((request) => request.maxWork)).toEqual(
      firstRound.map((request) => request.maxWork),
    );

    const [worker0, worker1] = ScriptedWorker.instances.slice(2);
    const [request0, request1] = resumedRound;
    if (
      worker0 === undefined ||
      worker1 === undefined ||
      request0 === undefined ||
      request1 === undefined
    ) {
      throw new Error('expected resumed explicit streams');
    }
    worker0.emit({
      type: 'attempt',
      id: request0.id,
      seed: request0.seed,
      status: 'found',
      text: 'resumed-stream-0',
      rating: rating(3),
      work: 100,
    });
    worker1.emit({
      type: 'attempt',
      id: request1.id,
      seed: request1.seed,
      status: 'failed',
      work: 100,
    });
    const result = await resumed.promise;
    expect(result.text).toBe('resumed-stream-0');
  });
});
