import { useEffect, useState } from 'react';
import { diffLineUrl } from '../lib/github.js';
import SeverityBadge from './SeverityBadge.jsx';

/** `path:line`, linked to that line of the pull request's diff when the PR link is known. */
function Location({ comment, prUrl }) {
  const [href, setHref] = useState(null);
  useEffect(() => {
    if (!prUrl) return undefined;
    let cancelled = false;
    diffLineUrl(prUrl, comment.path, comment.line).then((url) => {
      if (!cancelled) setHref(url);
    });
    return () => {
      cancelled = true;
    };
  }, [prUrl, comment.path, comment.line]);

  const text = `${comment.path}:${comment.line}`;
  if (!prUrl) return <code className="text-xs text-ink-2">{text}</code>;
  return (
    <code className="text-xs">
      <a
        href={href ?? `${prUrl.replace(/\/$/, '')}/files`}
        target="_blank"
        rel="noopener noreferrer"
        title="Open this line in the pull request on GitHub"
        className="break-all text-series underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-series"
      >
        {text}
      </a>
    </code>
  );
}

/** One finding: where it is, how severe, what is wrong and a suggested fix. */
export default function CommentCard({ comment, prUrl = null }) {
  return (
    <li className="glass rounded-3xl p-5">
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={comment.severity} />
        <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-xs text-ink-2">
          {comment.category}
        </span>
        {comment.confidence && (
          <span
            className="rounded-full bg-white/[0.08] px-2 py-0.5 text-xs text-ink-2"
            title="How sure the AI was that this is a real problem"
          >
            {comment.confidence} confidence
          </span>
        )}
        <Location comment={comment} prUrl={prUrl} />
      </div>
      <p className="mt-2 text-sm">{comment.message}</p>
      {comment.suggestion && (
        <p className="mt-3 rounded-2xl bg-black/25 px-4 py-3 text-sm text-ink-2">
          <span className="font-medium text-ink">Suggestion: </span>
          {comment.suggestion}
        </p>
      )}
    </li>
  );
}
