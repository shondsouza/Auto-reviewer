import { helpfulStat } from '../../lib/helpful.js';
import DailyChart from './DailyChart.jsx';
import { Kpi, Meter, Panel } from './parts.jsx';
import { formatNumber } from '../../lib/visitor.js';

/** App health at a glance: who is here, installs, quality, today's quota and the last 14 days. */
export default function OverviewTab({ data, onShowVisitors }) {
  const { installations, activeInstallations, quotaToday: q, perDay } = data;
  const visitors = data.visitors;
  const helpful = helpfulStat(data.helpful);
  const online = visitors?.online?.length ?? 0;
  const fileCap = q.filesPerInstallationCap * Math.max(1, q.installationsActive);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Online now"
          tone="live"
          value={online}
          hint="See who →"
          onClick={onShowVisitors}
        />
        <Kpi
          label="Visitors today"
          value={formatNumber(visitors?.today.visitors)}
          hint={`${formatNumber(visitors?.today.views)} page views (UTC day)`}
        />
        <Kpi
          label="Installations"
          value={installations.current}
          hint={`${activeInstallations} active · ${installations.ever} ever installed`}
        />
        <Kpi label="Helpful rate" value={helpful.value} hint={helpful.hint} />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel title="Today's quota" labelledBy="quota-heading" subtitle="Resets at 00:00 UTC">
          <div className="space-y-5">
            <Meter label="Groq tokens" used={q.tokens} cap={q.tokenCap} />
            <Meter
              label="Files reviewed"
              used={q.files}
              cap={fileCap}
              detail={`${q.installationsActive} ${
                q.installationsActive === 1 ? 'installation' : 'installations'
              } active, ${q.filesPerInstallationCap} files each`}
            />
          </div>
        </Panel>
        <DailyChart data={perDay} />
      </div>
    </div>
  );
}
