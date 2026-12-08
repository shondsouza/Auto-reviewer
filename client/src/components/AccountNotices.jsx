import { useSearchParams } from 'react-router-dom';
import { loginUrl } from '../api/me.js';
import { INSTALL_URL } from '../lib/links.js';

const NOTICES = {
  failed: 'Sign-in did not complete. Please try again.',
  cancelled: 'Sign-in was cancelled.',
};

// A soft pill under the floating header; wraps to a rounded box on narrow screens.
const bar =
  'mx-auto mt-3 w-fit max-w-[calc(100%-2rem)] rounded-2xl border border-white/10 px-4 py-2 text-center text-sm backdrop-blur-md sm:rounded-full';

/** The alert shown after a failed or cancelled sign-in (the server redirects to "/?login=..."). */
export function LoginNotice() {
  const [params] = useSearchParams();
  const loginResult = NOTICES[params.get('login')];
  if (!loginResult) return null;
  return (
    <p role="alert" className={`${bar} bg-crit-bg/80 text-crit-fg`}>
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
        <p className={`${bar} bg-info-bg/70 text-info-fg`}>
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
      {/* When GitHub could not be asked, repoCount is 0 because nothing could be read, not
          because the App is missing: telling the user to install it would be wrong. */}
      {me?.user && me.repoCount === 0 && !me.accessDegraded && (
        <p className={`${bar} bg-info-bg/70 text-info-fg`}>
          AutoReviewer is not installed on any of your repositories yet.{' '}
          <a className="underline" href={INSTALL_URL} target="_blank" rel="noopener noreferrer">
            Install it on a repository
          </a>{' '}
          and your reviews will show up here.
        </p>
      )}
      {me?.user && me.accessDegraded && (
        <p role="status" className={`${bar} bg-warn-bg/80 text-warn-fg`}>
          GitHub could not be reached to check your repositories, so your reviews cannot be shown
          right now. Try again in a minute.
        </p>
      )}
      {me?.user && me.accessTruncated && (
        <p role="status" className={`${bar} bg-warn-bg/80 text-warn-fg`}>
          You can access a very large number of repositories; only the first 1,000 are included.
        </p>
      )}
    </>
  );
}
