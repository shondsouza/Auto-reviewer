import { lazy } from 'react';
import { Navigate, useOutletContext } from 'react-router-dom';

// Loaded on demand so the landing page does not download the chart library.
const Dashboard = lazy(() => import('./Dashboard.jsx'));

/**
 * "/dashboard": your own reviews. A visitor who is not signed in is sent to the demo. While
 * sign-in status loads, the dashboard renders (the API answers with demo data until then).
 */
export function DashboardPage() {
  const { me } = useOutletContext() ?? {};
  if (me && !me.user) return <Navigate to="/demo" replace />;
  return <Dashboard title="Dashboard" />;
}

/**
 * "/demo": the dashboard showing the public demo repository. The API scopes data to the
 * signed-in user, so a signed-in user is sent to their own dashboard instead.
 */
export function DemoPage() {
  const { me } = useOutletContext() ?? {};
  if (me?.user) return <Navigate to="/dashboard" replace />;
  return <Dashboard title="Live demo" demo />;
}
