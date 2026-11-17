import { Navigate } from 'react-router-dom';
import { useMe } from '../hooks/useMe.js';
import Landing from './Landing.jsx';

/**
 * "/": the landing page for visitors; a signed-in user goes straight to their dashboard. The
 * landing page shows while sign-in status is still loading (a cold start can take ~30 s), so a
 * first-time visitor never waits on a spinner to see what this is.
 */
export default function Home() {
  const { me } = useMe();
  if (me?.user) return <Navigate to="/dashboard" replace />;
  return <Landing me={me} />;
}
