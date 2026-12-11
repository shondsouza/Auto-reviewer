import { vi } from 'vitest';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * Replace fetch with a fake API. `routes` maps a pathname to a response body, a { status, body }
 * object, or a function (url) => either of those. Returns the mock so tests can inspect calls.
 */
export function mockApi(routes) {
  const fetchMock = vi.fn(async (input) => {
    const url = new URL(String(input));
    const route = routes[url.pathname];
    if (route === undefined)
      return json({ error: { code: 'NOT_FOUND', message: 'No such route' } }, 404);
    const result = typeof route === 'function' ? route(url) : route;
    if (result instanceof Error) throw result;
    return result && typeof result === 'object' && 'status' in result
      ? json(result.body, result.status)
      : json(result);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Search params of the nth call to a path. */
export function paramsOf(fetchMock, pathname, n = -1) {
  const calls = fetchMock.mock.calls
    .map(([u]) => new URL(String(u)))
    .filter((u) => u.pathname === pathname);
  return Object.fromEntries(calls.at(n).searchParams);
}

export const sampleStats = (over = {}) => ({
  totals: { reviews: 12, comments: 31, repos: 2 },
  bySeverity: { critical: 4, warning: 20, info: 7 },
  byCategory: { bug: 10, security: 4, 'error-handling': 9, logic: 5, performance: 3 },
  reviewsPerDay: Array.from({ length: 30 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 9, 18 + i)).toISOString().slice(0, 10),
    count: i % 5 === 0 ? 2 : 0,
  })),
  helpful: { up: 5, down: 1, votes: 6, rate: 5 / 6 },
  repos: ['octocat/hello-world', 'octocat/spoon-knife'],
  ...over,
});

export const sampleReviewItem = (over = {}) => ({
  id: 'a'.repeat(24),
  repoFullName: 'octocat/hello-world',
  prNumber: 42,
  prTitle: 'Add user lookup endpoint',
  prUrl: 'https://github.com/octocat/hello-world/pull/42',
  author: 'octocat',
  headSha: '9fceb02d0ae598e95dc970b74767f19372d61af8',
  status: 'completed',
  providers: ['groq'],
  durationMs: 8450,
  filesReviewedCount: 3,
  filesSkippedCount: 1,
  severityCounts: { critical: 1, warning: 2, info: 0 },
  createdAt: '2026-11-16T09:30:00.000Z',
  ...over,
});

export const samplePage = (items, over = {}) => ({
  data: items,
  pagination: {
    page: 1,
    limit: 20,
    total: items.length,
    totalPages: items.length ? 1 : 0,
    ...over,
  },
});

export const sampleDetail = (over = {}) => ({
  ...sampleReviewItem(),
  filesReviewed: [{ path: 'src/users.js', provider: 'groq' }],
  filesSkipped: [{ path: 'package-lock.json', reason: 'lock_file' }],
  filesFailed: [],
  totalFindings: 1,
  comments: [
    {
      path: 'src/users.js',
      line: 5,
      severity: 'critical',
      category: 'security',
      message: 'SQL injection.',
      suggestion: 'Use placeholders.',
    },
  ],
  error: null,
  updatedAt: '2026-11-16T09:30:08.000Z',
  ...over,
});

export const sampleAdminStats = (over = {}) => ({
  installations: { ever: 5, current: 4 },
  activeInstallations: 3,
  perDay: Array.from({ length: 14 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 10, 4 + i)).toISOString().slice(0, 10),
    prs: i === 13 ? 2 : 0,
    files: i === 13 ? 7 : 0,
    views: i === 13 ? 9 : 0,
    visitors: i === 13 ? 4 : 0,
  })),
  visitors: {
    today: { views: 9, visitors: 4 },
    last7Days: { views: 63, visitors: 21 },
    topPages: [
      { path: '/', views: 40 },
      { path: '/demo', views: 12 },
    ],
    topReferrers: [
      { host: '(direct)', views: 18 },
      { host: 'news.ycombinator.com', views: 5 },
    ],
    recent: [
      {
        id: 'c'.repeat(24),
        at: '2026-11-17T10:15:00.000Z',
        path: '/demo',
        ip: '203.0.113.7',
        country: 'IN',
        region: 'KA',
        city: 'Bengaluru',
        browser: 'Safari 17',
        os: 'iOS 17.5',
        device: 'Mobile',
        screen: '390x844',
        timezone: 'Asia/Kolkata',
        language: 'en-IN',
        referrerHost: 'news.ycombinator.com',
        login: null,
        visitorId: '1a2b3c4d',
      },
    ],
    online: [sampleSession({ id: 'online_tab_000000001', lastSeenAt: new Date().toISOString() })],
    sessions: [sampleSession()],
    last7DaysVisits: {
      visits: 12,
      avgActiveMs: 95_000,
      avgViews: 2.5,
      bounceRate: 40,
      bySource: [
        { label: 'Search', visits: 7 },
        { label: 'Direct', visits: 5 },
      ],
      bySourceName: [{ label: 'Search · Google', visits: 7 }],
      byCampaign: [{ label: 'linkedin / social / launch', visits: 3 }],
    },
  },
  quotaToday: {
    tokens: 42000,
    tokenCap: 180000,
    installationsActive: 2,
    files: 7,
    filesPerInstallationCap: 10,
  },
  helpful: { up: 3, down: 1, votes: 4, rate: 0.75 },
  ...over,
});

/** One visit (a browser tab) as the admin stats return it. */
export function sampleSession(overrides = {}) {
  return {
    id: 'visit_tab_0000000001',
    startedAt: '2026-11-17T10:10:00.000Z',
    lastSeenAt: '2026-11-17T10:15:00.000Z',
    activeMs: 95_000,
    views: 3,
    pages: ['/', '/demo', '/reviews/:id'],
    entryPath: '/',
    lastPath: '/reviews/:id',
    source: 'Search',
    sourceName: 'Google',
    referrerHost: 'google.com',
    utm: { source: 'linkedin', medium: 'social', campaign: 'launch' },
    ip: '198.51.100.0',
    country: 'IN',
    region: 'MH',
    city: 'Mumbai',
    browser: 'Chrome 131',
    os: 'Windows',
    device: 'Desktop',
    timezone: 'Asia/Kolkata',
    screen: '1920x1080',
    language: 'en-IN',
    login: 'octo',
    visitorId: '9f8e7d6c',
    ...overrides,
  };
}
