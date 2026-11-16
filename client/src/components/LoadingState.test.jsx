import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LoadingState from './LoadingState.jsx';

describe('LoadingState', () => {
  it('shows a status message first, and the cold-start explanation only after a few seconds', () => {
    vi.useFakeTimers();
    render(<LoadingState label="Loading reviews" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading reviews');
    expect(screen.queryByText(/free tier/i)).not.toBeInTheDocument();

    act(() => vi.advanceTimersByTime(4100));
    expect(screen.getByText(/free tier and sleeps when idle/i)).toBeInTheDocument();
  });
});
