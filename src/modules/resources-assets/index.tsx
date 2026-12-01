import { useState } from 'react';
import { Package, ArrowRight, Check, X as XIcon, Boxes, Truck, Car, Pill, UtensilsCrossed, Home, Wrench, AlertCircle, BedDouble, Fuel, ShowerHead } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel, StatusChip, ProgressBar, Kv, EmptyState } from '../../components/ui/Primitives';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { Modal } from '../../components/ui/Modal';
import { KpiRow } from '../../components/kpi/KpiRow';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { useScenario, useModuleKpis } from '../../api/queries';
import { useCreateAssetRequest, useAssetRequests, useDecideAssetRequest, useHumanitarianNeeds } from './queries';
import { HumanitarianNeedsPanel, comingConvoys } from '../../components/resources/HumanitarianNeedsPanel';
import { AssetRequestTracker } from '../../components/resources/AssetRequestTracker';
import { useStore } from '../../store/uiStore';
import { useNavigate } from 'react-router-dom';
import { Map, Calendar, ChevronDown } from 'lucide-react';
import { useCan } from '../../auth/authStore';
import type { Asset } from '@shared';

const ASSET_STATUSES: Asset['status'][] = ['Available', 'Deployed', 'En-route', 'Under repair'];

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

type Convoy = ReturnType<typeof comingConvoys>[number];

/** Header button: the real in-flight convoys (from the live engine) plus requests still waiting for approval. */
function WhatsComingButton({ convoys, pendingCount }: { convoys: Convoy[]; pendingCount: number }) {
  const [open, setOpen] = useState(false);
  const total = convoys.length + (pendingCount > 0 ? 1 : 0);
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="hdr-count-btn hdr-count-info" onClick={() => setOpen((v) => !v)}>
        <Calendar size={13} />
        <span>What&rsquo;s coming</span>
        <span className="hdr-count-badge hdr-badge-info">{total}</span>
      </button>
      {open && (
        <div className="hdr-popover" style={{ position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 2000, minWidth: 340, maxWidth: 440 }}>
          <button type="button" className="hdr-popover-close" onClick={() => setOpen(false)} aria-label="Close">×</button>
          <div style={{ padding: '10px 14px' }}>
            <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>What&rsquo;s coming ({total})</div>
            {total === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--app-text-muted)' }}>No resupply convoys currently in transit.</div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, lineHeight: 1.6 }}>
                {pendingCount > 0 && <li>{pendingCount} pending requisition{pendingCount === 1 ? '' : 's'} awaiting approval</li>}
                {convoys.map((d, i) => (
                  <li key={i}><strong>{d.source}</strong> → {d.destination} · {d.mode}{d.quantity ? ` · ${d.quantity.toLocaleString('en-IN')} units` : ''} · ETA {d.etaHours}h</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Resources() {
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const openPreview = useStore((s) => s.openPreview);
  const navigate = useNavigate();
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

  const pendingRequests = (requests ?? []).filter((r) => r.status === 'Pending');
  const convoys = comingConvoys(humanitarianNeeds?.needs ?? []);
  // Assets are a drill-down: collapsed to a status summary until a status (or "All") is picked.
  const [assetView, setAssetView] = useState<Asset['status'] | 'All' | null>(null);
  const assetsByStatus = (st: Asset['status']) => scenario.assets.filter((a) => a.status === st);
  const visibleAssets = assetView === null ? [] : assetView === 'All' ? scenario.assets : assetsByStatus(assetView);
  const showTracker = (canApprove || canRequest) && (requests?.length ?? 0) > 0;
  const approverAttention = canApprove && pendingRequests.length > 0;
  const decide = (requestId: string, decision: 'Approved' | 'Rejected') => decideRequest.mutate({ requestId, decision, hazard: hazardMode });

  function openAssetPreview(a: Asset) {
    openPreview({
      title: a.name,
      body: (
        <Kv rows={[
          { k: 'Status', v: <StatusChip tone={STATUS_TONE[a.status]}>{a.status}</StatusChip> },
          { k: 'Category', v: a.category },
          { k: 'Owner agency', v: a.owner },
          { k: 'Custodian', v: a.custodian },
          { k: 'Can be requested by', v: a.requestableBy },
          ...(a.qty ? [{ k: 'Quantity', v: a.qty.toLocaleString('en-IN') }] : []),
        ]} />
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

  return (
    <div className="page">
      <PageHeader
        title="Resources & Assets"
        subtitle="Stock levels, humanitarian needs, available assets and pending requests for this response"
        actions={(
          <>
            <WhatsComingButton convoys={convoys} pendingCount={pendingRequests.length} />
            <button type="button" className="app-control-btn btn-sm" onClick={() => navigate('/situational-awareness?preset=logistics')} style={{ display:'inline-flex', alignItems:'center', gap:4 }}><Map size={12} /> View on map</button>
            <SourcePopover sourceNames={['India Disaster Resource Network (IDRN)', 'State Health Department']} label="Resources & Assets" />
            {canRequest && (
              <button className="app-primary-btn btn-md" onClick={() => { setApprovalStage('idle'); setRequestOpen(true); }} type="button">Request / allocate</button>
            )}
          </>
        )}
      />

      <AttentionBanner module="resources" />

      {/* KPI cards, with the request status / tracking card in the space beside them */}
      <div className={showTracker ? 'res-kpi-split has-side' : 'res-kpi-split'}>
        <div className="res-kpi-main">
          <KpiRow kpis={moduleKpis ?? []} icons={KPI_ICON} defaultIcon={Boxes} headlineCount={999} />
        </div>
        {showTracker && (
          <AssetRequestTracker requests={requests ?? []} assets={scenario.assets} canApprove={canApprove} busy={decideRequest.isPending} onDecide={decide} />
        )}
      </div>

      {/* Stock levels — compact */}
      <Panel title="Stock levels" eyebrow="Current cover at current consumption rate">
        <div className="grid-2">
          {scenario.stock.map((s) => (
            <div key={s.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                <strong>{s.name}</strong>
                <span style={{ color: 'var(--app-text-faint)' }}>{Math.round(s.pct)}% · {Number(s.hoursLeft).toFixed(1)}h left</span>
              </div>
              <ProgressBar pct={s.pct} tone={s.tone} />
              {s.tone === 'danger' && <div style={{ fontSize: 10.5, color: 'var(--app-danger)', marginTop: 4 }}>Shortage — resupply this item first.</div>}
            </div>
          ))}
        </div>
      </Panel>

      {/* Asset requests */}
      {(canApprove ? requests : pendingRequests) && (canApprove ? (requests?.length ?? 0) > 0 : pendingRequests.length > 0) && (
        <Panel
          className={approverAttention ? 'is-attn' : ''}
          title={canApprove ? 'Asset requests' : 'Your requests'}
          eyebrow={canApprove ? (approverAttention ? `${pendingRequests.length} waiting for your approval` : 'Approve or reject pending requests') : 'Status of resources you requested'}
        >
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

      {/* Assets — drill-down: status summary first, the list only for the status you open */}
      <Panel
        title="Assets"
        eyebrow={`${scenario.assets.length} tracked items`}
        actions={assetView !== null ? (
          <button type="button" className="app-ghost-btn btn-sm" onClick={() => setAssetView(null)}>Hide list</button>
        ) : undefined}
      >
        {scenario.assets.length === 0 ? (
          <EmptyState title="No assets in this scenario" />
        ) : (
          <>
            <div className="asset-drill-chips" role="tablist" aria-label="Drill into assets by status">
              {ASSET_STATUSES.map((st) => {
                const n = assetsByStatus(st).length;
                return (
                  <button
                    key={st} type="button" role="tab" aria-selected={assetView === st} disabled={n === 0}
                    className={`asset-drill-chip tone-${STATUS_TONE[st]} ${assetView === st ? 'is-on' : ''}`}
                    onClick={() => setAssetView((v) => (v === st ? null : st))}
                  >
                    <span className="asset-drill-n">{n}</span> {st} <ChevronDown size={12} className={assetView === st ? 'is-open' : ''} />
                  </button>
                );
              })}
              <button
                type="button" role="tab" aria-selected={assetView === 'All'}
                className={`asset-drill-chip ${assetView === 'All' ? 'is-on' : ''}`}
                onClick={() => setAssetView((v) => (v === 'All' ? null : 'All'))}
              >
                All {scenario.assets.length} <ChevronDown size={12} className={assetView === 'All' ? 'is-open' : ''} />
              </button>
            </div>
            {assetView === null && <div className="asset-drill-hint">Pick a status to see the individual assets.</div>}
          </>
        )}
        {scenario.assets.length > 0 && assetView !== null && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="app-table compact">
              <thead><tr><th>Asset</th><th>Status</th><th className="numeric">Qty</th></tr></thead>
              <tbody>
                {visibleAssets.map((a) => (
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

      {/* Humanitarian needs */}
      {humanitarianNeeds && (
        <HumanitarianNeedsPanel needs={humanitarianNeeds.needs} assumptions={humanitarianNeeds.assumptions} />
      )}

      {/* Request modal */}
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
                <div className="callout-body">{need} has been requested and is pending approval from a Commander or Admin.</div>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
