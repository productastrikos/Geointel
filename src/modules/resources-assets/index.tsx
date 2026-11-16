import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { CircleMarker, Polyline, Tooltip } from 'react-leaflet';
import { Package, ArrowRight, Check, X as XIcon, Boxes, Truck, Car, Pill, UtensilsCrossed, Home, Wrench, AlertCircle, BedDouble, Fuel, ShowerHead } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel, StatusChip, ProgressBar, Kv, EmptyState } from '../../components/ui/Primitives';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { Modal } from '../../components/ui/Modal';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { MapPanel, LegendRow } from '../../components/map/MapPanel';
import { useScenario, useModuleKpis } from '../../api/queries';
import { useCreateAssetRequest, useAssetRequests, useDecideAssetRequest, useHumanitarianNeeds } from './queries';
import { HumanitarianNeedsPanel } from '../../components/resources/HumanitarianNeedsPanel';
import { useStore } from '../../store/uiStore';
import { useMapTokens } from '../../components/map/useMapTokens';
import { useCan } from '../../auth/authStore';
import { getMapRegion } from '../../lib/mapRegions';
import { useLivePositions } from '../../hooks/useLiveUpdates';
import { useAnimatedPosition } from '../../hooks/useAnimatedPosition';
import type { Asset, LatLng } from '@shared';

/**
 * One asset's own marker — colour and position both read straight off the SAME `Asset` record the
 * table renders (never a second, independently-drifting copy): colour always matches `a.status`
 * exactly, and position is the asset's live mission position (`a.moverId` → the matching entry in
 * `useLivePositions`) while truly out on a tracked mission, falling back to its base `pos` otherwise.
 * So a moving/deployed asset is never drawn — or listed — as Available.
 */
function AssetMarker({ asset, livePos, color, onClick }: { asset: Asset; livePos?: LatLng; color: string; onClick: () => void }) {
  const pos = useAnimatedPosition(livePos ?? asset.pos, 900);
  return (
    <CircleMarker center={pos as any} radius={6} pathOptions={{ color, fillColor: color, fillOpacity: 0.9, weight: 2 }} eventHandlers={{ click: onClick }}>
      <Tooltip>{asset.name} — {asset.status}</Tooltip>
    </CircleMarker>
  );
}

const STATUS_TONE: Record<Asset['status'], 'success' | 'info' | 'warning' | 'danger'> = {
  Available: 'success', Deployed: 'info', 'En-route': 'warning', 'Under repair': 'danger',
};
const REQUEST_TONE: Record<string, 'success' | 'warning' | 'danger'> = { Approved: 'success', Pending: 'warning', Rejected: 'danger' };

const KPI_ICON: Record<string, any> = {
  total_available_resources: Boxes, resources_deployed: Truck, operational_vehicles: Car,
  medical_supplies_stock: Pill, food_water_stock: UtensilsCrossed, shelter_capacity_utilization: Home,
  equipment_readiness: Wrench, resource_shortages: AlertCircle,
  hospital_bed_availability: BedDouble, fuel_stock_days: Fuel, relief_camps_wash_compliance: ShowerHead,
};

export default function Resources() {
  const { section = 'assets' } = useParams<{ section: string }>();
  const scenario = useScenario();
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const hazardMode = useStore((s) => s.hazardMode);
  const STATUS_DOT: Record<Asset['status'], string> = {
    Available: mt.success, Deployed: mt.info, 'En-route': mt.warning, 'Under repair': mt.danger,
  };
  const openPreview = useStore((s) => s.openPreview);
  const region = getMapRegion(hazardMode);
  const livePositions = useLivePositions(hazardMode);
  const [requestOpen, setRequestOpen] = useState(false);
  const [need, setNeed] = useState(scenario.assets[0]?.category ?? '');
  const [approvalStage, setApprovalStage] = useState<'idle' | 'submitting' | 'submitted'>('idle');
  const canRequest = useCan('createAssetRequest');
  const canApprove = useCan('approveAssetRequests');
  const createRequest = useCreateAssetRequest();
  const decideRequest = useDecideAssetRequest();
  const { data: requests } = useAssetRequests(hazardMode);
  const { data: moduleKpis } = useModuleKpis(hazardMode, 'resources');
  const { data: humanitarianNeeds } = useHumanitarianNeeds(hazardMode);
  const campNeeds = humanitarianNeeds?.needs.filter((n) => n.locationKind === 'camp') ?? [];
  // Each camp's single worst sector — what the map layer shows (brief: "a map layer showing each
  // camp's biggest gap"), picked by gap-to-requirement ratio so a small-population camp's severe
  // shortfall isn't masked by a larger camp's merely-bigger absolute gap number.
  const campWorstGap = new Map<string, (typeof campNeeds)[number]>();
  for (const n of campNeeds) {
    const ratio = n.requirement > 0 ? n.gap / n.requirement : 0;
    const existing = campWorstGap.get(n.locationId);
    const existingRatio = existing && existing.requirement > 0 ? existing.gap / existing.requirement : -1;
    if (!existing || ratio > existingRatio) campWorstGap.set(n.locationId, n);
  }

  function openAssetPreview(a: Asset) {
    openPreview({
      title: a.name,
      body: (
        <>
          <Kv rows={[
            { k: 'Status', v: <StatusChip tone={STATUS_TONE[a.status]}>{a.status}</StatusChip> },
            { k: 'Category', v: a.category },
            { k: 'Owner agency', v: a.owner },
            { k: 'Custodian', v: a.custodian },
            { k: 'Can be requested by', v: a.requestableBy },
            ...(a.qty ? [{ k: 'Quantity', v: a.qty.toLocaleString('en-IN') }] : []),
          ]} />
        </>
      ),
    });
  }

  const nearestForNeed = scenario.assets.find((a) => a.category === need && a.status === 'Available') ?? scenario.assets.find((a) => a.category === need);

  function confirmRequest() {
    setApprovalStage('submitting');
    createRequest.mutate(
      { scenarioHazard: hazardMode, category: need },
      { onSuccess: () => setApprovalStage('submitted'), onError: () => setApprovalStage('idle') },
    );
  }

  const pendingRequests = (requests ?? []).filter((r) => r.status === 'Pending');

  return (
    <div className="page">
      <PageHeader
        title="Resources & Asset Management"
        subtitle="What you are looking at: every boat, vehicle, team and stock item available for this response, and what still needs to be met"
        actions={(
          <>
            <SourcePopover sourceNames={['India Disaster Resource Network (IDRN)', 'State Health Department']} label="Resources & Assets" />
            {section === 'assets' && canRequest && (
              <button className="app-primary-btn btn-md" onClick={() => { setApprovalStage('idle'); setRequestOpen(true); }} type="button">Request / allocate</button>
            )}
          </>
        )}
      />

      <AttentionBanner module="resources" />
      <AdvisoryStrip pageId="resources" module="resources" />

      {section === 'assets' && <KpiRow kpis={moduleKpis ?? []} icons={KPI_ICON} defaultIcon={Boxes} />}

      {section === 'stock-shortages' && (
      <Panel title="Stock levels">
        <div className="grid-2">
          {scenario.stock.map((s) => (
            <div key={s.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                <strong>{s.name}</strong>
                <span style={{ color: 'var(--app-text-faint)' }}>{s.pct}% · {s.hoursLeft}h left at current rate</span>
              </div>
              <ProgressBar pct={s.pct} tone={s.tone} />
              {s.tone === 'danger' && <div style={{ fontSize: 10.5, color: 'var(--app-danger)', marginTop: 4 }}>Shortage warning — resupply this item first.</div>}
            </div>
          ))}
        </div>
      </Panel>
      )}

      {section === 'assets' && (canApprove ? requests : pendingRequests) && (canApprove ? requests!.length > 0 : pendingRequests.length > 0) && (
        <Panel title={canApprove ? 'Asset requests' : 'Your requests'} eyebrow={canApprove ? 'Approve or reject pending requests' : 'Status of resources you have requested'}>
          <div className="table-wrap">
            <table className="app-table compact">
              <thead><tr><th>Category</th><th>Suggested asset</th><th>Requested by</th><th>Status</th>{canApprove && <th>Actions</th>}</tr></thead>
              <tbody>
                {(canApprove ? requests! : pendingRequests).map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 700 }}>{r.category}</td>
                    <td>{r.asset?.name ?? '—'}</td>
                    <td>{r.requestedBy}</td>
                    <td><StatusChip tone={REQUEST_TONE[r.status] ?? 'warning'}>{r.status}</StatusChip></td>
                    {canApprove && (
                      <td>
                        {r.status === 'Pending' ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button className="app-control-btn btn-sm" type="button" disabled={decideRequest.isPending}
                              onClick={() => decideRequest.mutate({ requestId: r.id, decision: 'Approved', hazard: hazardMode })}>
                              <Check size={12} /> Approve
                            </button>
                            <button className="app-control-btn btn-sm" type="button" disabled={decideRequest.isPending}
                              onClick={() => decideRequest.mutate({ requestId: r.id, decision: 'Rejected', hazard: hazardMode })}>
                              <XIcon size={12} /> Reject
                            </button>
                          </div>
                        ) : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {section === 'assets' && (
      <div className="map-grid">
        <Panel flush title="Asset locations" eyebrow="Marker colour always matches the table's Status column — a dot glides along its real route only while truly deployed on a tracked mission">
          <MapPanel
            center={scenario.center}
            zoom={scenario.zoom}
            bounds={region.bounds}
            minZoom={region.minZoom}
            fitTargets={scenario.assets.map((a) => a.pos)}
            height={640}
            titleText="Asset locations"
            legend={
              <>
                <LegendRow color={mt.success} label="Available" />
                <LegendRow color={mt.info} label="Deployed" />
                <LegendRow color={mt.warning} label="En-route" />
                <LegendRow color={mt.danger} label="Under repair" />
                <LegendRow color={mt.info} label="Resupply convoy → destination" shape="dashed" />
              </>
            }
          >
            {scenario.assets.map((a) => (
              <AssetMarker
                key={a.id} asset={a} livePos={a.moverId ? livePositions[a.moverId] : undefined}
                color={STATUS_DOT[a.status]} onClick={() => openAssetPreview(a)}
              />
            ))}
            {[...campWorstGap.values()].filter((n) => n.pos).map((n) => (
              <CircleMarker
                key={`camp-gap-${n.locationId}`} center={n.pos as any} radius={10}
                pathOptions={{
                  color: n.status === 'sufficient' ? mt.success : n.status === 'marginal' ? mt.warning : mt.danger,
                  fillColor: n.status === 'sufficient' ? mt.success : n.status === 'marginal' ? mt.warning : mt.danger,
                  fillOpacity: 0.35, weight: 2,
                }}
              >
                <Tooltip>
                  <strong>{n.locationName}</strong> — biggest gap: {n.sector.replace(/_/g, ' ')} ({n.status}, -{n.gap.toLocaleString('en-IN')} {n.unit})
                </Tooltip>
              </CircleMarker>
            ))}
            {/* Phase 4 item 3: lines from a real in-flight convoy's current position to its real
               destination settlement — current position rather than a stored origin coordinate
               (this data model doesn't keep one), so the line also shows live delivery progress. */}
            {scenario.convoys.filter((c) => !c.delivered).map((c) => {
              const dest = scenario.settlements.find((s) => s.name === c.destination);
              if (!dest) return null;
              return (
                <Polyline
                  key={`convoy-line-${c.id}`}
                  positions={[c.pos as any, dest.pos as any]}
                  pathOptions={{ color: mt.info, weight: 2, opacity: 0.6, dashArray: '4 5' }}
                />
              );
            })}
          </MapPanel>
        </Panel>

        <Panel
          flush title="All assets"
          actions={<span style={{ fontSize: 11, color: 'var(--app-text-faint)' }} title="Every tracked asset of any category — boats, helicopters and vehicles plus engineering, medical and specialist equipment. The Situational Awareness Rescue Assets Ready tile counts only boats/helicopters/vehicles, a subset of this total.">{scenario.assets.length} items</span>}
        >
          {scenario.assets.length === 0 ? (
            <EmptyState title="No assets in this scenario" />
          ) : (
            <div className="table-wrap tall">
              <table className="app-table compact">
                <thead><tr><th>Asset</th><th>Status</th><th className="numeric">Qty</th></tr></thead>
                <tbody>
                  {scenario.assets.map((a) => (
                    <tr key={a.id} className="is-clickable" onClick={() => openAssetPreview(a)}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{a.name}</div>
                        <div style={{ fontSize: 10, color: 'var(--app-text-faint)' }}>{a.category}</div>
                      </td>
                      <td><StatusChip tone={STATUS_TONE[a.status]}>{a.status}</StatusChip></td>
                      <td className="numeric">{a.qty?.toLocaleString('en-IN') ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
      )}

      {section === 'stock-shortages' && (
      <Panel title="Operational insights" eyebrow="Resource shortages — sortable, searchable, with map drill-down">
        <OperationalInsightsTable hazard={hazardMode} kind="resource_shortage" title="Resource Shortages" />
      </Panel>
      )}

      {section === 'humanitarian-needs' && humanitarianNeeds && (
        <HumanitarianNeedsPanel needs={humanitarianNeeds.needs} assumptions={humanitarianNeeds.assumptions} />
      )}

      {section === 'assets' && requestOpen && (
        <Modal
          title="Request / allocate a resource"
          onClose={() => setRequestOpen(false)}
          footer={
            approvalStage === 'idle' ? (
              <>
                <button className="app-control-btn btn-md" onClick={() => setRequestOpen(false)} type="button">Cancel</button>
                <button className="app-primary-btn btn-md" onClick={confirmRequest} type="button">Confirm request <ArrowRight size={13} /></button>
              </>
            ) : (
              <button className="app-primary-btn btn-md" onClick={() => setRequestOpen(false)} type="button">Done</button>
            )
          }
        >
          {approvalStage === 'idle' && (
            <>
              <label className="app-field" style={{ marginBottom: 14 }}>
                <span className="app-label">What is needed?</span>
                <select className="app-select" value={need} onChange={(e) => setNeed(e.target.value)}>
                  {[...new Set(scenario.assets.map((a) => a.category))].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              {nearestForNeed && (
                <Kv rows={[
                  { k: 'Nearest suitable asset', v: nearestForNeed.name },
                  { k: 'Current status', v: <StatusChip tone={STATUS_TONE[nearestForNeed.status]}>{nearestForNeed.status}</StatusChip> },
                  { k: 'Custodian', v: nearestForNeed.custodian },
                  { k: 'Owner agency', v: nearestForNeed.owner },
                ]} />
              )}
            </>
          )}
          {approvalStage === 'submitting' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="app-spinner" /> Submitting request…</div>
          )}
          {approvalStage === 'submitted' && (
            <div className="callout callout-success" style={{ marginBottom: 0 }}>
              <div className="callout-icon"><Package size={16} /></div>
              <div>
                <div className="callout-title">Request submitted</div>
                <div className="callout-body">{need} has been requested and is pending approval from a Commander or Admin. You can track its status above once approved.</div>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
