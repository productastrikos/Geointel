import { useMemo, useState } from 'react';
import {
  BarChart, Bar, LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { ListChecks, CheckCircle2, Timer, LifeBuoy, HeartHandshake, Gauge, AlertOctagon, Wrench, ClipboardList, CheckCheck, GraduationCap, ShieldCheck } from 'lucide-react';
import { Panel } from '../../components/ui/Primitives';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { useScenario, useModuleKpis, useAfterActionReplay } from '../../api/queries';
import { useStore } from '../../store/uiStore';
import { useTokens } from '../../lib/tokens';
import { fmtSimTime, fmtDateTimeIST } from '../../lib/format';

const EVENT_LABEL: Record<string, string> = {
  'hazard.onset': 'Hazard onset', main_shock: 'Main shock', warning: 'Early warning issued',
  'village.evacuated': 'Village evacuated', landfall: 'Landfall', roads_blocked: 'Roads blocked',
  'rescue.first': 'First rescue', 'team.rescue': 'Team rescue', relief: 'Relief phase begins',
  restoration: 'Restoration begins', breach: 'River breach', inundation: 'Inundation',
  aftershock: 'Aftershock', camps: 'Relief camps operational', 'advisory.applied': 'Advisory applied',
  'request.approved': 'Asset request approved', 'task.completed': 'Task completed',
};

const KPI_ICON: Record<string, any> = {
  total_missions_conducted: ListChecks, mission_success_rate: CheckCircle2, average_response_time_aar: Timer,
  rescue_success_rate: LifeBuoy, relief_coverage: HeartHandshake, resource_utilization: Gauge,
  unresolved_incidents: AlertOctagon, infrastructure_restoration: Wrench, outstanding_recommendations: ClipboardList,
  lessons_closed: CheckCheck, training_drill_coverage: GraduationCap, sop_compliance: ShieldCheck,
};

export default function Execution() {
  const scenario = useScenario();
  const theme = useStore((s) => s.theme);
  const t = useTokens(theme);
  const hazardMode = useStore((s) => s.hazardMode);
  const { data: moduleKpis } = useModuleKpis(hazardMode, 'after_action');
  const { data: replay } = useAfterActionReplay(hazardMode);
  const [scrubTick, setScrubTick] = useState(0);

  const effectiveTick = replay ? Math.min(scrubTick, replay.lastTick) : 0;
  const visibleEvents = useMemo(() => (replay?.events ?? []).filter((e) => e.tick <= effectiveTick), [replay, effectiveTick]);
  const evacuatedSoFar = useMemo(
    () => visibleEvents.filter((e) => e.kind === 'village.evacuated').reduce((sum, e) => sum + (Number(e.data.delta) || 0), 0),
    [visibleEvents],
  );
  const rescuedSoFar = useMemo(
    () => visibleEvents.filter((e) => e.kind === 'team.rescue').reduce((sum, e) => sum + (Number(e.data.give) || 0), 0),
    [visibleEvents],
  );
  // Scrub position is a tick internally, but operators should only ever see the simulated clock time
  // it corresponds to — found via the nearest recorded event at or before that tick.
  const atForTick = (t: number): string | null => {
    const upTo = (replay?.events ?? []).filter((e) => e.tick <= t);
    return upTo.length ? upTo[upTo.length - 1].at : replay?.onsetAt ?? null;
  };
  const effectiveAt = atForTick(effectiveTick);
  const lastAt = replay ? atForTick(replay.lastTick) : null;

  return (
    <>
      <KpiRow kpis={moduleKpis ?? []} icons={KPI_ICON} defaultIcon={Gauge} />

      {replay && replay.lastTick > 0 && (
        <Panel title="Replay" eyebrow="Scrub through the real dispatch and incident record">
          <input
            type="range" min={0} max={replay.lastTick} value={effectiveTick}
            onChange={(e) => setScrubTick(Number(e.target.value))}
            style={{ width: '100%' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--app-text-faint)', marginTop: 4, marginBottom: 14 }}>
            <span>Onset</span>
            <span style={{ fontWeight: 700, color: 'var(--app-accent)' }}>{effectiveAt ? fmtSimTime(effectiveAt) : 'Onset'}</span>
            <span>{lastAt ? fmtSimTime(lastAt) : ''}</span>
          </div>
          <div className="kv">
            <dt>Time to first rescue</dt><dd>{replay.firstRescueMinutes !== null ? `${replay.firstRescueMinutes} min` : '—'}</dd>
            <dt>Evacuated by this point</dt><dd>{evacuatedSoFar.toLocaleString('en-IN')}</dd>
            <dt>Rescued by this point</dt><dd>{rescuedSoFar.toLocaleString('en-IN')}</dd>
            <dt>Events so far</dt><dd>{visibleEvents.length} of {replay.events.length}</dd>
          </div>
          <ul className="timeline" style={{ padding: '14px 0 0', maxHeight: 240 }}>
            {visibleEvents.slice().reverse().slice(0, 30).map((e, i) => (
              <li key={i}>
                <span className="tl-dot" />
                <div>
                  <div className="tl-text">{EVENT_LABEL[e.kind] ?? e.kind}</div>
                  <div className="tl-meta">{fmtDateTimeIST(e.at)}</div>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Mission outcomes" eyebrow="Every completed or failed assistance mission — planned vs. actual response time, outcome and gaps">
        <OperationalInsightsTable hazard={hazardMode} kind="mission_outcome" title="Mission Outcomes" compact />
      </Panel>

      <div className="grid-2">
        <Panel title="Response time by district" eyebrow="Hours">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={scenario.execCharts.responseTimeByDistrict}>
              <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
              <XAxis dataKey="label" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={{ stroke: t['app-border'] }} tickLine={false} />
              <YAxis tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
              <Bar dataKey="value" fill={t['app-series-1']} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Rescues per hour" eyebrow="Field extractions">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={scenario.execCharts.rescuesPerHour}>
              <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
              <XAxis dataKey="label" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={{ stroke: t['app-border'] }} tickLine={false} />
              <YAxis tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
              <Line type="monotone" dataKey="value" stroke={t['app-teal']} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Evacuation progress" eyebrow="Cumulative % of at-risk population">
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={scenario.execCharts.evacuationProgress}>
              <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
              <XAxis dataKey="label" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={{ stroke: t['app-border'] }} tickLine={false} />
              <YAxis tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
              <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
              <Area type="monotone" dataKey="value" stroke={t['app-series-1']} fill={t['app-series-1-fill']} strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Supplies delivered vs. planned" eyebrow="% of planned quantity">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={scenario.execCharts.suppliesDeliveredVsPlanned}>
              <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
              <XAxis dataKey="label" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={{ stroke: t['app-border'] }} tickLine={false} />
              <YAxis tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
              <Legend wrapperStyle={{ fontSize: 10.5 }} />
              <Bar dataKey="delivered" name="Delivered" fill={t['app-series-1']} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="planned" name="Planned" fill={t['app-chart-ref']} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      <Panel title="Agency workload" eyebrow="Share of tasks handled">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={scenario.execCharts.agencyWorkload} layout="vertical" margin={{ left: 20 }}>
            <CartesianGrid horizontal={false} stroke={t['app-chart-grid']} />
            <XAxis type="number" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="label" tick={{ fill: t['app-text-muted'], fontSize: 10.5, fontWeight: 700 }} axisLine={false} tickLine={false} width={90} />
            <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
            <Bar dataKey="value" fill={t['app-series-1']} radius={[0, 4, 4, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </Panel>
    </>
  );
}
