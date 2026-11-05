import { useState } from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { Package, ArrowRight, Check, X as XIcon, Boxes, Truck, Car, Pill, UtensilsCrossed, Home, Wrench, AlertCircle, BedDouble, Fuel, ShowerHead } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel, StatusChip, ProgressBar, Kv, EmptyState } from '../../components/ui/Primitives';
import { Modal } from '../../components/ui/Modal';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { MapPanel, LegendRow } from '../../components/map/MapPanel';
import { useScenario, useModuleKpis } from '../../api/queries';
import { useCreateAssetRequest, useAssetRequests, useDecideAssetRequest } from './queries';
import { useStore } from '../../store/uiStore';
import { useMapTokens } from '../../components/map/useMapTokens';
import { useCan } from '../../auth/authStore';
import type { Asset } from '@shared';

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
  const scenario = useScenario();
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const hazardMode = useStore((s) => s.hazardMode);
  const STATUS_DOT: Record<Asset['status'], string> = {
    Available: mt.success, Deployed: mt.info, 'En-route': mt.warning, 'Under repair': mt.danger,
  };
  const openPreview = useStore((s) => s.openPreview);
  const [requestOpen, setRequestOpen] = useState(false);
  const [need, setNeed] = useState(scenario.assets[0]?.category ?? '');
  const [approvalStage, setApprovalStage] = useState<'idle' | 'submitting' | 'submitted'>('idle');
  const canRequest = useCan('createAssetRequest');
  const canApprove = useCan('approveAssetRequests');
  const createRequest = useCreateAssetRequest();
  const decideRequest = useDecideAssetRequest();
  const { data: requests } = useAssetRequests(hazardMode);
  const { data: moduleKpis } = useModuleKpis(hazardMode, 'resources');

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
        subtitle="Boats, pumps, cutters, rescue kits, medical teams, vehicles, stock and supplies"
        actions={canRequest && (
          <button className="app-primary-btn btn-md" onClick={() => { setApprovalStage('idle'); setRequestOpen(true); }} type="button">Request / allocate</button>
        )}
      />

      <AttentionBanner module="resources" />
      <AdvisoryStrip pageId="resources" module="resources" />

      <KpiRow kpis={moduleKpis ?? []} icons={KPI_ICON} defaultIcon={Boxes} />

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

      {(canApprove ? requests : pendingRequests) && (canApprove ? requests!.length > 0 : pendingRequests.length > 0) && (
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

      <div className="map-grid">
        <Panel flush title="Asset locations">
          <MapPanel
            center={scenario.center}
            zoom={scenario.zoom}
            height={640}
            titleText="Asset locations"
            legend={
              <>
                <LegendRow color={mt.success} label="Available" />
                <LegendRow color={mt.info} label="Deployed" />
                <LegendRow color={mt.warning} label="En-route" />
                <LegendRow color={mt.danger} label="Under repair" />
              </>
            }
          >
            {scenario.assets.map((a) => (
              <CircleMarker
                key={a.id}
                center={a.pos as any}
                radius={6}
                pathOptions={{ color: STATUS_DOT[a.status], fillColor: STATUS_DOT[a.status], fillOpacity: 0.9, weight: 2 }}
                eventHandlers={{ click: () => openAssetPreview(a) }}
              >
                <Tooltip>{a.name} — {a.status}</Tooltip>
              </CircleMarker>
            ))}
          </MapPanel>
        </Panel>

        <Panel flush title="All assets" actions={<span style={{ fontSize: 11, color: 'var(--app-text-faint)' }}>{scenario.assets.length} items</span>}>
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

      <Panel title="Operational insights" eyebrow="Resource shortages — sortable, searchable, with map drill-down">
        <OperationalInsightsTable hazard={hazardMode} kind="resource_shortage" title="Resource Shortages" />
      </Panel>

      {requestOpen && (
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
