import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchReview } from '../api/reviews.js';
import CommentCard from '../components/CommentCard.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useFetch } from '../hooks/useFetch.js';
import {
  SKIP_LABELS,
  describeFailure,
  describeFileFailure,
  formatDateTime,
  formatDuration,
  isGithubUrl,
  shortSha,
} from '../lib/format.js';

function Fact({ label, children }) {
  return (
    <div>
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function FileList({ title, items, render }) {
  if (items.length === 0) return null;
  return (
    <section className="glass rounded-3xl p-5">
      <h3 className="text-sm font-medium text-ink-2">
        {title} ({items.length})
      </h3>
      <ul className="mt-2 space-y-1 text-sm">
        {items.map((item) => (
          <li key={item.path}>{render(item)}</li>
        ))}
      </ul>
    </section>
  );
}

/**
 * What to say when there are no findings. Only a completed review may say the code looked
 * clean: a failed review checked nothing, and one still running has not finished checking.
 */
const NO_FINDINGS = {
  completed: 'No significant issues were found.',
  partial: 'No significant issues were found in the files that were reviewed.',
  failed: 'The code was not reviewed, so there are no findings.',
  in_progress: 'The review is still running; findings appear here when it finishes.',
};

function Detail({ review: r }) {
  const title = r.prTitle ?? `Pull request #${r.prNumber}`;
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          <StatusBadge status={r.status} />
          {r.demo && (
            <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-xs text-ink-2">
              Demo
            </span>
          )}
        </div>
        <p className="text-sm text-ink-2">
          {r.repoFullName}#{r.prNumber}
          {r.author && ` · opened by ${r.author}`}
        </p>
        {isGithubUrl(r.prUrl) && (
          <a
            href={r.prUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-sm text-series underline"
          >
            View pull request on GitHub
          </a>
        )}
      </header>

      <dl className="grid grid-cols-2 gap-4 glass rounded-3xl p-5 sm:grid-cols-4">
        <Fact label="Commit">
          <code>{shortSha(r.headSha)}</code>
        </Fact>
        <Fact label="Reviewed with">{r.providers.length > 0 ? r.providers.join(' + ') : '-'}</Fact>
        <Fact label="Duration">{formatDuration(r.durationMs)}</Fact>
        <Fact label="When">
          <time dateTime={r.createdAt}>{formatDateTime(r.createdAt)}</time>
        </Fact>
      </dl>

      {r.status === 'failed' && (
        <p role="alert" className="rounded-3xl bg-crit-bg p-5 text-sm text-crit-fg">
          {describeFailure(r.error)}
        </p>
      )}

      <section aria-label="Findings" className="space-y-3">
        <h2 className="text-lg font-semibold">Findings</h2>
        {r.comments.length === 0 ? (
          <p className="text-sm text-ink-2">{NO_FINDINGS[r.status] ?? NO_FINDINGS.in_progress}</p>
        ) : (
          <>
            {r.totalFindings > r.comments.length && (
              <p className="text-sm text-ink-2">
                Showing the {r.comments.length} most severe of {r.totalFindings} findings.
              </p>
            )}
            <ul className="space-y-3">
              {r.comments.map((c, i) => (
                <CommentCard
                  key={`${c.path}:${c.line}:${i}`}
                  comment={c}
                  prUrl={isGithubUrl(r.prUrl) ? r.prUrl : null}
                />
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-label="Files" className="grid gap-3 md:grid-cols-3">
        <FileList
          title="Reviewed"
          items={r.filesReviewed}
          render={(f) => (
            <>
              <code>{f.path}</code>
              {f.provider && <span className="text-ink-3"> · {f.provider}</span>}
            </>
          )}
        />
        <FileList
          title="Skipped"
          items={r.filesSkipped}
          render={(f) => (
            <>
              <code>{f.path}</code>
              <span className="text-ink-3"> · {SKIP_LABELS[f.reason] ?? f.reason}</span>
            </>
          )}
        />
        <FileList
          title="Could not be reviewed"
          items={r.filesFailed}
          render={(f) => (
            <>
              <code>{f.path}</code>
              <span className="text-crit-fg"> · {describeFileFailure(f.error)}</span>
            </>
          )}
        />
      </section>
    </div>
  );
}

/** One review in full: PR link, findings and which files were reviewed or skipped. */
export default function ReviewDetail() {
  const { id } = useParams();
  const fetcher = useCallback((signal) => fetchReview(id, signal), [id]);
  const { data, error, loading, retry } = useFetch(fetcher);
  useDocumentTitle(
    data
      ? (data.prTitle ?? `Pull request #${data.prNumber}`)
      : error
        ? 'Review not found'
        : 'Loading review',
  );

  return (
    <div className="space-y-4">
      <Link
        to="/dashboard"
        className="inline-flex min-h-9 items-center text-sm text-ink-2 hover:underline focus-visible:outline-2 focus-visible:outline-series"
      >
        ← All reviews
      </Link>
      {error ? (
        error.code === 'NOT_FOUND' || error.code === 'VALIDATION_ERROR' ? (
          <EmptyState title="Review not found">
            It may have been removed, or the link is wrong.
          </EmptyState>
        ) : (
          <ErrorState error={error} onRetry={retry} />
        )
      ) : data && !loading ? (
        <Detail review={data} />
      ) : (
        <LoadingState label="Loading review" />
      )}
    </div>
  );
}
