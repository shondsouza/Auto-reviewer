import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { sampleReviewItem } from '../test/mockApi.js';
import ReviewsTable from './ReviewsTable.jsx';

const renderTable = (reviews) =>
  render(
    <MemoryRouter>
      <ReviewsTable reviews={reviews} />
    </MemoryRouter>,
  );

describe('ReviewsTable', () => {
  it('labels demo rows, and only those', () => {
    renderTable([
      sampleReviewItem({ demo: true }),
      sampleReviewItem({ id: 'b'.repeat(24), demo: false }),
    ]);
    expect(screen.getAllByText('Demo')).toHaveLength(1);
  });

  it('shows one row per review with title, repo, short commit, status and issue counts', () => {
    renderTable([sampleReviewItem()]);
    const row = screen.getAllByRole('row')[1];
    expect(within(row).getByRole('link', { name: 'Add user lookup endpoint' })).toHaveAttribute(
      'href',
      `/reviews/${'a'.repeat(24)}`,
    );
    expect(within(row).getByText(/octocat\/hello-world#42 · 9fceb02/)).toBeInTheDocument();
    expect(within(row).getByText('Completed')).toBeInTheDocument();
    expect(within(row).getByText('Critical')).toBeInTheDocument();
    expect(within(row).getByText('Warning')).toBeInTheDocument();
    expect(within(row).queryByText('Info')).not.toBeInTheDocument(); // zero counts are left out
    expect(within(row).getByText(/3 reviewed, 1 skipped/)).toBeInTheDocument();
    expect(within(row).getByText(/groq/)).toBeInTheDocument();
  });

  it('says "None" when a review found no issues', () => {
    renderTable([sampleReviewItem({ severityCounts: { critical: 0, warning: 0, info: 0 } })]);
    expect(screen.getByText('None')).toBeInTheDocument();
  });

  it('falls back to the PR number when there is no title', () => {
    renderTable([sampleReviewItem({ prTitle: null })]);
    expect(screen.getByRole('link', { name: 'Pull request #42' })).toBeInTheDocument();
  });

  it('shows every provider that served a review', () => {
    renderTable([sampleReviewItem({ providers: ['groq', 'gemini'] })]);
    expect(screen.getByText(/groq \+ gemini/)).toBeInTheDocument();
  });

  it('has column headers for assistive technology and a caption', () => {
    renderTable([sampleReviewItem()]);
    expect(screen.getAllByRole('columnheader').length).toBeGreaterThanOrEqual(4);
    expect(screen.getByRole('table', { name: /reviews, newest first/i })).toBeInTheDocument();
  });
});
