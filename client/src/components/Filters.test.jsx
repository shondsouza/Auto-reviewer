import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Filters from './Filters.jsx';

describe('Filters', () => {
  const repos = ['octocat/hello-world', 'octocat/spoon-knife'];

  it('lists the repositories and the severities', () => {
    render(<Filters repos={repos} repo="" severity="" onChange={() => {}} />);
    expect(screen.getByRole('option', { name: 'octocat/spoon-knife' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Critical' })).toBeInTheDocument();
  });

  it('reports only what changed', async () => {
    const onChange = vi.fn();
    render(<Filters repos={repos} repo="" severity="" onChange={onChange} />);
    await userEvent.selectOptions(screen.getByLabelText('Repository'), 'octocat/hello-world');
    expect(onChange).toHaveBeenLastCalledWith({ repo: 'octocat/hello-world' });
    await userEvent.selectOptions(screen.getByLabelText('Has issues of severity'), 'critical');
    expect(onChange).toHaveBeenLastCalledWith({ severity: 'critical' });
  });

  it('keeps a repo from the URL selectable before the repo list has loaded', () => {
    render(<Filters repos={[]} repo="octocat/hello-world" severity="" onChange={() => {}} />);
    expect(screen.getByLabelText('Repository')).toHaveValue('octocat/hello-world');
  });
});
