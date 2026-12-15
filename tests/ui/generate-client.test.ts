// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateLevel } from '../../src/ui/generate-client';
import type { AttemptRequest, AttemptResult } from '../../src/workers/generate.worker';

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

  it('picks the least-work success among explicit-seed streams', async () => {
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

    worker1.emit({
      type: 'attempt',
      id: request1.id,
      seed: request1.seed,
      status: 'found',
      text: 'from-stream-1',
      rating: 'D3',
      work: 300,
    });
    worker0.emit({
      type: 'attempt',
      id: request0.id,
      seed: request0.seed,
      status: 'found',
      text: 'from-stream-0',
      rating: 'D3',
      work: 500,
    });

    const result = await handle.promise;
    expect(result.text).toBe('from-stream-1');
    expect(result.seed).toBe(request1.seed);
    expect(ScriptedWorker.instances.every((worker) => worker.terminated)).toBe(true);
  });

  it('breaks equal-work explicit ties by spawn order', async () => {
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
      rating: 'D3',
      work: 400,
    });
    worker0.emit({
      type: 'attempt',
      id: request0.id,
      seed: request0.seed,
      status: 'found',
      text: 'from-stream-0',
      rating: 'D3',
      work: 400,
    });

    const result = await handle.promise;
    expect(result.text).toBe('from-stream-0');
    expect(result.seed).toBe(request0.seed);
  });
});
