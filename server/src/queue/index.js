import { logger } from '../config/logger.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Simple in-memory task queue: bounded concurrency, spacing between task starts
 * (to respect requests-per-minute limits) and retry with exponential backoff.
 * If a thrown error carries `retryAfterMs` (from an HTTP 429 retry-after header),
 * that wait is used instead of the computed backoff.
 *
 * A real system would use a durable queue (BullMQ + Redis): jobs here are lost on restart.
 *
 * @param {Object} options
 * @param {string} options.name used in logs
 * @param {number} [options.concurrency=1]
 * @param {number} [options.minIntervalMs=0] minimum gap between any two task starts
 * @param {number} [options.maxAttempts=1]
 * @param {number} [options.baseDelayMs=1000] delay = min(baseDelayMs * 2^(attempt-1), maxDelayMs)
 * @param {number} [options.maxDelayMs=30000]
 * @param {(error: Error) => boolean} [options.isRetryable]
 * @returns {{
 *   add: <T>(task: () => Promise<T>) => Promise<T>,
 *   onIdle: () => Promise<void>,
 *   close: (timeoutMs: number) => Promise<void>,
 *   readonly closed: boolean,
 *   readonly size: number
 * }}
 */
export function createQueue({
  name,
  concurrency = 1,
  minIntervalMs = 0,
  maxAttempts = 1,
  baseDelayMs = 1000,
  maxDelayMs = 30000,
  isRetryable = () => false,
}) {
  const waiting = [];
  let running = 0;
  let nextStartAt = 0;
  let closed = false;
  let idleWaiters = [];

  // Claim a start slot. The claim (check + update) is synchronous, so concurrent runners cannot
  // take the same slot. The gap is measured from when the previous task really started: a timer
  // that fires late (busy event loop) pushes later starts back instead of shrinking the gap.
  async function waitForSlot() {
    for (;;) {
      const now = Date.now();
      if (now >= nextStartAt) {
        nextStartAt = now + minIntervalMs;
        return;
      }
      await sleep(nextStartAt - now);
    }
  }

  async function runWithRetries(task) {
    for (let attempt = 1; ; attempt++) {
      await waitForSlot();
      try {
        return await task();
      } catch (error) {
        if (attempt >= maxAttempts || !isRetryable(error)) throw error;
        const delay = error.retryAfterMs ?? Math.min(baseDelayMs * 2 ** (attempt - 1), maxDelayMs);
        logger.warn({ queue: name, attempt, delay, err: error.message }, 'task failed, will retry');
        await sleep(delay);
      }
    }
  }

  function notifyIfIdle() {
    if (running === 0 && waiting.length === 0) {
      idleWaiters.forEach((resolve) => resolve());
      idleWaiters = [];
    }
  }

  function pump() {
    while (running < concurrency && waiting.length > 0) {
      const { task, resolve, reject } = waiting.shift();
      running++;
      runWithRetries(task)
        .then(resolve, reject)
        .finally(() => {
          running--;
          pump();
          notifyIfIdle();
        });
    }
  }

  return {
    add(task) {
      if (closed) return Promise.reject(new Error(`Queue "${name}" is closed`));
      return new Promise((resolve, reject) => {
        waiting.push({ task, resolve, reject });
        pump();
      });
    },
    onIdle() {
      if (running === 0 && waiting.length === 0) return Promise.resolve();
      return new Promise((resolve) => idleWaiters.push(resolve));
    },
    /** Stop accepting tasks and wait (up to timeoutMs) for running ones: used for graceful shutdown. */
    async close(timeoutMs) {
      closed = true;
      await Promise.race([this.onIdle(), sleep(timeoutMs)]);
    },
    /**
     * True once close() was called. Lets a caller know synchronously that add() would reject,
     * so it can report the refusal (e.g. answer a webhook with 503) instead of learning it later.
     */
    get closed() {
      return closed;
    },
    get size() {
      return waiting.length + running;
    },
  };
}
