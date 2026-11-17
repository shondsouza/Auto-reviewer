import Eyebrow from './Eyebrow.jsx';

/**
 * A landing-page section: eyebrow, h2 and intro, then the content. The section is labelled by
 * its heading, and fades in on scroll (see useReveal).
 */
export default function Section({
  id,
  eyebrow,
  title,
  intro,
  center = false,
  className = '',
  children,
}) {
  const titleId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={titleId} className={`scroll-mt-24 ${className}`}>
      <div className="mx-auto max-w-6xl px-4">
        <div className={`reveal max-w-2xl space-y-4 ${center ? 'mx-auto text-center' : ''}`}>
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h2
            id={titleId}
            className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-5xl"
          >
            {title}
          </h2>
          {intro && <p className="text-lg leading-relaxed text-ink-2 text-pretty">{intro}</p>}
        </div>
        {children && <div className="mt-12">{children}</div>}
      </div>
    </section>
  );
}
