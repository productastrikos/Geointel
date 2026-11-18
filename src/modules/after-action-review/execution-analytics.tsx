import { useMemo, useState } from 'react';
import { ListChecks, CheckCircle2, LifeBuoy, HeartHandshake, Gauge } from 'lucide-react';
import { Panel } from '../../components/ui/Primitives';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { useScenario, useModuleKpis, useAfterActionReplay } from '../../api/queries';
import { useStore } from '../../store/uiStore';
import { useSimAssistanceRequests } from '../../store/simulationStore';
import { fmtSimTime } from '../../lib/format';
import {
  ResponseTimeChart, RescueRateChart, EvacuationChart, SuppliesChart, RequestStatusChart, AgencyWorkloadChart,
} from './analytics-charts';

const EVENT_LABEL: Record<string, string> = {
  'hazard.onset': 'Hazard onset', main_shock: 'Main shock', warning: 'Early warning issued',
  'village.evacuated': 'Village evacuated', landfall: 'Landfall', roads_blocked: 'Roads blocked',
  'rescue.first': 'First rescue', 'team.rescue': 'Team rescue', relief: 'Relief phase begins',
  restoration: 'Restoration begins', breach: 'River breach', inundation: 'Inundation',
  aftershock: 'Aftershock', camps: 'Relief camps operational', 'advisory.applied': 'Advisory applied',
  'request.approved': 'Asset request approved', 'task.completed': 'Task completed',
};

const KPI_ICON: Record<string, any> = {
  total_missions_conducted: ListChecks, mission_success_rate: CheckCircle2,
  rescue_success_rate: LifeBuoy, relief_coverage: HeartHandshake,
};

export default function Execution() {
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const requests = useSimAssistanceRequests(hazardMode);
  const charts = scenario.execCharts;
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

      <div className="grid-2">
        <Panel title="Response time by district" eyebrow="Average request-to-arrival time">
          <ResponseTimeChart data={charts.responseTimeByDistrict} />
          <p className="kpi-note">Bars are coloured by how each district compares with the 4 h planning target; the dashed line marks the target.</p>
        </Panel>

        <Panel title="Rescues per hour" eyebrow="Field extractions over time">
          <RescueRateChart data={charts.rescuesPerHour} />
          <p className="kpi-note">Field rescues completed in each hour since the hazard began, with the busiest hour marked.</p>
        </Panel>

        <Panel title="Evacuation progress" eyebrow="Cumulative share of the at-risk population">
          <EvacuationChart data={charts.evacuationProgress} />
          <p className="kpi-note">How much of the at-risk population has been moved to safety, against full evacuation.</p>
        </Panel>

        <Panel title="Supplies delivered vs. plan" eyebrow="Share of the planned quantity delivered, per item">
          <SuppliesChart data={charts.suppliesDeliveredVsPlanned} />
          <p className="kpi-note">Each bar is the delivered share of that item&rsquo;s plan; the dashed line is the full planned quantity.</p>
        </Panel>

        <Panel title="Assistance request pipeline" eyebrow="Where every request stands right now">
          <RequestStatusChart requests={requests} />
          <p className="kpi-note">Live count of assistance requests at each stage, from awaiting a decision through delivery.</p>
        </Panel>

        <Panel title="Agency workload" eyebrow="Open inter-agency requests per agency">
          <AgencyWorkloadChart data={charts.agencyWorkload} />
          <p className="kpi-note">Live count of still-open inter-agency requests assigned to each agency.</p>
        </Panel>
      </div>

      <details className="collapsible-section">
        <summary className="collapsible-section-head" style={{ display: 'flex', alignItems: 'center', gap: 8, listStyle: 'none', cursor: 'pointer' }}>
          <span className="collapsible-section-title">Mission outcome log</span>
          <span className="collapsible-section-count">completed and failed missions, planned vs. actual</span>
        </summary>
        <div className="collapsible-section-body">
          <OperationalInsightsTable hazard={hazardMode} kind="mission_outcome" title="Mission Outcomes" compact />
        </div>
      </details>
    </>
  );
}
