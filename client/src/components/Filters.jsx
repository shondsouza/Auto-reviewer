const selectClass =
  'rounded-md border border-line bg-surface min-h-9 px-2 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-series';

/** Repo and severity filters, in one row above the table. */
export default function Filters({ repos, repo, severity, onChange }) {
  // A repo from the URL may not be in the list yet (stats still loading): keep it selectable.
  const options = repo && !repos.includes(repo) ? [repo, ...repos] : repos;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs text-ink-2">
        Repository
        <select
          className={selectClass}
          value={repo}
          onChange={(e) => onChange({ repo: e.target.value })}
        >
          <option value="">All repositories</option>
          {options.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-2">
        Has issues of severity
        <select
          className={selectClass}
          value={severity}
          onChange={(e) => onChange({ severity: e.target.value })}
        >
          <option value="">Any</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Info</option>
        </select>
      </label>
    </div>
  );
}
