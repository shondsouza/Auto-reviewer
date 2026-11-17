import { Link } from 'react-router-dom';
import EmptyState from '../components/EmptyState.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/** Fallback for unknown URLs. */
export default function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <EmptyState
      title="Page not found"
      action={
        <Link
          to="/dashboard"
          className="inline-flex min-h-9 items-center text-sm text-series underline focus-visible:outline-2 focus-visible:outline-series"
        >
          Back to the dashboard
        </Link>
      }
    />
  );
}
