import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFetch } from './useFetch.js';

/** A promise the test settles by hand, so the order requests finish in is under control. */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useFetch', () => {
  it('starts loading, then exposes the data', async () => {
    const fetcher = vi.fn(async () => 'hello');
    const { result } = renderHook(() => useFetch(fetcher));

    expect(result.current).toMatchObject({ data: null, error: null, loading: true });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toMatchObject({ data: 'hello', error: null });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
  });

  it('exposes an error and no data when the loader fails', async () => {
    const boom = new Error('boom');
    const fetcher = async () => Promise.reject(boom); // stable: a new function each render reloads
    const { result } = renderHook(() => useFetch(fetcher));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toMatchObject({ data: null, error: boom });
  });

  it('runs the loader again on retry, keeping the old data while it loads', async () => {
    const second = deferred();
    const fetcher = vi.fn().mockResolvedValueOnce('first').mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useFetch(fetcher));
    await waitFor(() => expect(result.current.data).toBe('first'));

    act(() => result.current.retry());
    expect(result.current).toMatchObject({ data: 'first', loading: true });
    expect(fetcher).toHaveBeenCalledTimes(2);

    await act(async () => second.resolve('second'));
    expect(result.current).toMatchObject({ data: 'second', loading: false });
  });

  it('clears an earlier error once a retry succeeds', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('up');
    const { result } = renderHook(() => useFetch(fetcher));
    await waitFor(() => expect(result.current.error?.message).toBe('down'));

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.data).toBe('up'));
    expect(result.current.error).toBeNull();
  });

  it('aborts the request when the component unmounts', async () => {
    let signal;
    const { unmount } = renderHook(() =>
      useFetch((s) => {
        signal = s;
        return new Promise(() => {});
      }),
    );
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('aborts the old request and loads again when the loader changes', async () => {
    const signals = [];
    const make = (value) => (s) => {
      signals.push(s);
      return Promise.resolve(value);
    };
    const { result, rerender } = renderHook(({ fetcher }) => useFetch(fetcher), {
      initialProps: { fetcher: make('a') },
    });
    await waitFor(() => expect(result.current.data).toBe('a'));

    rerender({ fetcher: make('b') });
    expect(signals[0].aborted).toBe(true);
    await waitFor(() => expect(result.current.data).toBe('b'));
    expect(result.current.loading).toBe(false);
  });

  it('ignores a cancelled request that finishes after the current one', async () => {
    const slow = deferred();
    const fast = deferred();
    const { result, rerender } = renderHook(({ fetcher }) => useFetch(fetcher), {
      initialProps: { fetcher: () => slow.promise },
    });

    rerender({ fetcher: () => fast.promise });
    await act(async () => fast.resolve('new'));
    expect(result.current).toMatchObject({ data: 'new', loading: false });

    // The first loader ignored its abort signal and resolves late: it must not win.
    await act(async () => slow.resolve('stale'));
    expect(result.current).toMatchObject({ data: 'new', loading: false, error: null });
  });

  it('ignores the failure of a cancelled request', async () => {
    const slow = deferred();
    const { result, rerender } = renderHook(({ fetcher }) => useFetch(fetcher), {
      initialProps: { fetcher: () => slow.promise },
    });
    rerender({ fetcher: async () => 'ok' });
    await waitFor(() => expect(result.current.data).toBe('ok'));

    await act(async () => slow.reject(new Error('aborted')));
    expect(result.current).toMatchObject({ data: 'ok', error: null, loading: false });
  });
});
