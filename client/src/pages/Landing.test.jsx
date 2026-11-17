import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ENGINEERING, FAQ } from '../content/landing.js';
import { INSTALL_URL, SOURCE_URL } from '../lib/links.js';
import { mockApi, sampleStats } from '../test/mockApi.js';
import Landing from './Landing.jsx';
import { PHOTOS } from '../content/credits.js';

const visitor = { authEnabled: true, user: null };

const renderLanding = (stats = { data: sampleStats() }) => {
  mockApi({ '/api/stats': stats });
  return render(
    <MemoryRouter>
      <Landing me={visitor} />
    </MemoryRouter>,
  );
};

describe('Landing', () => {
  it('points every Install button at the GitHub App, in a new tab', () => {
    renderLanding();
    const installs = screen.getAllByRole('link', { name: /install free/i });
    expect(installs.length).toBeGreaterThanOrEqual(3);
    for (const a of installs) {
      expect(a).toHaveAttribute('href', INSTALL_URL);
      expect(a).toHaveAttribute('target', '_blank');
      expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('points every demo button at /demo', () => {
    renderLanding();
    const demos = screen.getAllByRole('link', { name: /live demo/i });
    expect(demos.length).toBeGreaterThanOrEqual(3);
    for (const a of demos) expect(a).toHaveAttribute('href', '/demo');
  });

  it('has the main navigation links', () => {
    renderLanding();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const href = (name) => within(nav).getByRole('link', { name }).getAttribute('href');
    expect(href('Features')).toBe('#features');
    expect(href('How it works')).toBe('#how-it-works');
    expect(href('Demo')).toBe('/demo');
    expect(href('Privacy')).toBe('/privacy');
    expect(href(/GitHub/)).toBe(SOURCE_URL);
    // the in-page targets exist
    for (const id of ['features', 'how-it-works', 'faq']) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it('shows the real bot comment from sandbox PR #3 in the hero', () => {
    renderLanding();
    const hero = screen.getByRole('heading', { level: 1 }).closest('section');
    expect(hero).toHaveTextContent(
      'User input is interpolated directly into SQL, allowing injection attacks.',
    );
    expect(hero).toHaveTextContent('demo/userService.js');
    expect(within(hero).getByRole('link', { name: /sandbox PR #3/ })).toHaveAttribute(
      'href',
      'https://github.com/shondsouza/pr-sentinel-sandbox/pull/3',
    );
  });

  it('shows live numbers from /api/stats', async () => {
    renderLanding();
    const strip = screen.getByRole('region', { name: /live from the public demo/i });
    const stat = (label) => within(strip).getByText(label).closest('div');
    expect(await within(stat('Reviews done')).findByText('12')).toBeInTheDocument();
    expect(within(stat('Issues found')).getByText('31')).toBeInTheDocument();
    expect(within(stat('Critical issues caught')).getByText('4')).toBeInTheDocument();
  });

  it('shows skeletons, not numbers, while the API wakes up', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    render(
      <MemoryRouter>
        <Landing me={null} />
      </MemoryRouter>,
    );
    const strip = screen.getByRole('region', { name: /live from the public demo/i });
    expect(within(strip).getAllByText('Loading')).toHaveLength(3);
    expect(strip).toHaveTextContent('Loading live numbers…');
  });

  it('says the live numbers are unavailable when the API fails, and never invents them', async () => {
    renderLanding({ status: 503, body: { error: { code: 'UNAVAILABLE', message: 'down' } } });
    const strip = screen.getByRole('region', { name: /live from the public demo/i });
    expect(await within(strip).findByText(/live numbers are unavailable/i)).toBeInTheDocument();
    expect(within(strip).getAllByText('—')).toHaveLength(3);
    expect(within(strip).getByRole('link', { name: 'Open the demo' })).toHaveAttribute(
      'href',
      '/demo',
    );
  });

  it('opens and closes FAQ answers', async () => {
    renderLanding();
    const user = userEvent.setup();
    expect(screen.getAllByRole('group')).toHaveLength(FAQ.length);
    const first = screen.getByText(FAQ[0].q).closest('details');
    expect(first).not.toHaveAttribute('open');
    await user.click(screen.getByText(FAQ[0].q));
    expect(first).toHaveAttribute('open');
    await user.click(screen.getByText(FAQ[0].q));
    expect(first).not.toHaveAttribute('open');
  });

  it('opens the mobile menu from the keyboard and closes it with Escape', async () => {
    renderLanding();
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name: 'Open menu' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).toBeNull();

    button.focus();
    await user.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAccessibleName('Close menu');
    const menu = screen.getByRole('navigation', { name: 'Mobile' });
    expect(within(menu).getByRole('link', { name: 'Demo' })).toHaveAttribute('href', '/demo');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).toBeNull();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes the mobile menu after following a link', async () => {
    renderLanding();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = screen.getByRole('navigation', { name: 'Mobile' });
    await user.click(within(menu).getByRole('link', { name: 'Features' }));
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).toBeNull();
  });

  it('loads only the hero photo eagerly, and every image from this site or Unsplash', () => {
    const { container } = renderLanding();
    const imgs = [...container.querySelectorAll('img')];
    const eager = imgs.filter((i) => i.getAttribute('loading') !== 'lazy');
    expect(eager).toHaveLength(1);
    expect(eager[0]).toHaveAttribute('fetchpriority', 'high');
    expect(eager[0].getAttribute('src')).toContain(PHOTOS.hero.id);
    for (const img of imgs) {
      expect(img.getAttribute('src')).toMatch(/^(\/|https:\/\/images\.unsplash\.com\/)/);
      expect(img).toHaveAttribute('alt');
    }
  });

  it('shows the big AutoReviewer wordmark in the footer, hidden from screen readers', () => {
    renderLanding();
    const footer = screen.getByRole('contentinfo');
    const mark = [...footer.querySelectorAll('[aria-hidden="true"]')].find(
      (el) => el.textContent === 'AutoReviewer',
    );
    expect(mark).toBeDefined();
    expect(within(footer).getByRole('link', { name: /install free on github/i })).toHaveAttribute(
      'href',
      INSTALL_URL,
    );
  });

  it('shows no photo credits in the footer', () => {
    renderLanding();
    const footer = screen.getByRole('contentinfo');
    expect(footer).not.toHaveTextContent(/unsplash/i);
    expect(within(footer).queryByRole('heading', { name: /photos/i })).toBeNull();
    expect(within(footer).getByRole('link', { name: /report a bug/i })).toHaveAttribute(
      'href',
      `${SOURCE_URL}/issues/new/choose`,
    );
  });

  it('only shows engineering numbers that have been filled in from a real run', () => {
    expect(ENGINEERING.serverTests).toBeGreaterThan(0);
    expect(ENGINEERING.clientTests).toBeGreaterThan(0);
    expect(ENGINEERING.lighthouse.accessibility).toBeGreaterThan(0);
    expect(ENGINEERING.lighthouse.bestPractices).toBeGreaterThan(0);
    expect(ENGINEERING.lighthouse.performanceMobile).toBeGreaterThan(0);
  });

  it('has a logical heading order: one h1, then h2 sections', () => {
    renderLanding();
    const levels = [...document.querySelectorAll('h1, h2, h3')].map((h) => Number(h.tagName[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i++)
      expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
  });
});
