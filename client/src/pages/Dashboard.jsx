import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchReviews } from '../api/reviews.js';
import { fetchStats } from '../api/stats.js';
import BreakdownCard from '../components/BreakdownCard.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import Filters from '../components/Filters.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Pagination from '../components/Pagination.jsx';
import ReviewsChart from '../components/ReviewsChart.jsx';
import ReviewsTable from '../components/ReviewsTable.jsx';
import StatCard from '../components/StatCard.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useFetch } from '../hooks/useFetch.js';
import { SEVERITIES } from '../lib/format.js';
import { helpfulStat } from '../lib/helpful.js';

const PAGE_SIZE = 20;
const CATEGORY_LABELS = {
  bug: 'Bug',
  security: 'Security',
  'error-handling': 'Error handling',
  logic: 'Logic',
  performance: 'Performance',
};

// The API refuses pages above this, so a larger number in the URL would only show an error.
const MAX_PAGE = 10_000;
const toPage = (value) => (/^[1-9]\d*$/.test(value ?? '') ? Math.min(Number(value), MAX_PAGE) : 1);
// Same rule as the API (server/src/routes/api.js): anything else would only get a 400, and
// "Try again" would repeat it forever. A mangled shared link falls back to all repositories.
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;
const toRepo = (value) => (REPO_PATTERN.test(value ?? '') ? value : '');
const linkButtonClass =
  'inline-flex min-h-9 items-center text-sm text-series underline focus-visible:outline-2 focus-visible:outline-series';

/** An empty page that is past the end: there are reviews, just not this many pages of them. */
const isPastEnd = ({ data, pagination }) => data.length === 0 && pagination.total > 0;

function StatsSection({ stats }) {
  const { totals, bySeverity, byCategory, reviewsPerDay } = stats;
  const helpful = helpfulStat(stats.helpful);
  const perReview = totals.reviews > 0 ? (totals.comments / totals.reviews).toFixed(1) : null;
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Reviews" value={totals.reviews} />
        <StatCard
          label="Issues found"
          value={totals.comments}
          hint={perReview && `${perReview} per review on average`}
        />
        <StatCard
          label="Critical issues"
          value={bySeverity.critical}
          tone={bySeverity.critical > 0 ? 'critical' : undefined}
          hint={bySeverity.critical > 0 ? 'Worth a look first' : 'Nothing critical so far'}
        />
        <StatCard label="Repositories" value={totals.repos} hint="With at least one review" />
        <StatCard
          label="Helpful rate"
          value={helpful.value}
          hint={helpful.hint}
          className="col-span-2 lg:col-span-1"
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ReviewsChart data={reviewsPerDay} />
        </div>
        <div className="grid gap-4">
          <BreakdownCard
            title="Issues by severity"
            rows={SEVERITIES.map((s) => ({
              label: s[0].toUpperCase() + s.slice(1),
              value: bySeverity[s],
            }))}
          />
          <BreakdownCard
            title="Issues by category"
            rows={Object.entries(CATEGORY_LABELS).map(([key, label]) => ({
              label,
              value: byCategory[key],
            }))}
          />
        </div>
      </div>
    </>
  );
}

function ReviewsSection({ reviews, filtered, onClear, onPage }) {
  const { data, error, loading, retry } = reviews;
  if (error) return <ErrorState error={error} onRetry={retry} />;
  // While the next request is pending, `data` is still the previous response: an empty or
  // past-end message based on it would be about the old filters or page, not the new ones.
  if (!data || (loading && data.data.length === 0)) return <LoadingState label="Loading reviews" />;
  if (isPastEnd(data)) {
    // A bookmarked or shared link can outlive the reviews it pointed at (retention, uninstall):
    // this is not "no reviews yet", and the pagination controls would point nowhere useful.
    const { totalPages } = data.pagination;
    return (
      <EmptyState
        title="This page is empty"
        action={
          <div className="flex flex-wrap justify-center gap-4">
            <button type="button" onClick={() => onPage(1)} className={linkButtonClass}>
              Back to page 1
            </button>
            {totalPages > 1 && (
              <button type="button" onClick={() => onPage(totalPages)} className={linkButtonClass}>
                Go to the last page ({totalPages})
              </button>
            )}
          </div>
        }
      >
        There are fewer pages of reviews than this link asks for.
      </EmptyState>
    );
  }
  if (data.data.length === 0) {
    return filtered ? (
      <EmptyState
        title="No reviews match these filters"
        action={
          <button type="button" onClick={onClear} className={linkButtonClass}>
            Clear filters
          </button>
        }
      />
    ) : (
      <EmptyState title="No reviews yet">
        Install the GitHub App on a repository and open a pull request. Reviews show up here within
        a minute or two.
      </EmptyState>
    );
  }
  return (
    <div className={loading ? 'opacity-60 transition-opacity' : undefined} aria-busy={loading}>
      <ReviewsTable reviews={data.data} />
    </div>
  );
}

/** Headline numbers, charts, and the filterable review history. */
export default function Dashboard({ title = 'Dashboard', demo = false }) {
  useDocumentTitle(title);
  const [params, setParams] = useSearchParams();
  const page = toPage(params.get('page'));
  const repo = toRepo(params.get('repo'));
  const severity = SEVERITIES.includes(params.get('severity')) ? params.get('severity') : '';

  const statsFetcher = useCallback((signal) => fetchStats(signal), []);
  const reviewsFetcher = useCallback(
    (signal) => fetchReviews({ page, limit: PAGE_SIZE, repo, severity }, signal),
    [page, repo, severity],
  );
  const stats = useFetch(statsFetcher);
  const reviews = useFetch(reviewsFetcher);

  // Filters and page live in the URL so a filtered view can be shared and survives a refresh.
  const update = (changes) => {
    const next = { page: String(page), repo, severity, ...changes };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value && !(key === 'page' && value === '1')) search.set(key, value);
    }
    setParams(search);
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-2 pt-4 sm:pt-8">
        <div className="space-y-2">
          <p className="glass inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs text-ink-2">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
            {demo ? 'Public demo repository' : 'Your repositories'}
          </p>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
          <p className="max-w-xl text-ink-2">
            {demo
              ? 'Real reviews AutoReviewer left on a public sandbox repository.'
              : 'Every review AutoReviewer has left on your repositories.'}
          </p>
        </div>
      </header>

      {stats.error ? (
        <ErrorState error={stats.error} onRetry={stats.retry} />
      ) : stats.data ? (
        <StatsSection stats={stats.data} />
      ) : (
        <LoadingState label="Loading statistics" />
      )}

      <section aria-label="Reviews" className="glass rounded-3xl p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Review history</h2>
          <Filters
            repos={stats.data?.repos ?? []}
            repo={repo}
            severity={severity}
            onChange={(changes) => update({ ...changes, page: '1' })}
          />
        </div>
        <div className="mt-4">
          <ReviewsSection
            reviews={reviews}
            filtered={Boolean(repo || severity)}
            onClear={() => update({ repo: '', severity: '', page: '1' })}
            onPage={(p) => update({ page: String(p) })}
          />
          {/* Hidden while loading: the page count belongs to the previous response, which may be
              for other filters. The current page is the one in the URL. */}
          {reviews.data && !reviews.loading && !isPastEnd(reviews.data) && (
            <Pagination
              page={page}
              totalPages={reviews.data.pagination.totalPages}
              onPage={(p) => update({ page: String(p) })}
            />
          )}
        </div>
      </section>
    </div>
  );
}
