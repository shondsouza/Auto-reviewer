import { Link } from 'react-router-dom';
import EmptyState from '../components/EmptyState.jsx';

/** Fallback for unknown URLs. */
export default function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      action={
        <Link to="/" className="text-sm text-series underline">
          Back to the dashboard
        </Link>
      }
    />
  );
}
