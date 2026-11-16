const STYLES = {
  critical: { label: 'Critical', glyph: '●', cls: 'bg-crit-bg text-crit-fg' },
  warning: { label: 'Warning', glyph: '▲', cls: 'bg-warn-bg text-warn-fg' },
  info: { label: 'Info', glyph: '◆', cls: 'bg-info-bg text-info-fg' },
};

/**
 * Severity as colour + a different shape + a word, so it never relies on colour alone.
 * With `count`, shows e.g. "● 2 Critical".
 */
export default function SeverityBadge({ severity, count }) {
  const s = STYLES[severity];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}
    >
      <span aria-hidden="true">{s.glyph}</span>
      {count !== undefined && <span>{count}</span>}
      <span>{s.label}</span>
    </span>
  );
}
