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

const toPage = (value) => (/^[1-9]\d*$/.test(value ?? '') ? Number(value) : 1);

function StatsSection({ stats }) {
  const { totals, bySeverity, byCategory, reviewsPerDay } = stats;
  const helpful = helpfulStat(stats.helpful);
  const perReview = totals.reviews > 0 ? (totals.comments / totals.reviews).toFixed(1) : null;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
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
        <StatCard label="Helpful rate" value={helpful.value} hint={helpful.hint} />
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ReviewsChart data={reviewsPerDay} />
        </div>
        <div className="grid gap-3">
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

function ReviewsSection({ reviews, filtered, onClear }) {
  const { data, error, loading, retry } = reviews;
  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (!data) return <LoadingState label="Loading reviews" />;
  if (data.data.length === 0) {
    return filtered ? (
      <EmptyState
        title="No reviews match these filters"
        action={
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-9 items-center text-sm text-series underline focus-visible:outline-2 focus-visible:outline-series"
          >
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
export default function Dashboard({ title = 'Dashboard' }) {
  useDocumentTitle(title);
  const [params, setParams] = useSearchParams();
  const page = toPage(params.get('page'));
  const repo = params.get('repo') ?? '';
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
    <div className="space-y-6">
      <h1 className="sr-only">{title}</h1>

      {stats.error ? (
        <ErrorState error={stats.error} onRetry={stats.retry} />
      ) : stats.data ? (
        <StatsSection stats={stats.data} />
      ) : (
        <LoadingState label="Loading statistics" />
      )}

      <section aria-label="Reviews" className="rounded-lg border border-line bg-surface p-3 sm:p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold">Review history</h2>
          <Filters
            repos={stats.data?.repos ?? []}
            repo={repo}
            severity={severity}
            onChange={(changes) => update({ ...changes, page: '1' })}
          />
        </div>
        <div className="mt-2">
          <ReviewsSection
            reviews={reviews}
            filtered={Boolean(repo || severity)}
            onClear={() => update({ repo: '', severity: '', page: '1' })}
          />
          {reviews.data && (
            <Pagination
              page={reviews.data.pagination.page}
              totalPages={reviews.data.pagination.totalPages}
              onPage={(p) => update({ page: String(p) })}
            />
          )}
        </div>
      </section>
    </div>
  );
}
