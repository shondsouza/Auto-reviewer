/**
 * One numbered feature: number, heading, short description and three bullets beside a visual.
 * `reverse` puts the visual on the left on wide screens, so blocks alternate.
 */
export default function FeatureBlock({ number, title, description, bullets, visual, reverse }) {
  const id = `feature-${number}`;
  return (
    <article
      aria-labelledby={id}
      className="reveal grid items-center gap-10 lg:grid-cols-2 lg:gap-16"
    >
      <div className={`min-w-0 space-y-5 ${reverse ? 'lg:order-2' : ''}`}>
        <p className="font-mono text-sm text-accent">{number}</p>
        <h3 id={id} className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h3>
        <p className="text-lg leading-relaxed text-ink-2 text-pretty">{description}</p>
        <ul className="space-y-3">
          {bullets.map((b) => (
            <li key={b} className="flex gap-3 text-ink-2">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="mt-0.5 h-5 w-5 shrink-0 text-accent"
              >
                <path
                  d="m5 10.5 3.2 3.2L15 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={`relative min-w-0 ${reverse ? 'lg:order-1' : ''}`}>
        <div aria-hidden="true" className="glow absolute -inset-6 -z-10" />
        {visual}
      </div>
    </article>
  );
}
