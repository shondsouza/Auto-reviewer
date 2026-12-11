import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const EXTERNAL = { target: '_blank', rel: 'noopener noreferrer' };
const LINK = 'underline hover:text-ink focus-visible:outline-2 focus-visible:outline-series';

function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** What AutoReviewer sends, stores and deletes, in plain English. */
export default function Privacy() {
  useDocumentTitle('Privacy');

  return (
    <article className="mx-auto max-w-3xl space-y-6 text-sm leading-relaxed text-ink-2">
      <h1 className="text-2xl font-semibold text-ink">Privacy</h1>
      <p>
        AutoReviewer is a free, hobby-scale GitHub App. This page says what it does with your code
        and your data. It is not legal advice and it is not a contract.
      </p>

      <Section title="What is sent to an AI provider">
        <p>
          When a pull request is opened or updated, AutoReviewer reads the changed files and sends,
          for each file it reviews, the file path and the diff (the changed lines with a little
          surrounding context) to a language model. Files such as lock files, build output and
          binaries are skipped.
        </p>
        <p>
          <strong>Public repositories only:</strong> more code from the same file is sent too, such
          as the function around a change and the imports, so the model does not have to guess. For
          private repositories only the path and the diff are sent.
        </p>
        <p>
          The provider is <strong>Groq</strong> first. If Groq fails, public repositories fall back
          to <strong>Google Gemini</strong>. Private repositories are sent to Groq only, unless the
          operator has turned on the Gemini fallback for private code. If Groq cannot review a
          private file, the file is reported as not reviewed instead of being sent elsewhere.
        </p>
        <p>
          These are free tiers, and a provider&apos;s free-tier terms can differ from its paid
          terms, including what it may do with prompts. Read them before installing on code you care
          about:{' '}
          <a className={LINK} href="https://groq.com/privacy-policy" {...EXTERNAL}>
            Groq privacy policy
          </a>
          ,{' '}
          <a className={LINK} href="https://ai.google.dev/gemini-api/terms" {...EXTERNAL}>
            Gemini API terms
          </a>
          .
        </p>
      </Section>

      <Section title="What is stored">
        <p>
          AutoReviewer does <strong>not</strong> store your diffs or source files. For each review
          it keeps: the repository name, pull request number, title and link, the author&apos;s
          GitHub login, the commit SHA, the paths of the files it reviewed or skipped, and each
          finding (file, line, severity, category, message and suggestion).
        </p>
        <p>
          One caveat: the finding text is written by the AI and can quote short pieces of the code
          it is commenting on. When you sign in, a session (your GitHub login, avatar and an
          encrypted access token) is stored so you stay signed in. At sign-in your verified email
          addresses are read from GitHub only to check them against the site&apos;s admin list; they
          are not stored. Data is stored in MongoDB Atlas.
        </p>
        <p>
          Each inline comment asks for a 👍 or 👎 reaction. When the pull request closes, the number
          of each reaction on the bot&apos;s comments is stored with the review. Only counts are
          kept, never who reacted. The operator also keeps a record of each installation: the
          account name and type while the App is installed, and only the install and removal dates
          after it is uninstalled (the name is erased).
        </p>
      </Section>

      <Section title="Visits to this website">
        <p>
          When you open a page on this website, the operator logs the visit: the time, the page,
          your IP address with its last part removed (your network, not your exact address), the
          approximate location the hosting provider derives from it (city, region and country), your
          browser, operating system and device type, your screen size, time zone and language, and
          the website you came from (its name only, not the full address). If you are signed in,
          your GitHub login is logged too.
        </p>
        <p>
          Pages viewed in the same browser tab are grouped into one visit, using a random id the tab
          keeps in its session storage (not a cookie; it is gone when the tab closes, and means
          nothing outside this site). For each visit the operator sees how you arrived (a search
          engine, a social site, another link, or typed in), any campaign tags in the link (such as
          utm_source), the pages you opened in order, and how long the tab was in view. While the
          tab is in view it checks in once a minute, which shows the operator who is on the site
          right now.
        </p>
        <p>
          If your browser sends Global Privacy Control or Do Not Track, none of that is logged and
          no visit is kept: the page view only adds one to the anonymous count.
        </p>
        <p>
          This is used only to see how many people visit and where they come from. It is visible
          only to the operator, uses no cookies, is not shared with anyone, and is deleted
          automatically after 30 days. Search engines and other automated visitors are not logged.
        </p>
      </Section>

      <Section title="Who can see it">
        <p>
          Signed-in users see only reviews for repositories they can access on GitHub. Signed-out
          visitors see only the demo repositories. Nothing is sold or shared for advertising.
        </p>
      </Section>

      <Section title="How long it is kept, and how to delete it">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Reviews are deleted automatically after the retention period (90 days by default).
          </li>
          <li>
            <strong>Uninstall the App</strong> and every review of that installation is deleted.
          </li>
          <li>
            <strong>Remove a repository</strong> from the App&apos;s repository list and its reviews
            are deleted.
          </li>
          <li>
            Signing out ends your session immediately. Revoking the App in your GitHub settings does
            too.
          </li>
        </ul>
        <p>
          Comments the bot already posted on your pull requests stay on GitHub; delete them there if
          you want them gone.
        </p>
      </Section>

      <Section title="Questions">
        <p>
          Open an issue on the{' '}
          <a
            className={LINK}
            href="https://github.com/shondsouza/Auto-reviewer/issues"
            {...EXTERNAL}
          >
            project repository
          </a>
          .
        </p>
      </Section>
    </article>
  );
}
