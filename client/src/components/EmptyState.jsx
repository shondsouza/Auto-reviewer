/** Message for a view with nothing to show, with an optional action. */
export default function EmptyState({ title, children, action }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-md text-sm text-ink-2">{children}</p>}
      {action}
    </div>
  );
}
