import { Link } from 'react-router-dom';
import { CREDITS } from '../../content/credits.js';
import { AUTHOR, INSTALL_URL, QA_REPORT_URL, REPORT_BUG_URL, SOURCE_URL } from '../../lib/links.js';
import { focusRing } from '../../lib/ui.js';
import Logo from '../Logo.jsx';

const link = `rounded-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline ${focusRing}`;

function Ext({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={link}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Column({ title, children }) {
  return (
    <div>
      <h2 className="font-mono text-xs uppercase tracking-[0.14em] text-ink-3">{title}</h2>
      <ul className="mt-4 space-y-3 text-sm">{children}</ul>
    </div>
  );
}

/** Landing-page footer: product links, project links, photo credits and the author. */
export default function LandingFooter() {
  return (
    <footer className="border-t border-line bg-surface/40">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          <p className="inline-flex items-center gap-2 text-lg font-semibold">
            <Logo size={24} /> AutoReviewer
          </p>
          <p className="text-sm leading-relaxed text-ink-3">
            AI code review for GitHub pull requests. Free beta. Comments are AI-generated: verify
            before acting.
          </p>
        </div>

        <Column title="Product">
          <li>
            <Ext href={INSTALL_URL}>Install on GitHub</Ext>
          </li>
          <li>
            <Link to="/demo" className={link}>
              Live demo
            </Link>
          </li>
          <li>
            <a href="#faq" className={link}>
              FAQ
            </a>
          </li>
          <li>
            <Link to="/privacy" className={link}>
              Privacy
            </Link>
          </li>
        </Column>

        <Column title="Project">
          <li>
            <Ext href={SOURCE_URL}>GitHub repository</Ext>
          </li>
          <li>
            <Ext href={QA_REPORT_URL}>QA report</Ext>
          </li>
          <li>
            <Ext href={REPORT_BUG_URL}>Report a bug</Ext>
          </li>
        </Column>

        <Column title="Photos">
          {CREDITS.map((c) => (
            <li key={c.id} className="text-ink-3">
              <Ext href={c.page}>{c.what}</Ext> by {c.author} on Unsplash
            </li>
          ))}
        </Column>
      </div>

      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-ink-3">
          <p>© 2026 AutoReviewer · Built by {AUTHOR.name}</p>
          <p className="flex gap-4">
            {AUTHOR.github ? <Ext href={AUTHOR.github}>GitHub</Ext> : <span>GitHub</span>}
            {AUTHOR.linkedin ? <Ext href={AUTHOR.linkedin}>LinkedIn</Ext> : <span>LinkedIn</span>}
          </p>
        </div>
      </div>
    </footer>
  );
}
