import { describe, expect, it, vi } from 'vitest';
import { createQueue } from '../../src/queue/index.js';

const retryable = () => true;

describe('createQueue', () => {
  it('resolves with the task result', async () => {
    const q = createQueue({ name: 't' });
    await expect(q.add(async () => 42)).resolves.toBe(42);
  });

  it('runs tasks one at a time by default, in order', async () => {
    const q = createQueue({ name: 't' });
    const order = [];
    const task = (id) => async () => {
      order.push(`start ${id}`);
      await new Promise((r) => setTimeout(r, 10));
      order.push(`end ${id}`);
    };
    await Promise.all([q.add(task(1)), q.add(task(2))]);
    expect(order).toEqual(['start 1', 'end 1', 'start 2', 'end 2']);
  });

  it('respects the concurrency limit', async () => {
    const q = createQueue({ name: 't', concurrency: 2 });
    let active = 0;
    let peak = 0;
    const task = async () => {
      peak = Math.max(peak, ++active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
    };
    await Promise.all([1, 2, 3, 4].map(() => q.add(task)));
    expect(peak).toBe(2);
  });

  it('spaces task starts by minIntervalMs', async () => {
    const q = createQueue({ name: 't', minIntervalMs: 40 });
    const starts = [];
    const task = async () => starts.push(Date.now());
    await Promise.all([q.add(task), q.add(task), q.add(task)]);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(35);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(35);
  });

  it('retries retryable errors with exponential backoff', async () => {
    const q = createQueue({ name: 't', maxAttempts: 3, baseDelayMs: 20, isRetryable: retryable });
    const times = [];
    const task = vi.fn(async () => {
      times.push(Date.now());
      if (times.length < 3) throw new Error('boom');
      return 'ok';
    });
    await expect(q.add(task)).resolves.toBe('ok');
    expect(task).toHaveBeenCalledTimes(3);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(18); // 20ms
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(36); // 40ms
  });

  it('uses retryAfterMs from the error instead of the computed backoff', async () => {
    const q = createQueue({ name: 't', maxAttempts: 2, baseDelayMs: 5000, isRetryable: retryable });
    let calls = 0;
    const start = Date.now();
    await q.add(async () => {
      if (++calls === 1) throw Object.assign(new Error('429'), { retryAfterMs: 30 });
    });
    expect(Date.now() - start).toBeLessThan(1000);
    expect(calls).toBe(2);
  });

  it('gives up after maxAttempts and rejects with the last error', async () => {
    const q = createQueue({ name: 't', maxAttempts: 2, baseDelayMs: 1, isRetryable: retryable });
    const task = vi.fn(async () => {
      throw new Error('always');
    });
    await expect(q.add(task)).rejects.toThrow('always');
    expect(task).toHaveBeenCalledTimes(2);
  });

  it('does not retry errors that are not retryable', async () => {
    const q = createQueue({ name: 't', maxAttempts: 3, baseDelayMs: 1, isRetryable: () => false });
    const task = vi.fn(async () => {
      throw new Error('fatal');
    });
    await expect(q.add(task)).rejects.toThrow('fatal');
    expect(task).toHaveBeenCalledOnce();
  });

  it('keeps working after a task fails', async () => {
    const q = createQueue({ name: 't' });
    await expect(q.add(async () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await expect(q.add(async () => 'fine')).resolves.toBe('fine');
  });

  it('onIdle resolves once everything has finished', async () => {
    const q = createQueue({ name: 't' });
    let done = false;
    q.add(async () => {
      await new Promise((r) => setTimeout(r, 20));
      done = true;
    });
    await q.onIdle();
    expect(done).toBe(true);
    expect(q.size).toBe(0);
  });

  it('close rejects new tasks and waits for running ones', async () => {
    const q = createQueue({ name: 't' });
    let done = false;
    q.add(async () => {
      await new Promise((r) => setTimeout(r, 20));
      done = true;
    });
    expect(q.closed).toBe(false);
    await q.close(1000);
    expect(done).toBe(true);
    expect(q.closed).toBe(true); // known synchronously, before add() rejects
    await expect(q.add(async () => 1)).rejects.toThrow(/closed/);
  });

  it('close stops waiting after the timeout', async () => {
    const q = createQueue({ name: 't' });
    q.add(() => new Promise((r) => setTimeout(r, 300)));
    const start = Date.now();
    await q.close(30);
    expect(Date.now() - start).toBeLessThan(200);
  });
});
