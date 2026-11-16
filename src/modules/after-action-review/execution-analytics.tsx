import { useMemo, useState } from 'react';
import {
  BarChart, Bar, Cell, LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, ReferenceLine,
} from 'recharts';
import { ListChecks, CheckCircle2, Timer, LifeBuoy, HeartHandshake, Gauge, AlertOctagon, Wrench, ClipboardList, CheckCheck, GraduationCap, ShieldCheck } from 'lucide-react';
import { Panel } from '../../components/ui/Primitives';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { useScenario, useModuleKpis, useAfterActionReplay } from '../../api/queries';
import { useStore } from '../../store/uiStore';
import { useTokens } from '../../lib/tokens';
import { fmtSimTime } from '../../lib/format';

const EVENT_LABEL: Record<string, string> = {
  'hazard.onset': 'Hazard onset', main_shock: 'Main shock', warning: 'Early warning issued',
  'village.evacuated': 'Village evacuated', landfall: 'Landfall', roads_blocked: 'Roads blocked',
  'rescue.first': 'First rescue', 'team.rescue': 'Team rescue', relief: 'Relief phase begins',
  restoration: 'Restoration begins', breach: 'River breach', inundation: 'Inundation',
  aftershock: 'Aftershock', camps: 'Relief camps operational', 'advisory.applied': 'Advisory applied',
  'request.approved': 'Asset request approved', 'task.completed': 'Task completed',
};

// Fix Round F item 2: operational planning reference lines, not engine-derived figures — labelled as
// targets in their captions so they never read as a measured value.
const RESPONSE_TARGET_HOURS = 4;
const RESPONSE_CRITICAL_HOURS = 6;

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
                  <div className="tl-meta">{fmtSimTime(e.at)}</div>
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
              <YAxis tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} label={{ value: 'hours', angle: -90, position: 'insideLeft', fill: t['app-text-faint'], fontSize: 9.5 }} />
              <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
              <ReferenceLine y={RESPONSE_TARGET_HOURS} stroke={t['app-chart-ref']} strokeDasharray="4 3" label={{ value: `Target ${RESPONSE_TARGET_HOURS}h`, position: 'right', fill: t['app-text-faint'], fontSize: 9.5 }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {scenario.execCharts.responseTimeByDistrict.map((d, i) => (
                  <Cell key={i} fill={d.value > RESPONSE_CRITICAL_HOURS ? t['app-danger'] : d.value > RESPONSE_TARGET_HOURS ? t['app-warning'] : t['app-series-1']} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="kpi-note" style={{ marginTop: 6 }}>What this shows: average time from request to arrival, by district. Grey dashed line = {RESPONSE_TARGET_HOURS}h planning target; bars over target turn amber, over {RESPONSE_CRITICAL_HOURS}h turn red.</p>
        </Panel>

        <Panel title="Rescues per hour" eyebrow="Field extractions">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={scenario.execCharts.rescuesPerHour}>
              <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
              <XAxis dataKey="label" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={{ stroke: t['app-border'] }} tickLine={false} />
              <YAxis tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} label={{ value: 'people/hr', angle: -90, position: 'insideLeft', fill: t['app-text-faint'], fontSize: 9.5 }} />
              <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
              <Line type="monotone" dataKey="value" name="Rescues" stroke={t['app-teal']} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
          <p className="kpi-note" style={{ marginTop: 6 }}>What this shows: field rescues completed per hour, teal line (secondary data) — no status judgement, just pace over time.</p>
        </Panel>

        <Panel title="Evacuation progress" eyebrow="Cumulative % of at-risk population">
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={scenario.execCharts.evacuationProgress}>
              <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
              <XAxis dataKey="label" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={{ stroke: t['app-border'] }} tickLine={false} />
              <YAxis tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} domain={[0, 100]} />
              <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
              <ReferenceLine y={100} stroke={t['app-chart-ref']} strokeDasharray="4 3" label={{ value: 'Target 100%', position: 'right', fill: t['app-text-faint'], fontSize: 9.5 }} />
              <Area type="monotone" dataKey="value" name="Evacuated" stroke={t['app-series-1']} fill={t['app-series-1-fill']} strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
          <p className="kpi-note" style={{ marginTop: 6 }}>What this shows: cumulative share of the at-risk population evacuated, steel blue (primary data). Grey dashed line = full evacuation.</p>
        </Panel>

        <Panel title="Supplies delivered vs. planned" eyebrow="% of planned quantity">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={scenario.execCharts.suppliesDeliveredVsPlanned}>
              <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
              <XAxis dataKey="label" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={{ stroke: t['app-border'] }} tickLine={false} />
              <YAxis tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} label={{ value: '% of planned', angle: -90, position: 'insideLeft', fill: t['app-text-faint'], fontSize: 9.5 }} />
              <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
              <Legend wrapperStyle={{ fontSize: 10.5 }} />
              <Bar dataKey="delivered" name="Delivered" fill={t['app-series-1']} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="planned" name="Planned" fill={t['app-chart-ref']} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          <p className="kpi-note" style={{ marginTop: 6 }}>What this shows: delivered quantity (steel blue) against the planned quantity (slate grey, baseline).</p>
        </Panel>
      </div>

      <Panel title="Agency workload" eyebrow="Open inter-agency requests still assigned to each agency">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={scenario.execCharts.agencyWorkload} layout="vertical" margin={{ left: 20 }}>
            <CartesianGrid horizontal={false} stroke={t['app-chart-grid']} />
            <XAxis type="number" tick={{ fill: t['app-text-faint'], fontSize: 10 }} axisLine={false} tickLine={false} label={{ value: 'open requests', position: 'insideBottom', offset: -2, fill: t['app-text-faint'], fontSize: 9.5 }} />
            <YAxis type="category" dataKey="label" tick={{ fill: t['app-text-muted'], fontSize: 10.5, fontWeight: 700 }} axisLine={false} tickLine={false} width={90} />
            <Tooltip contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} />
            <Bar dataKey="value" name="Open requests" fill={t['app-series-1']} radius={[0, 4, 4, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
        <p className="kpi-note" style={{ marginTop: 6 }}>What this shows: live count of still-open inter-agency requests per responsible agency, right now — not a static figure.</p>
      </Panel>
    </>
  );
}
