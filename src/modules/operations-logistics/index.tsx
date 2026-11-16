import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Polyline, CircleMarker, Tooltip } from 'react-leaflet';
import { InterAgencyPanel } from '../../components/operations/InterAgencyPanel';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { Send, Check, Radio, Plane, Boxes, CheckCheck, ListChecks, CheckCircle2, Gauge, Truck, Clock3, Route as RouteIcon, Ban, Stethoscope, HeartHandshake, MapPinOff, PlaneTakeoff, Home, Zap, Handshake, MessageSquare, Construction } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel, ProgressBar, StatusChip, EmptyState } from '../../components/ui/Primitives';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { MapPanel, LegendRow } from '../../components/map/MapPanel';
import { HeatLayer } from '../../components/map/HeatLayer';
import { useScenario, useModuleKpis } from '../../api/queries';
import { useSendMessage, useAckMessage, useBuildPlan, useReliefGaps, type PlanSuggestion } from './queries';
import { useStore } from '../../store/uiStore';
import { useMapTokens } from '../../components/map/useMapTokens';
import { useCan } from '../../auth/authStore';
import { getMapRegion } from '../../lib/mapRegions';

const FALLBACK_ICON: Record<string, any> = { VHF: Radio, Satellite: Plane, HAM: Radio, Mobile: Radio };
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
  const { section } = useParams<{ section: string }>();
  const scenario = useScenario();
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const hazardMode = useStore((s) => s.hazardMode);
  const region = getMapRegion(hazardMode);
  const pushToast = useStore((s) => s.pushToast);
  const [channel, setChannel] = useState(scenario.commsChannels[0]?.id ?? '');
  const [draft, setDraft] = useState('');
  const [selectedConvoy, setSelectedConvoy] = useState<string | null>(null);
  const [need, setNeed] = useState('Boats');
  const [plan, setPlan] = useState<PlanSuggestion | null>(null);
  const [accepted, setAccepted] = useState(false);

  const canSend = useCan('sendMessage');
  const canAck = useCan('updateTeamTask'); // commander/admin/agency officer — same operational tier
  const canPlan = useCan('buildPlan');
  const sendMessage = useSendMessage();
  const ackMessage = useAckMessage();
  const buildPlan = useBuildPlan();
  const { data: reliefGaps } = useReliefGaps(hazardMode);
  const { data: moduleKpis } = useModuleKpis(hazardMode, 'operations');

  function sendReport() {
    if (!draft.trim() || !channel) return;
    sendMessage.mutate({ channelId: channel, text: draft, hazard: hazardMode }, {
      onSuccess: () => pushToast({ tone: 'info', title: 'Situation report sent', body: 'Visible to the channel immediately.' }),
    });
    setDraft('');
  }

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

  if (section === 'inter-agency') {
    return (
      <div className="page">
        <PageHeader
          title="Inter-agency" subtitle="What you are looking at: who does what across agencies, the real message log between them, and reporting requirements"
          actions={<SourcePopover sourceNames={['NDRF', 'State Emergency Operations Centre (SEOC)']} label="Inter-agency" />}
        />
        <InterAgencyPanel />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Operations & Logistics Planning" subtitle="What you are looking at: supply routes, last-mile relief deliveries, and the overall pace of operations"
        actions={<SourcePopover sourceNames={['India Disaster Resource Network (IDRN)', 'PWD / Border Roads Organisation (BRO)']} label="Operations & Logistics" />}
      />

      <AttentionBanner module="operations" />
      <AdvisoryStrip pageId="operations" module="operations" />

      <KpiRow kpis={moduleKpis ?? []} icons={KPI_ICON} defaultIcon={ListChecks} />

      {section === 'routes-deliveries' && (
      <div className="split-wide">
        <Panel title="Inter-agency communication" flush>
          <div className="panel-pad" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
            {scenario.commsChannels.map((c) => {
              const Icon = FALLBACK_ICON[c.fallback];
              return (
                <button
                  key={c.id}
                  className={`app-control-btn btn-sm ${channel === c.id ? 'active' : ''}`}
                  onClick={() => setChannel(c.id)}
                  type="button"
                  style={channel === c.id ? { borderColor: 'var(--app-accent-border)', background: 'var(--app-accent-bg)', color: 'var(--app-accent)' } : undefined}
                >
                  <Icon size={12} /> {c.name}
                </button>
              );
            })}
          </div>
          <div className="table-wrap tall panel-pad" style={{ paddingTop: 0 }}>
            <ul className="list-plain">
              {scenario.commsMessages.filter((m) => m.channelId === channel).map((m) => (
                <li key={m.id} style={{ padding: '10px 4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                    <strong>{m.from}</strong>
                    <span style={{ color: 'var(--app-text-faint)' }}>{new Date(m.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <div style={{ fontSize: 12, marginTop: 2 }}>{m.text}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
                    <span style={{ fontSize: 10, color: m.ack ? 'var(--app-success)' : 'var(--app-text-faint)' }}>{m.ack ? '✓✓ Acknowledged' : '✓ Sent'}</span>
                    {!m.ack && canAck && (
                      <button className="app-ghost-btn btn-sm" type="button" disabled={ackMessage.isPending}
                        onClick={() => ackMessage.mutate({ messageId: m.id, ack: true, hazard: hazardMode })}>
                        <CheckCheck size={11} /> Ack
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
          {canSend && (
            <div className="panel-pad" style={{ display: 'flex', gap: 8, paddingTop: 0 }}>
              <input className="app-input" placeholder="Send a situation report…" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sendReport()} />
              <button className="app-primary-btn btn-md" onClick={sendReport} disabled={sendMessage.isPending} type="button"><Send size={13} /></button>
            </div>
          )}
        </Panel>

        <Panel title="Fallback comms status" flush>
          <ul className="list-plain">
            {scenario.commsChannels.map((c) => {
              const Icon = FALLBACK_ICON[c.fallback];
              return (
                <li key={c.id} style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Icon size={14} style={{ color: 'var(--app-accent)' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>{c.name}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>Fallback: {c.fallback}</div>
                  </div>
                  <StatusChip tone={c.priority === 'Flash' ? 'danger' : c.priority === 'Priority' ? 'warning' : 'neutral'}>{c.priority}</StatusChip>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
      )}

      {section === 'routes-deliveries' && (
      <div className="map-grid">
        <Panel flush title="Supply routes & staging">
          <MapPanel
            center={scenario.center}
            zoom={scenario.zoom}
            bounds={region.bounds}
            minZoom={region.minZoom}
            fitTargets={[...scenario.stagingAreas.map((s) => s.pos), ...scenario.convoys.map((c) => c.pos)]}
            height={640}
            titleText="Logistics"
            legend={<>
              <LegendRow color={mt.success} label="Route open" />
              <LegendRow color={mt.danger} label="Route blocked" />
              <LegendRow color={mt.warning} label="Alternate route" shape="dashed" />
              <LegendRow color={mt.accent} label="Staging / camp / helipad / jetty" />
            </>}
          >
            {scenario.supplyRoutes.map((r) => (
              <Polyline key={r.id} positions={r.path as any} pathOptions={{ color: r.status === 'open' ? mt.success : mt.danger, weight: 4 }}>
                <Tooltip>{r.name} — {r.status}</Tooltip>
              </Polyline>
            ))}
            {scenario.supplyRoutes.filter((r) => r.alternatePath).map((r) => (
              <Polyline key={r.id + '-alt'} positions={r.alternatePath as any} pathOptions={{ color: mt.warning, weight: 3, dashArray: '6 6' }}>
                <Tooltip>{r.name} — alternate route</Tooltip>
              </Polyline>
            ))}
            {scenario.stagingAreas.map((s) => (
              <CircleMarker key={s.id} center={s.pos as any} radius={6} pathOptions={{ color: mt.accent, fillColor: mt.accent, fillOpacity: 0.9, weight: 2 }}>
                <Tooltip>{s.name} ({s.kind})</Tooltip>
              </CircleMarker>
            ))}
            {scenario.convoys.map((c) => (
              <CircleMarker
                key={c.id}
                center={c.pos as any}
                radius={selectedConvoy === c.id ? 9 : 6}
                pathOptions={{ color: mt.info, fillColor: mt.info, fillOpacity: 0.9, weight: selectedConvoy === c.id ? 3 : 2 }}
                eventHandlers={{ click: () => setSelectedConvoy(c.id) }}
              >
                <Tooltip>{c.origin} → {c.destination}</Tooltip>
              </CircleMarker>
            ))}
          </MapPanel>
        </Panel>

        <div className="stack">
          <Panel title="Convoy & sortie tracking" flush>
            <ul className="list-plain">
              {scenario.convoys.map((c) => (
                <li key={c.id}>
                  <button className={`row-btn ${selectedConvoy === c.id ? 'is-active' : ''}`} onClick={() => setSelectedConvoy(c.id)} type="button">
                    <div className="grow">
                      <div className="t">{c.origin} → {c.destination}</div>
                      <div className="m">{c.load} · ETA {new Date(c.eta).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Last-mile: cut-off villages" flush>
            <ul className="list-plain">
              {scenario.cutoffVillages.map((v) => (
                <li key={v.id} style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>{v.name}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>{v.people.toLocaleString('en-IN')} people</div>
                  </div>
                  <StatusChip tone={v.access === 'air' ? 'accent' : v.access === 'boat' ? 'info' : 'warning'}>By {v.access} · {v.etaHrs}h</StatusChip>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
      )}

      {section === 'plans' && canPlan && (
        <Panel title="Plan builder" eyebrow="Choose a need — the server proposes the nearest available resource by real distance, plus a route and ETA">
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: plan ? 14 : 0 }}>
            <label className="app-field" style={{ flex: '1 1 320px' }}>
              <span className="app-label">Need (asset category)</span>
              <select className="app-select" value={need} onChange={(e) => setNeed(e.target.value)}>
                {[...new Set(scenario.assets.map((a) => a.category))].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <button className="app-primary-btn btn-md" onClick={proposePlan} disabled={buildPlan.isPending} type="button">
              {buildPlan.isPending ? <span className="app-spinner" /> : 'Propose plan'}
            </button>
          </div>
          {plan && (
            <div className="astk-panel tone-warning" style={{ marginBottom: 0 }}>
              <div className="panel-head"><h3 className="panel-title">Proposed plan for: {need}</h3></div>
              <div className="kv" style={{ marginBottom: 12 }}>
                <dt>Resource</dt><dd><Boxes size={12} style={{ marginRight: 4 }} />{plan.assetName}</dd>
                <dt>Distance</dt><dd>{plan.distanceKm} km (real geodesic distance)</dd>
                <dt>Route</dt><dd>{plan.routeName ?? 'No open route on file'}</dd>
                <dt>ETA</dt><dd>~{plan.etaHours} hrs</dd>
              </div>
              {!accepted ? (
                <div className="btn-row">
                  <button className="app-primary-btn btn-sm" onClick={() => { setAccepted(true); pushToast({ tone: 'success', title: 'Plan accepted', body: `${plan.assetName} tasked toward ${worstDistrict?.name ?? 'the affected area'}.` }); }} type="button"><Check size={12} /> Accept</button>
                  <button className="app-ghost-btn btn-sm" onClick={proposePlan} type="button">Try another</button>
                </div>
              ) : (
                <span className="status-chip status-chip-success"><Check size={10} /> Plan accepted</span>
              )}
            </div>
          )}
        </Panel>
      )}

      {section === 'plans' && (
      <Panel title="Daily operational tempo" eyebrow="Search & Rescue → Relief → Restoration → Recovery">
        {scenario.tempo.map((item) => (
          <div className="gantt-row" key={item.phase}>
            <span style={{ fontSize: 11.5, fontWeight: 700 }}>{item.phase}</span>
            <div className="gantt-track">
              <div className="gantt-seg" style={{ left: `${((item.startHr + 24) / 96) * 100}%`, width: `${((item.endHr - item.startHr) / 96) * 100}%`, background: `var(--app-${item.tone})` }} />
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--app-text-faint)', marginTop: 6, paddingLeft: 150 }}>
          <span>T-24h</span><span>T0</span><span>T+24h</span><span>T+48h</span><span>T+72h</span>
        </div>
      </Panel>
      )}

      {section === 'routes-deliveries' && (
      <>
      <Panel title="Relief tracking" eyebrow="Families reached vs. identified">
        <div className="stack">
          {scenario.reliefProgress.map((r) => (
            <div key={r.district}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                <strong>{r.district}</strong>
                <span style={{ color: 'var(--app-text-faint)' }}>{r.familiesReached.toLocaleString('en-IN')} / {r.familiesIdentified.toLocaleString('en-IN')} families</span>
              </div>
              <ProgressBar pct={(r.familiesReached / r.familiesIdentified) * 100} tone={r.gapSeverity === 'critical' ? 'danger' : r.gapSeverity === 'high' ? 'warning' : 'success'} />
            </div>
          ))}
        </div>
        <div className="sub-h">Relief gap heat map</div>
        <Panel flush>
          {!reliefGaps || reliefGaps.points.length === 0 ? (
            <EmptyState title="No relief camp geo-data for this scenario" />
          ) : (
            <MapPanel center={scenario.center} zoom={scenario.zoom} bounds={region.bounds} minZoom={region.minZoom} height={360} titleText="Relief gap intensity by camp">
              <HeatLayer points={reliefGaps.points.map((p) => ({ pos: p.pos, weight: p.weight }))} theme={theme} />
              {reliefGaps.points.map((p) => (
                <CircleMarker key={p.id} center={p.pos as any} radius={3} pathOptions={{ color: '#fff', fillColor: '#fff', fillOpacity: 0.8, weight: 1 }}>
                  <Tooltip>{p.name} — {p.occupancy != null ? `${p.occupancy}% occupied` : 'gap weight ' + p.weight.toFixed(2)}</Tooltip>
                </CircleMarker>
              ))}
            </MapPanel>
          )}
        </Panel>
      </Panel>

      <Panel title="Tri-service / approved assistance requests" eyebrow="Approved requests by agency, with assigned resource and ETA">
        <OperationalInsightsTable hazard={hazardMode} kind="assistance_request" title="Approved Assistance Requests" compact />
      </Panel>

      <Panel title="Operational insights" eyebrow="Pending deliveries, blocked routes and unmet relief requirements">
        <div className="sub-h">Pending deliveries</div>
        <OperationalInsightsTable hazard={hazardMode} kind="pending_delivery" title="Pending Deliveries" compact />
        <div className="sub-h">Blocked routes</div>
        <OperationalInsightsTable hazard={hazardMode} kind="blocked_route" title="Blocked Routes" compact />
        <div className="sub-h">Unmet relief requirements</div>
        <OperationalInsightsTable hazard={hazardMode} kind="unmet_requirement" title="Unmet Relief Requirements" compact />
      </Panel>
      </>
      )}
    </div>
  );
}
