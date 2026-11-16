import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CommentCard from './CommentCard.jsx';

const comment = {
  path: 'README.md',
  line: 5,
  severity: 'critical',
  category: 'bug',
  message: 'Off by one.',
  suggestion: 'Use <.',
};
const PR = 'https://github.com/octocat/hello-world/pull/3';

describe('CommentCard', () => {
  it('links path:line to that line of the PR diff', async () => {
    render(
      <ul>
        <CommentCard comment={comment} prUrl={PR} />
      </ul>,
    );
    const link = screen.getByRole('link', { name: 'README.md:5' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await waitFor(() => expect(link.getAttribute('href')).toMatch(/\/files#diff-[0-9a-f]{64}R5$/));
  });

  it('shows plain text when the PR link is unknown or not trusted', () => {
    render(
      <ul>
        <CommentCard comment={comment} prUrl={null} />
      </ul>,
    );
    expect(screen.getByText('README.md:5')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('renders the model text as text, never as HTML', () => {
    render(
      <ul>
        <CommentCard comment={{ ...comment, message: '<img src=x onerror=alert(1)>' }} />
      </ul>,
    );
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });
});
