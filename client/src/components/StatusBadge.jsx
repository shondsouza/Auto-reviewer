const STYLES = {
  completed: { label: 'Completed', glyph: '✓', cls: 'bg-ok-bg text-ok-fg' },
  partial: { label: 'Partial', glyph: '◐', cls: 'bg-warn-bg text-warn-fg' },
  failed: { label: 'Failed', glyph: '✕', cls: 'bg-crit-bg text-crit-fg' },
  in_progress: { label: 'In progress', glyph: '…', cls: 'bg-idle-bg text-idle-fg' },
};

/** Review status as colour + glyph + word. */
export default function StatusBadge({ status }) {
  const s = STYLES[status] ?? STYLES.in_progress;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}
    >
      <span aria-hidden="true">{s.glyph}</span>
      {s.label}
    </span>
  );
}
