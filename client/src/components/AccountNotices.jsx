import { useSearchParams } from 'react-router-dom';
import { loginUrl } from '../api/me.js';
import { INSTALL_URL } from '../lib/links.js';

const NOTICES = {
  failed: 'Sign-in did not complete. Please try again.',
  cancelled: 'Sign-in was cancelled.',
};

const bar = 'border-b border-line px-4 py-2 text-center text-sm';

/** The alert shown after a failed or cancelled sign-in (the server redirects to "/?login=..."). */
export function LoginNotice() {
  const [params] = useSearchParams();
  const loginResult = NOTICES[params.get('login')];
  if (!loginResult) return null;
  return (
    <p role="alert" className={`${bar} bg-crit-bg text-crit-fg`}>
      {loginResult}
    </p>
  );
}

/**
 * The strip under the header that says what the visitor is looking at: demo data when logged
 * out, an install prompt when signed in with no repositories, and a notice after a failed login.
 */
export default function AccountNotices({ me, returnTo }) {
  return (
    <>
      <LoginNotice />
      {me && !me.user && (
        <p className={`${bar} bg-info-bg text-info-fg`}>
          <strong>Demo data.</strong> You are looking at reviews of a public demo repository.
          {me.authEnabled && (
            <>
              {' '}
              <a className="underline" href={loginUrl(returnTo)}>
                Sign in with GitHub
              </a>{' '}
              to see reviews of your own repositories.
            </>
          )}
        </p>
      )}
      {me?.user && me.repoCount === 0 && (
        <p className={`${bar} bg-info-bg text-info-fg`}>
          AutoReviewer is not installed on any of your repositories yet.{' '}
          <a className="underline" href={INSTALL_URL} target="_blank" rel="noopener noreferrer">
            Install it on a repository
          </a>{' '}
          and your reviews will show up here.
        </p>
      )}
      {me?.user && me.accessDegraded && (
        <p role="status" className={`${bar} bg-warn-bg text-warn-fg`}>
          GitHub could not be reached to check your repositories, so only demo data is shown for
          now.
        </p>
      )}
      {me?.user && me.accessTruncated && (
        <p role="status" className={`${bar} bg-warn-bg text-warn-fg`}>
          You can access a very large number of repositories; only the first 1,000 are included.
        </p>
      )}
    </>
  );
}
