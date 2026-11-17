import SeverityBadge from '../SeverityBadge.jsx';
import { SANDBOX_PR, USER_SERVICE_DIFF } from '../../content/landing.js';

const CATEGORY = {
  security: 'Security',
  bug: 'Bug',
  'error-handling': 'Error handling',
  logic: 'Logic',
};

/** Render `code` spans in the bot's text (it writes Markdown backticks). */
function Inline({ text }) {
  return text.split(/(`[^`]+`)/).map((part, i) =>
    part.startsWith('`') ? (
      <code key={i} className="rounded bg-raised px-1 py-0.5 font-mono text-[0.85em] text-ink">
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}

function BotAvatar() {
  return (
    <span
      aria-hidden="true"
      className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent/15 ring-1 ring-accent/40"
    >
      <svg viewBox="0 0 20 20" className="h-4 w-4 text-accent">
        <path
          d="m5 10.5 3.2 3.2L15 7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/** The comment body: severity heading, finding, suggestion. Mirrors how the bot formats it. */
function CommentBody({ comment, animate }) {
  const lines = [
    <p key="h" className="flex flex-wrap items-center gap-2">
      <SeverityBadge severity={comment.severity} />
      <span className="font-mono text-xs text-ink-3">{CATEGORY[comment.category]}</span>
    </p>,
    <p key="m" className="text-ink">
      <Inline text={comment.message} />
    </p>,
    <p key="s" className="text-ink-2">
      <strong className="font-semibold text-ink">Suggestion:</strong>{' '}
      <Inline text={comment.suggestion} />
    </p>,
  ];
  return (
    <div className={`space-y-2.5 text-sm leading-relaxed ${animate ? 'type-in' : ''}`}>
      {lines.map((l, i) => (
        <div key={l.key} style={animate ? { '--i': i + 3 } : undefined}>
          {l}
        </div>
      ))}
    </div>
  );
}

function Reactions() {
  return (
    <div className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-xs text-ink-3">
      <span>Helpful?</span>
      <span className="rounded-full border border-line px-2 py-0.5">
        <span role="img" aria-label="thumbs up">
          👍
        </span>
      </span>
      <span className="rounded-full border border-line px-2 py-0.5">
        <span role="img" aria-label="thumbs down">
          👎
        </span>
      </span>
    </div>
  );
}

/**
 * A GitHub-style inline review comment, built from a real comment the bot posted.
 * `variant="hero"` adds the diff context and appears line by line; `variant="stack"` shows
 * several comments ranked by severity.
 */
export default function CodeReviewMock({ comments, variant = 'hero' }) {
  if (variant === 'stack') {
    return (
      <div className="space-y-3">
        {comments.map((c, i) => (
          <div
            key={`${c.path}:${c.line}`}
            className="rounded-xl border border-line bg-surface/95 shadow-xl shadow-black/30"
            style={{ marginLeft: `${i * 4}%` }}
          >
            <div className="flex items-center gap-2 border-b border-line px-4 py-2 font-mono text-xs text-ink-3">
              <span className="truncate">{c.path}</span>
              <span>· line {c.line}</span>
            </div>
            <div className="p-4">
              <CommentBody comment={c} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const [comment] = comments;
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-2xl shadow-black/50 backdrop-blur">
      <div className="flex items-center gap-2 border-b border-line bg-raised/80 px-4 py-2.5">
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
        </span>
        <span className="ml-2 truncate font-mono text-xs text-ink-3">
          {SANDBOX_PR.repo} · pull request #{SANDBOX_PR.number}
        </span>
      </div>

      <div className="font-mono text-xs">
        <div className="border-b border-line px-4 py-2 text-ink-2">{comment.path}</div>
        <div className="overflow-x-auto py-1">
          {USER_SERVICE_DIFF.map((row) => (
            <div
              key={row.n}
              className={`flex min-w-max gap-3 border-l-2 px-4 py-0.5 ${row.hit ? 'border-accent bg-add-bg text-add-fg' : 'border-transparent bg-add-bg/40 text-ink-2'}`}
            >
              <span className="w-4 select-none text-right text-ink-3">{row.n}</span>
              <span className="select-none">+</span>
              <span className="whitespace-pre">{row.code}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="m-3 rounded-xl border border-accent/30 bg-page/80">
        <div className="type-in flex flex-wrap items-center gap-2 px-4 pt-3 text-xs">
          <span style={{ '--i': 0 }}>
            <BotAvatar />
          </span>
          <span style={{ '--i': 1 }} className="font-semibold text-ink">
            autoreviewer-app
          </span>
          <span style={{ '--i': 1 }} className="rounded border border-line px-1.5 text-ink-3">
            bot
          </span>
          <span style={{ '--i': 2 }} className="text-ink-3">
            commented on line {comment.line}
          </span>
        </div>
        <div className="px-4 py-3">
          <CommentBody comment={comment} animate />
        </div>
        <Reactions />
      </div>
      <figcaption className="px-4 pb-3 text-xs text-ink-3">
        Quoted word for word from the bot&apos;s review of{' '}
        <a
          href={SANDBOX_PR.url}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-ink"
        >
          sandbox PR #{SANDBOX_PR.number}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        .
      </figcaption>
    </figure>
  );
}
