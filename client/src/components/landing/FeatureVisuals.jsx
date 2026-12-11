import { Link } from 'react-router-dom';
import { USER_SERVICE_DIFF } from '../../content/landing.js';
import { focusRing } from '../../lib/ui.js';

const card = 'overflow-hidden rounded-2xl border border-line bg-surface shadow-xl shadow-black/30';

function Check({ ok }) {
  return ok ? (
    <span className="rounded-full bg-ok-bg px-2 py-0.5 text-ok-fg">kept</span>
  ) : (
    <span className="rounded-full bg-crit-bg px-2 py-0.5 text-crit-fg">dropped</span>
  );
}

/** Feature 02: how a model's line number is checked against the diff (an illustration). */
export function LineCheckVisual() {
  return (
    <div className={card}>
      <div className="border-b border-line px-4 py-2 font-mono text-xs text-ink-2">
        demo/userService.js
      </div>
      <div className="py-1 font-mono text-xs">
        {USER_SERVICE_DIFF.map((row) => (
          <div
            key={row.n}
            className={`flex gap-3 border-l-2 px-4 py-0.5 ${row.hit ? 'border-accent bg-add-bg text-add-fg' : 'border-transparent text-ink-3'}`}
          >
            <span className="w-4 text-right">{row.n}</span>
            <span>+</span>
            <span className="min-w-0 truncate">{row.code}</span>
          </div>
        ))}
      </div>
      <dl className="space-y-2 border-t border-line p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-ink-2">
            Model says <code className="font-mono text-ink">line 7</code>: an added line
          </dt>
          <dd className="text-xs">
            <Check ok />
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-ink-2">
            Model says <code className="font-mono text-ink">line 31</code>: not in this diff
          </dt>
          <dd className="text-xs">
            <Check ok={false} />
          </dd>
        </div>
      </dl>
      <p className="border-t border-line px-4 py-2 text-xs text-ink-3">
        Illustration of the check every comment goes through before it is posted.
      </p>
    </div>
  );
}

const PRIVACY = [
  ['Access', 'You see reviews only for repositories you can open on GitHub.'],
  ['Private repos', 'Sent to Groq only. No fallback to another provider.'],
  ['Source code', 'Never stored. Only paths and findings are kept.'],
  ['Retention', 'Deleted after 90 days, or at once when you uninstall.'],
];

/** Feature 03: the privacy guarantees as a locked card. */
export function PrivacyVisual() {
  return (
    <div className={card}>
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 ring-1 ring-accent/40">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 text-accent">
            <path
              d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <rect x="9" y="10.5" width="6" height="5" rx="1" fill="currentColor" />
            <path
              d="M10 10.5V9a2 2 0 0 1 4 0v1.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
          </svg>
        </span>
        <p className="font-medium">Your code stays yours</p>
      </div>
      <dl className="divide-y divide-line">
        {PRIVACY.map(([k, v]) => (
          <div key={k} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[8rem_1fr]">
            <dt className="font-mono text-xs uppercase tracking-wider text-ink-3">{k}</dt>
            <dd className="text-ink-2">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-line px-5 py-3">
        <Link
          to="/privacy"
          className={`inline-flex min-h-9 items-center gap-1 text-sm font-medium text-accent hover:underline ${focusRing}`}
        >
          Read the privacy page <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}

const FLOW = [
  ['GitHub webhook', 'Signature verified, answered 202 at once'],
  ['Queue', 'One PR at a time; each commit reviewed once'],
  ['LLM', 'Groq first, Gemini as fallback; retries with backoff'],
  ['GitHub review', 'One review: a summary and up to 5 inline comments'],
];

/** Feature 04: the pipeline, drawn with HTML and CSS. */
export function FlowVisual() {
  return (
    <div className={`${card} p-5`}>
      <ol className="relative space-y-3">
        {FLOW.map(([title, text], i) => (
          <li key={title} className="relative flex gap-4">
            <div className="flex flex-col items-center">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-accent/40 bg-accent/10 font-mono text-xs text-accent">
                {String(i + 1).padStart(2, '0')}
              </span>
              {i < FLOW.length - 1 && (
                <span
                  aria-hidden="true"
                  className="mt-1 w-px flex-1 bg-gradient-to-b from-accent/60 to-line"
                />
              )}
            </div>
            <div className="pb-2">
              <p className="font-medium">{title}</p>
              <p className="text-sm text-ink-2">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-4 text-xs">
        {[
          'skip-autoreviewer label',
          '[skip autoreviewer] in title',
          'Drafts skipped',
          'Bot PRs skipped',
        ].map((t) => (
          <span
            key={t}
            className="rounded-full border border-line px-2.5 py-1 font-mono text-ink-2"
          >
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
