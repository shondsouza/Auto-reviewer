import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SeverityBadge from './SeverityBadge.jsx';
import StatusBadge from './StatusBadge.jsx';

describe('SeverityBadge', () => {
  it.each([
    ['critical', 'Critical'],
    ['warning', 'Warning'],
    ['info', 'Info'],
  ])('shows the word for %s, so it never relies on colour alone', (severity, label) => {
    render(<SeverityBadge severity={severity} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('shows a count when given one, including zero', () => {
    render(<SeverityBadge severity="warning" count={0} />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('uses a different shape per severity (not just a different colour)', () => {
    const glyphs = ['critical', 'warning', 'info'].map((s) => {
      const { container, unmount } = render(<SeverityBadge severity={s} />);
      const glyph = container.querySelector('[aria-hidden="true"]').textContent;
      unmount();
      return glyph;
    });
    expect(new Set(glyphs).size).toBe(3);
  });
});

describe('StatusBadge', () => {
  it.each([
    ['completed', 'Completed'],
    ['partial', 'Partial'],
    ['failed', 'Failed'],
    ['in_progress', 'In progress'],
  ])('labels %s', (status, label) => {
    render(<StatusBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('falls back gracefully for an unknown status', () => {
    render(<StatusBadge status="mystery" />);
    expect(screen.getByText('In progress')).toBeInTheDocument();
  });
});
