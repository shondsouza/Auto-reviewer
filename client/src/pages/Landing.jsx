import { LoginNotice } from '../components/AccountNotices.jsx';
import StatCard from '../components/StatCard.jsx';
import CodeReviewMock from '../components/landing/CodeReviewMock.jsx';
import CTAButton from '../components/landing/CTAButton.jsx';
import Eyebrow from '../components/landing/Eyebrow.jsx';
import FeatureBlock from '../components/landing/FeatureBlock.jsx';
import {
  FlowVisual,
  LineCheckVisual,
  PrivacyVisual,
} from '../components/landing/FeatureVisuals.jsx';
import LandingFooter from '../components/landing/LandingFooter.jsx';
import LandingNav from '../components/landing/LandingNav.jsx';
import LiveStats from '../components/landing/LiveStats.jsx';
import Photo from '../components/landing/Photo.jsx';
import Section from '../components/landing/Section.jsx';
import { useReveal } from '../components/landing/useReveal.js';
import { PHOTOS } from '../content/credits.js';
import { ENGINEERING, FAQ, PR3_COMMENTS, STEPS } from '../content/landing.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { INSTALL_URL, QA_REPORT_URL, SOURCE_URL } from '../lib/links.js';
import { focusRing } from '../lib/ui.js';

/* ------------------------------------------------------------------------------------------ */

/**
 * The hero's background starts at the very top of the page, behind the floating glass nav, so
 * the glass has colour to bend: a green aurora over a dark treeline, shown nearly as-is. A
 * soft shade behind the headline keeps the text readable, and the photo fades into the page
 * at the bottom.
 */
function HeroBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-x-0 top-0 -z-10 h-[52rem] overflow-hidden sm:h-[56rem]"
    >
      <Photo
        photo={PHOTOS.hero}
        priority
        imgClassName="object-[center_40%]"
        overlay="bg-[radial-gradient(ellipse_45%_32%_at_50%_42%,rgb(11_13_16/0.55),transparent),linear-gradient(180deg,rgb(11_13_16/0.3)_0%,rgb(11_13_16/0.15)_45%,rgb(11_13_16/0.55)_78%,var(--page)_100%)]"
      />
    </div>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      <div className="mx-auto flex max-w-4xl flex-col items-center px-4 pb-16 pt-24 text-center sm:pt-32 lg:pt-40">
        <p className="glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs text-ink-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
          AI code review for GitHub · Free beta
        </p>
        <h1
          id="hero-title"
          className="mt-7 text-[2.5rem] font-semibold leading-[1.05] tracking-tight text-balance sm:text-6xl lg:text-7xl"
        >
          Catch the real bugs in every pull request
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-2 text-pretty sm:text-xl">
          At most five comments, on the lines you added: bugs, security holes, missing error
          handling. Never style.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <CTAButton href={INSTALL_URL} external size="lg">
            Install free on GitHub <span aria-hidden="true">→</span>
          </CTAButton>
          <CTAButton to="/demo" variant="secondary" size="lg">
            See live demo
          </CTAButton>
        </div>
      </div>

      <div className="relative mx-auto max-w-3xl px-4 pb-24 sm:pb-32">
        <div
          aria-hidden="true"
          className="glow absolute inset-x-0 -top-10 bottom-10 -z-10 opacity-60"
        />
        <CodeReviewMock comments={PR3_COMMENTS} />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */

const NOISE = [
  {
    title: 'Style nitpicks',
    text: 'Twenty comments about quotes and spacing bury the one about the SQL injection.',
  },
  {
    title: 'Comments on the wrong line',
    text: 'A model invents a line number, the comment lands on code you never touched, and trust is gone.',
  },
  {
    title: 'Walls of text',
    text: 'Essays nobody reads. After a week the bot is muted and real bugs slip through again.',
  },
];

function Problem() {
  return (
    <section
      aria-labelledby="problem-title"
      className="relative isolate overflow-hidden py-24 sm:py-32"
    >
      <Photo
        photo={PHOTOS.problem}
        overlay="bg-[linear-gradient(180deg,var(--page)_0%,rgb(11_13_16/0.88)_30%,rgb(11_13_16/0.88)_70%,var(--page)_100%)]"
      />
      <div className="mx-auto max-w-6xl px-4">
        <div className="reveal max-w-3xl space-y-4">
          <Eyebrow>The problem</Eyebrow>
          <h2
            id="problem-title"
            className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-5xl"
          >
            Noisy review bots get ignored.
          </h2>
          <p className="text-lg leading-relaxed text-ink-2">
            Most AI reviewers talk too much. Teams stop reading, and the comment that mattered is
            lost in the pile.
          </p>
        </div>
        <ul className="mt-12 grid gap-4 md:grid-cols-3">
          {NOISE.map((n) => (
            <li
              key={n.title}
              className="reveal rounded-2xl border border-line bg-surface/80 p-6 backdrop-blur"
            >
              <p className="flex items-center gap-2 font-medium">
                <span aria-hidden="true" className="text-crit-fg">
                  ✕
                </span>
                {n.title}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{n.text}</p>
            </li>
          ))}
        </ul>
        <p className="reveal mt-12 max-w-3xl text-2xl font-medium leading-snug tracking-tight text-balance sm:text-3xl">
          AutoReviewer is built to <span className="text-accent">say less</span>, and to say it on
          the right line.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */

function Features() {
  return (
    <Section
      id="features"
      eyebrow="Features"
      title="Fewer comments. Better ones."
      intro="Four decisions that keep the signal high and the bill at zero."
      className="py-24 sm:py-32"
    >
      <div className="space-y-24 lg:space-y-32">
        <FeatureBlock
          number="01"
          title="Reviews that matter"
          description="It looks for bugs, security holes, missing error handling and logic errors. Everything else stays out of your pull request."
          bullets={[
            'Never comments on style or formatting',
            'At most 5 comments per PR, the most severe first',
            'Posted as a comment review: it never approves or blocks',
          ]}
          visual={<CodeReviewMock comments={PR3_COMMENTS} variant="stack" />}
        />
        <FeatureBlock
          number="02"
          title="Precise. No made-up line numbers."
          description="Every comment the model returns is checked against the real diff before it is posted. If the line is not one the PR added, the comment is dropped."
          bullets={[
            'Line numbers validated against the diff',
            'Structured output validated with a schema',
            'Prompt-injection defence: the diff is treated as data, never as instructions',
          ]}
          visual={<LineCheckVisual />}
          reverse
        />
        <FeatureBlock
          number="03"
          title="Private by design"
          description="Built so you can point it at real code. It keeps what the dashboard needs and nothing more."
          bullets={[
            'Per-repository access: you only see reviews of repositories you can open',
            'Private repositories go to Groq only; no source code is stored',
            'Deleted after 90 days, and at once when you uninstall',
          ]}
          visual={<PrivacyVisual />}
        />
        <FeatureBlock
          number="04"
          title="Built to stay up on free tiers"
          description="Free LLM tiers rate-limit and fail. The pipeline expects that and keeps going."
          bullets={[
            'Groq first, Google Gemini as fallback, with retry and backoff',
            'Duplicate webhook deliveries ignored: each commit is reviewed once',
            'Daily fair-use caps, plus opt-outs: skip-autoreviewer label, drafts, bot PRs',
          ]}
          visual={<FlowVisual />}
          reverse
        />
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------------------------------ */

const STEP_ICONS = [
  // download / install
  'M12 4v10m0 0-4-4m4 4 4-4M5 18h14',
  // pull request
  'M7 5v14M7 5a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0 .01M17 17V10a3 3 0 0 0-3-3h-3m0 0 2-2m-2 2 2 2',
  // comment
  'M5 6h14v9H10l-4 3v-3H5z M9 10h6',
];

function HowItWorks() {
  return (
    <Section
      id="how-it-works"
      eyebrow="How it works"
      title="Three steps. No config."
      intro="No YAML, no API keys, nothing to host. Install it and open a pull request."
      center
      className="border-y border-line bg-surface/30 py-24 sm:py-32"
    >
      <ol className="grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            className="reveal relative overflow-hidden rounded-2xl border border-line bg-surface p-7"
          >
            <span
              aria-hidden="true"
              className="absolute -right-2 -top-6 font-mono text-8xl font-bold text-raised"
            >
              {i + 1}
            </span>
            <span className="relative grid h-11 w-11 place-items-center rounded-xl bg-accent/12 ring-1 ring-accent/40">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 text-accent">
                <path
                  d={STEP_ICONS[i]}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <p className="relative mt-5 font-mono text-xs text-ink-3">Step {i + 1}</p>
            <h3 className="relative mt-1 text-lg font-semibold">{s.title}</h3>
            <p className="relative mt-2 text-sm leading-relaxed text-ink-2">{s.text}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ------------------------------------------------------------------------------------------ */

function DashboardPreview() {
  return (
    <Section
      id="demo"
      eyebrow="Dashboard"
      title="Every review, in one place."
      intro="Totals, reviews per day, issues by severity and category, and each finding with a link back to the line on GitHub. This is the real dashboard, showing the public demo repository."
      className="py-24 sm:py-32"
    >
      <div className="reveal relative">
        <div aria-hidden="true" className="glow absolute -inset-x-10 -inset-y-16 -z-10" />
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl shadow-black/60">
          <div className="flex items-center gap-2 border-b border-line bg-raised px-4 py-2.5">
            <span aria-hidden="true" className="flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-line" />
              <span className="h-2.5 w-2.5 rounded-full bg-line" />
              <span className="h-2.5 w-2.5 rounded-full bg-line" />
            </span>
            <span className="mx-auto rounded-md bg-page px-3 py-0.5 font-mono text-xs text-ink-3">
              autoreviewerapp-mu.vercel.app/demo
            </span>
          </div>
          <img
            src="/dashboard-preview.webp"
            srcSet="/dashboard-preview-720.webp 720w, /dashboard-preview.webp 1440w"
            sizes="(min-width: 1152px) 1120px, 100vw"
            width="1440"
            height="900"
            loading="lazy"
            decoding="async"
            alt="The AutoReviewer dashboard for the demo repository: totals, a reviews-per-day chart, issues by severity and category, and the review history table."
            className="block h-auto w-full"
          />
        </div>
        <div className="mt-8 flex justify-center">
          <CTAButton to="/demo" size="lg">
            Explore the live demo <span aria-hidden="true">→</span>
          </CTAButton>
        </div>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------------------------------ */

function Engineering() {
  const e = ENGINEERING;
  const cards = [
    ['Server tests', e.serverTests, 'All passing'],
    ['Client tests', e.clientTests, 'All passing'],
    ['Server coverage', e.statementCoverage, 'Of statements'],
    [
      'Accessibility',
      e.lighthouse.accessibility,
      `Lighthouse · best practices ${e.lighthouse.bestPractices}`,
    ],
    ['Mobile performance', e.lighthouse.performanceMobile, 'Lighthouse, local build'],
    ['Prod vulnerabilities', e.prodVulnerabilities, 'npm audit --omit=dev'],
  ];
  return (
    <section
      id="engineering"
      aria-labelledby="engineering-title"
      className="relative isolate scroll-mt-24 overflow-hidden py-24 sm:py-32"
    >
      <Photo
        photo={PHOTOS.engineering}
        overlay="bg-[linear-gradient(180deg,var(--page)_0%,rgb(11_13_16/0.9)_25%,rgb(11_13_16/0.9)_75%,var(--page)_100%)]"
      />
      <div className="mx-auto grid max-w-6xl gap-12 px-4 lg:grid-cols-[1fr_1.3fr] lg:items-center">
        <div className="reveal min-w-0 space-y-5">
          <Eyebrow>Open engineering</Eyebrow>
          <h2
            id="engineering-title"
            className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-5xl"
          >
            Tested like it matters.
          </h2>
          <p className="text-lg leading-relaxed text-ink-2">
            The code, the tests and a full QA report are public. Every number here comes from a real
            run, not a pitch deck.
          </p>
          <div className="flex flex-wrap gap-3">
            <CTAButton href={SOURCE_URL} external variant="secondary">
              View the source
            </CTAButton>
            <CTAButton href={QA_REPORT_URL} external variant="ghost">
              Read the QA report <span aria-hidden="true">→</span>
            </CTAButton>
          </div>
        </div>
        <div className="reveal grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
          {cards.map(([label, value, hint]) => (
            <StatCard
              key={label}
              label={label}
              value={value}
              hint={hint}
              tone="accent"
              className="bg-surface/85 backdrop-blur"
            />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */

function Faq() {
  return (
    <Section id="faq" eyebrow="FAQ" title="Questions, answered." center className="py-24 sm:py-32">
      <div className="faq reveal mx-auto max-w-3xl divide-y divide-line rounded-2xl border border-line bg-surface">
        {FAQ.map(({ q, a }) => (
          <details key={q} className="group">
            <summary
              className={`flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left font-medium hover:text-accent ${focusRing}`}
            >
              {q}
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="faq-icon h-5 w-5 shrink-0 text-ink-3 transition-transform"
              >
                <path
                  d="M10 4v12M4 10h12"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </summary>
            <p className="px-5 pb-5 leading-relaxed text-ink-2">{a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------------------------------ */

function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="px-4 pb-12 sm:pb-16">
      <div className="reveal relative isolate mx-auto max-w-6xl overflow-hidden rounded-3xl border border-accent/30 px-6 py-16 text-center sm:px-12 sm:py-24">
        <Photo
          photo={PHOTOS.cta}
          overlay="bg-[radial-gradient(ellipse_at_center,rgb(11_13_16/0.78)_0%,rgb(11_13_16/0.92)_70%)]"
        />
        <Eyebrow className="justify-center">Free beta</Eyebrow>
        <h2
          id="cta-title"
          className="mx-auto mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl"
        >
          Start reviewing smarter — <span className="text-fade">free.</span>
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-ink-2">
          Install it on one repository, open a pull request, and see what it finds.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <CTAButton href={INSTALL_URL} external size="lg">
            Install free on GitHub <span aria-hidden="true">→</span>
          </CTAButton>
          <CTAButton to="/demo" variant="secondary" size="lg">
            See live demo
          </CTAButton>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */

/** The marketing page a logged-out visitor sees at "/". */
export default function Landing({ me }) {
  useDocumentTitle();
  useReveal();
  return (
    <div className="relative isolate flex min-h-screen flex-col">
      <HeroBackdrop />
      <a
        href="#main"
        className={`sr-only rounded-md bg-surface px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 ${focusRing}`}
      >
        Skip to content
      </a>
      <LandingNav me={me} />
      <LoginNotice />
      <main id="main" tabIndex={-1} className="flex-1 overflow-x-clip outline-none">
        <Hero />
        <LiveStats />
        <Problem />
        <Features />
        <HowItWorks />
        <DashboardPreview />
        <Engineering />
        <Faq />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
