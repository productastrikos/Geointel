import { Printer } from 'lucide-react';
import { Panel, StatGrid, Timeline } from '../../components/ui/Primitives';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { useScenario, useModuleKpis, useAfterActionReplay } from '../../api/queries';
import { useStore } from '../../store/uiStore';
import { useSimTick } from '../../store/simulationStore';
import { phaseForTick, PHASE_LABEL } from '../../lib/phase';
import { fmtSimTime } from '../../lib/format';
import Drawbacks from './drawbacks-gaps';
import Training from './training-readiness';

const EVENT_LABEL: Record<string, string> = {
  'hazard.onset': 'Hazard onset', main_shock: 'Main shock', warning: 'Early warning issued',
  'village.evacuated': 'Village evacuated', landfall: 'Landfall', roads_blocked: 'Roads blocked',
  'rescue.first': 'First rescue', 'team.rescue': 'Team rescue', relief: 'Relief phase begins',
  restoration: 'Restoration begins', breach: 'River breach', inundation: 'Inundation',
  aftershock: 'Aftershock', camps: 'Relief camps operational', 'advisory.applied': 'Advisory applied',
  'request.approved': 'Asset request approved', 'task.completed': 'Task completed',
};

/**
 * Structured 8-section After-Action Report (brief Phase 7). Every number here is read from data this
 * app already derives elsewhere in this session's work — nothing is written specifically for this
 * screen, so there is nothing new to keep in sync or drift stale:
 * - Summary/headline figures: the same `useModuleKpis` feed the KPI cards read everywhere else.
 * - Timeline: the same real `SimulationEvent` log the Analytics tab's Replay panel scrubs through.
 * - Gaps/Training: this module's own existing screens, embedded rather than duplicated.
 * - "What worked"/"worst gap" lines: computed directly from the same `execCharts`/`stock` arrays the
 *   Analytics tab and Resources module already render, picked out here as the extremes, not a second
 *   copy of the underlying figures.
 */
export default function Report() {
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const tick = useSimTick(hazardMode);
  const { data: moduleKpis } = useModuleKpis(hazardMode, 'after_action');
  const { data: opsKpis } = useModuleKpis(hazardMode, 'operations');
  const { data: replay } = useAfterActionReplay(hazardMode);

  const phase = PHASE_LABEL[phaseForTick(hazardMode, tick)];
  const headline = (moduleKpis ?? []).slice(0, 4);
  const ackTime = (opsKpis ?? []).find((k) => k.id === 'average_acknowledgement_time');

  const respByDistrict = scenario.execCharts.responseTimeByDistrict;
  const worstResponse = respByDistrict.length > 0
    ? respByDistrict.reduce((a, b) => (b.value > a.value ? b : a))
    : null;
  const evacFinal = scenario.execCharts.evacuationProgress.at(-1)?.value;
  const suppliesAvgPct = scenario.execCharts.suppliesDeliveredVsPlanned.length > 0
    ? Math.round(
        scenario.execCharts.suppliesDeliveredVsPlanned.reduce((s, r) => s + (r.planned > 0 ? (100 * r.delivered) / r.planned : 0), 0)
          / scenario.execCharts.suppliesDeliveredVsPlanned.length,
      )
    : null;
  const worstStock = scenario.stock.length > 0
    ? scenario.stock.reduce((a, b) => (b.pct < a.pct ? b : a))
    : null;

  const timelineItems = (replay?.events ?? []).slice(-40).map((e) => ({
    text: EVENT_LABEL[e.kind] ?? e.kind,
    meta: fmtSimTime(e.at),
  }));

  return (
    <div className="aar-report">
      <div className="aar-report-toolbar no-print">
        <button type="button" className="app-ghost-btn btn-sm" onClick={() => window.print()}>
          <Printer size={13} /> Print / Export PDF
        </button>
      </div>

      <Panel title="1. Summary" eyebrow="Current state of the response">
        <p className="kpi-note" style={{ marginBottom: 10 }}>
          {scenario.title} · {scenario.region} · Phase: {phase}
        </p>
        <StatGrid
          items={headline.map((k) => ({ label: k.label, value: `${k.value}${k.unit ? ` ${k.unit}` : ''}`, sub: k.footText }))}
        />
      </Panel>

      <Panel title="2. How the response unfolded" eyebrow="Real recorded events, most recent first" flush>
        {timelineItems.length > 0 ? (
          <div className="panel-pad"><Timeline items={timelineItems} /></div>
        ) : (
          <p className="kpi-note panel-pad">No events recorded yet for this run.</p>
        )}
      </Panel>

      <Panel title="3. Performance analytics" eyebrow="Full charts, drill-downs and the replay scrubber are on the Analytics tab">
        <p className="kpi-note">
          {worstResponse && <>Slowest average response: {worstResponse.label}, {worstResponse.value}h. </>}
          {evacFinal != null && <>Evacuation reached {evacFinal}% of the at-risk population. </>}
          {suppliesAvgPct != null && <>Supplies delivered at {suppliesAvgPct}% of planned, averaged across routes.</>}
        </p>
      </Panel>

      <Panel title="4. What worked" eyebrow="Grounded in the figures above, not a canned summary">
        <ul className="list-plain">
          {evacFinal != null && evacFinal >= 50 && (
            <li className="panel-pad">Evacuation reached more than half the at-risk population ({evacFinal}%) before the response window closed.</li>
          )}
          {suppliesAvgPct != null && suppliesAvgPct >= 70 && (
            <li className="panel-pad">Supply routes delivered close to their planned volumes ({suppliesAvgPct}% on average).</li>
          )}
          {replay?.firstRescueMinutes != null && (
            <li className="panel-pad">First rescue was completed within {replay.firstRescueMinutes} minutes of onset.</li>
          )}
          {evacFinal == null && suppliesAvgPct == null && replay?.firstRescueMinutes == null && (
            <li className="panel-pad">Not enough recorded history yet this run to state what worked with confidence.</li>
          )}
        </ul>
      </Panel>

      <Panel title="5. Gaps and drawbacks" eyebrow="Reference gap analysis below, plus real measured figures here">
        <StatGrid
          items={[
            worstResponse ? { label: 'Longest average wait', value: `${worstResponse.value}h`, sub: worstResponse.label } : null,
            worstStock ? { label: 'Lowest stock cover', value: `${worstStock.hoursLeft}h left`, sub: worstStock.name } : null,
            scenario.cutoffVillages.length > 0 ? { label: 'Villages currently cut off', value: String(scenario.cutoffVillages.length) } : null,
            ackTime ? { label: 'Average inter-agency acknowledgement time', value: `${ackTime.value}${ackTime.unit ? ` ${ackTime.unit}` : ''}` } : null,
          ].filter((x): x is { label: string; value: string; sub?: string } => x != null)}
        />
      </Panel>
      <Drawbacks />

      <Panel title="6–7. Training recommendations and how we can help better" eyebrow="Reference content, tied to the gaps above — see the disclaimer on the Inter-agency matrix for the same convention">
        <p className="kpi-note">Recommendations below are general guidance informed by this run&apos;s own gaps, not a live-derived figure.</p>
      </Panel>
      <Training />

      <Panel title="8. Data sources" eyebrow="What fed this report">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <SourcePopover
            sourceNames={['NDRF', 'District Disaster Management Authority (DDMA)', 'State Emergency Operations Centre (SEOC)']}
            label="After-Action Report"
          />
          <span className="kpi-note">NDRF, DDMA, SEOC — see the Sources page for full provenance and licence terms.</span>
        </div>
      </Panel>
    </div>
  );
}
