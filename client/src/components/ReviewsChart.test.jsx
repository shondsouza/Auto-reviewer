import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { sampleStats } from '../test/mockApi.js';
import ReviewsChart from './ReviewsChart.jsx';

describe('ReviewsChart', () => {
  const data = sampleStats().reviewsPerDay; // 6 days with 2 reviews = 12

  it('summarises the chart for assistive technology', () => {
    render(<ReviewsChart data={data} />);
    expect(
      screen.getByRole('img', { name: 'Bar chart: 12 reviews in the last 30 days' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Last 30 days \(UTC\) · 12 total/)).toBeInTheDocument();
  });

  it('offers the exact numbers as a table, and switches back', async () => {
    render(<ReviewsChart data={data} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show table' }));

    const table = screen.getByRole('table', { name: /reviews per day/i });
    expect(within(table).getAllByRole('row')).toHaveLength(31); // header + 30 days
    expect(within(table).getByText('Oct 18')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Show chart' }));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('copes with a window that has no reviews', () => {
    render(<ReviewsChart data={data.map((d) => ({ ...d, count: 0 }))} />);
    expect(screen.getByText(/0 total/)).toBeInTheDocument();
  });
});
