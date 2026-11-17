import { useState } from 'react';
import { InterAgencyPanel } from '../../components/operations/InterAgencyPanel';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { Check, Boxes, ListChecks, CheckCircle2, Gauge, Truck, Clock3, Route as RouteIcon, Ban, Stethoscope, HeartHandshake, MapPinOff, PlaneTakeoff, Home, Zap, Handshake, MessageSquare, Construction } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel, ProgressBar, StatusChip, EmptyState } from '../../components/ui/Primitives';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { useScenario, useModuleKpis } from '../../api/queries';
import { partitionKpis } from '../../lib/kpiTiers';
import { useBuildPlan, type PlanSuggestion } from './queries';
import { useStore } from '../../store/uiStore';
import { useNavigate } from 'react-router-dom';
import { Map } from 'lucide-react';
import { useCan } from '../../auth/authStore';
import { fmtSimTime } from '../../lib/format';

const KPI_ICON: Record<string, any> = {
  relief_missions: ListChecks, missions_completed: CheckCircle2, relief_distribution_rate: Gauge,
  pending_deliveries: Truck, delivery_success_rate: CheckCircle2, average_delivery_time: Clock3,
  accessible_routes: RouteIcon, blocked_routes: Ban, medical_assistance_delivered: Stethoscope,
  unmet_relief_requirements: HeartHandshake,
  villages_cut_off: MapPinOff, helicopter_sorties_vs_plan: PlaneTakeoff, villages_reached_with_relief: Home,
  lifelines_restored: Zap, interagency_requests_fulfilled: Handshake, average_acknowledgement_time: MessageSquare,
  average_blockage_clearance_time: Construction,
};

export default function Operations() {
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const pushToast = useStore((s) => s.pushToast);
  const navigate = useNavigate();
  const [need, setNeed] = useState('Boats');
  const [plan, setPlan] = useState<PlanSuggestion | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [showClosed, setShowClosed] = useState(false);

  const canPlan = useCan('buildPlan');
  const buildPlan = useBuildPlan();
  const { data: moduleKpis } = useModuleKpis(hazardMode, 'operations');

  const { headline: headlineKpis, operational: operationalKpis } = partitionKpis(moduleKpis ?? [], 999);
  const worstDistrict = [...scenario.districts].sort((a, b) => (b.severity === 'critical' ? 1 : 0) - (a.severity === 'critical' ? 1 : 0))[0];
  const targetPos = worstDistrict?.center ?? scenario.center;

  function proposePlan() {
    buildPlan.mutate(
      { scenarioHazard: hazardMode, need, targetLat: targetPos[0], targetLng: targetPos[1] },
      {
        onSuccess: (data) => { setPlan(data); setAccepted(false); },
        onError: (err) => pushToast({ tone: 'warning', title: 'No match found', body: err instanceof Error ? err.message : 'Try a different need.' }),
      },
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Operations & Logistics"
        subtitle="Requests, approvals, convoy tracking and inter-agency coordination for this response"
        actions={(
          <>
            <button type="button" className="app-control-btn btn-sm" onClick={() => navigate('/situational-awareness?preset=routes-convoys')} style={{ display:'inline-flex', alignItems:'center', gap:4 }}><Map size={12} /> View on map</button>
            <SourcePopover sourceNames={['India Disaster Resource Network (IDRN)', 'PWD / Border Roads Organisation (BRO)']} label="Operations & Logistics" />
          </>
        )}
      />

      <AttentionBanner module="operations" />
      <AdvisoryStrip pageId="operations" module="operations" />

      {/* Plan builder — compact inline row, before KPIs */}
      {canPlan && (
        <div className="astk-panel" style={{ padding: '10px 14px' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-text-muted)', flexShrink: 0 }}>Plan builder</span>
            <select className="app-select" style={{ flex: '1 1 180px', maxWidth: 220 }} value={need} onChange={(e) => setNeed(e.target.value)}>
              {[...new Set(scenario.assets.map((a) => a.category))].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button className="app-primary-btn btn-sm" onClick={proposePlan} disabled={buildPlan.isPending} type="button">
              {buildPlan.isPending ? <span className="app-spinner" /> : 'Propose plan'}
            </button>
            {plan && (
              <>
                <span style={{ fontSize: 12, color: 'var(--app-text)' }}><strong>{plan.assetName}</strong></span>
                <span style={{ fontSize: 11, color: 'var(--app-text-muted)' }}>{plan.distanceKm} km · ~{plan.etaHours}h ETA</span>
                {!accepted ? (
                  <>
                    <button className="app-primary-btn btn-sm" onClick={() => { setAccepted(true); pushToast({ tone: 'success', title: 'Plan accepted', body: `${plan.assetName} tasked toward ${worstDistrict?.name ?? 'the affected area'}.` }); }} type="button"><Check size={11} /> Accept</button>
                    <button className="app-control-btn btn-sm" onClick={() => navigate('/situational-awareness?preset=routes-convoys')} type="button"><Map size={11} /> Show on map</button>
                  </>
                ) : (
                  <>
                    <span className="status-chip status-chip-success"><Check size={10} /> Accepted</span>
                    <button className="app-control-btn btn-sm" onClick={() => navigate('/situational-awareness?preset=routes-convoys')} type="button"><Map size={11} /> Show on map</button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <div className="page-ops-wrap">
        {operationalKpis.length > 0 && (
          <div className="ops-counts-col">
            <div className="astk-panel">
              {operationalKpis.map((k) => (
                <div className="ops-stat-item" key={k.id}>
                  <span className="ops-stat-value astk-numeric">{k.value}</span>
                  <span className="ops-stat-label">{k.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="ops-main-col">
          <KpiRow kpis={headlineKpis} icons={KPI_ICON} defaultIcon={ListChecks} headlineCount={999} />

          {/* Convoy + Relief progress side by side */}
          <div className="split-wide">
            <Panel title="Convoy & sortie tracking" eyebrow={`${Math.min(scenario.convoys.length, 5)} of ${scenario.convoys.length} shown`} flush>
              {scenario.convoys.length === 0 ? (
                <EmptyState title="No convoys in progress" />
              ) : (
                <ul className="list-plain">
                  {scenario.convoys.slice(0, 5).map((c) => (
                    <li key={c.id} style={{ padding: '10px 14px' }}>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>{c.origin} → {c.destination}</div>
                      <div style={{ fontSize: 11, color: 'var(--app-text-muted)' }}>{c.load}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--app-text-faint)', marginTop: 2 }}>ETA {fmtSimTime(c.eta)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Families reached vs. identified" eyebrow="By district" flush>
              <div className="stack" style={{ padding: '10px 14px' }}>
                {scenario.reliefProgress.map((r) => (
                  <div key={r.district}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
                      <strong>{r.district}</strong>
                      <span style={{ color: 'var(--app-text-faint)' }}>{r.familiesReached.toLocaleString('en-IN')} / {r.familiesIdentified.toLocaleString('en-IN')}</span>
                    </div>
                    <ProgressBar pct={(r.familiesReached / r.familiesIdentified) * 100} tone={r.gapSeverity === 'critical' ? 'danger' : r.gapSeverity === 'high' ? 'warning' : 'success'} />
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          {/* Approved assistance requests — first 5 active, rest behind toggle */}
          <Panel
            title="Assistance requests"
            eyebrow="Open, approved and fulfilled requests across agencies"
            actions={
              <button type="button" className="app-ghost-btn btn-sm" onClick={() => setShowClosed((v) => !v)}>
                {showClosed ? 'Hide closed' : 'Show closed'}
              </button>
            }
          >
            <OperationalInsightsTable hazard={hazardMode} kind="assistance_request" title="Assistance Requests" compact />
          </Panel>

          {/* Reference & message log — collapsed by default */}
          <details className="collapsible-section">
            <summary className="collapsible-section-head" style={{ display:'flex', alignItems:'center', gap:8, listStyle:'none', cursor:'pointer' }}>
              <span className="collapsible-section-title">Reference &amp; message log</span>
              <span className="collapsible-section-count">Inter-agency</span>
            </summary>
            <div className="collapsible-section-body">
              <InterAgencyPanel />
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
