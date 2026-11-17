/** Small mint monospace label above a heading, e.g. "01 · Reviews that matter". */
export default function Eyebrow({ children, className = '' }) {
  return (
    <p
      className={`inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.14em] text-label ${className}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
      {children}
    </p>
  );
}
