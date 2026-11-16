import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import StatCard from './StatCard.jsx';

describe('StatCard', () => {
  it('shows the label, value and hint', () => {
    render(<StatCard label="Reviews" value={5} hint="2.0 per review" />);
    expect(screen.getByText('Reviews')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('2.0 per review')).toBeInTheDocument();
  });

  it('colours the value for a critical tone only', () => {
    const { rerender } = render(<StatCard label="Critical" value={3} tone="critical" />);
    expect(screen.getByText('3')).toHaveClass('text-crit-fg');
    rerender(<StatCard label="Critical" value={3} />);
    expect(screen.getByText('3')).not.toHaveClass('text-crit-fg');
  });
});
