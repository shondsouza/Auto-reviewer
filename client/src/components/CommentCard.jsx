import SeverityBadge from './SeverityBadge.jsx';

/** One finding: where it is, how severe, what is wrong and a suggested fix. */
export default function CommentCard({ comment }) {
  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={comment.severity} />
        <span className="rounded-full bg-page px-2 py-0.5 text-xs text-ink-2">
          {comment.category}
        </span>
        <code className="text-xs text-ink-2">
          {comment.path}:{comment.line}
        </code>
      </div>
      <p className="mt-2 text-sm">{comment.message}</p>
      {comment.suggestion && (
        <p className="mt-2 rounded-md bg-page px-3 py-2 text-sm text-ink-2">
          <span className="font-medium text-ink">Suggestion: </span>
          {comment.suggestion}
        </p>
      )}
    </li>
  );
}
