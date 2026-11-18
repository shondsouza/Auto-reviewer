import { Navigate } from 'react-router-dom';
import LoadingState from '../components/LoadingState.jsx';
import { signedInHint, useMe } from '../hooks/useMe.js';
import Landing from './Landing.jsx';

/**
 * "/": the landing page for visitors; a signed-in user goes straight to their dashboard. A
 * first-time visitor sees the landing page while sign-in status is still loading (a cold start
 * can take ~30 s), so they never wait on a spinner to see what this is. A browser that was
 * signed in last time waits briefly instead, so it does not flash the logged-out page.
 */
export default function Home() {
  const { me, loading } = useMe();
  if (me?.user) return <Navigate to="/dashboard" replace />;
  if (loading && !me && signedInHint()) {
    return (
      <main className="grid min-h-screen place-items-center bg-page">
        <LoadingState label="Opening your dashboard" />
      </main>
    );
  }
  return <Landing me={me} />;
}
