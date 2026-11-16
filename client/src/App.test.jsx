import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import App from './App.jsx';
import { mockApi, samplePage, sampleStats } from './test/mockApi.js';

describe('App routing', () => {
  it('shows a not-found page with a way home for unknown URLs', () => {
    mockApi({ '/api/stats': { data: sampleStats() }, '/api/reviews': samplePage([]) });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByText('Page not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to the dashboard/i })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('wraps every page in the layout with the app name', () => {
    mockApi({ '/api/stats': { data: sampleStats() }, '/api/reviews': samplePage([]) });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /pr-sentinel/ })).toHaveAttribute('href', '/');
  });
});
