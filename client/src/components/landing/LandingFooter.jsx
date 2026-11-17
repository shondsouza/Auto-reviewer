import { Link } from 'react-router-dom';
import { AUTHOR, INSTALL_URL, QA_REPORT_URL, REPORT_BUG_URL, SOURCE_URL } from '../../lib/links.js';
import { focusRing } from '../../lib/ui.js';
import Logo from '../Logo.jsx';
import CTAButton from './CTAButton.jsx';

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

/**
 * Landing-page footer: a huge faint "AutoReviewer" wordmark, with a card holding the links,
 * the install button and the author laid over its lower half.
 */
export default function LandingFooter() {
  return (
    <footer className="relative isolate overflow-hidden pt-4">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="orb orb-drift left-[12%] top-[30%] h-72 w-72 bg-[rgb(62_230_176/0.16)]" />
        <div className="orb orb-drift-slow right-[10%] top-[45%] h-64 w-64 bg-[rgb(56_189_248/0.13)]" />
      </div>
      <p
        aria-hidden="true"
        className="pointer-events-none select-none whitespace-nowrap bg-[linear-gradient(180deg,rgb(242_244_247/0.22)_0%,rgb(242_244_247/0.04)_85%)] bg-clip-text text-center text-[13vw] font-semibold leading-none tracking-tighter text-transparent"
      >
        AutoReviewer
      </p>

      <div className="relative mx-auto -mt-[6.5vw] max-w-5xl px-4 pb-12 sm:pb-16">
        <div className="glass rounded-[2rem] p-7 sm:p-10">
          <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
            <div className="space-y-5">
              <p className="inline-flex items-center gap-2 text-lg font-semibold">
                <Logo size={24} /> AutoReviewer
              </p>
              <p className="max-w-sm text-sm leading-relaxed text-ink-2">
                AI code review for GitHub pull requests. Free beta. Comments are AI-generated:
                verify before acting.
              </p>
              <CTAButton href={INSTALL_URL} external>
                Install free on GitHub <span aria-hidden="true">→</span>
              </CTAButton>
            </div>

            <Column title="Product">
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
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-ink-3">
            <p className="font-mono">© 2026 AutoReviewer · Built by {AUTHOR.name}</p>
            <p className="flex gap-4">
              {AUTHOR.github ? <Ext href={AUTHOR.github}>GitHub</Ext> : <span>GitHub</span>}
              {AUTHOR.linkedin ? <Ext href={AUTHOR.linkedin}>LinkedIn</Ext> : <span>LinkedIn</span>}
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
