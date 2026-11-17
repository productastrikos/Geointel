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
import { HumanitarianNeedsPanel } from '../../components/resources/HumanitarianNeedsPanel';
import { useStore } from '../../store/uiStore';
import { useNavigate } from 'react-router-dom';
import { Map, Calendar } from 'lucide-react';
import { useCan } from '../../auth/authStore';
import type { Asset, HazardMode } from '@shared';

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

const UPCOMING: Record<HazardMode, { convoy: string; airdrops: string; resupply: string }> = {
  flood: { convoy: 'Relief convoy Itanagar → Pasighat · ETA 4 h', airdrops: '2 IAF Mi-17 sorties to Dibang Valley · next 6 h', resupply: 'IDRN medical resupply · scheduled 18:00' },
  cyclone: { convoy: 'NDRF convoy Rajkot → Dwarka · ETA 3 h', airdrops: '1 IAF C-130 drop to Porbandar · next 8 h', resupply: 'Food & water resupply Jamnagar · scheduled 20:00' },
  landslide: { convoy: 'BRO convoy Bomdila → Dirang · ETA 6 h', airdrops: '3 IAF ALH sorties to Tawang · next 4 h', resupply: 'Fuel resupply Sela Pass depot · scheduled 16:00' },
  seismic: { convoy: 'Medical convoy Guwahati → Itanagar · ETA 5 h', airdrops: '2 IAF Mi-17 sorties to Naharlagun · next 6 h', resupply: 'Shelter kit resupply · scheduled 19:00' },
};

function WhatsComingButton({ hazard, pendingCount }: { hazard: HazardMode; pendingCount: number }) {
  const [open, setOpen] = useState(false);
  const u = UPCOMING[hazard];
  const items = [u.convoy, `${pendingCount} pending requisition${pendingCount === 1 ? '' : 's'} awaiting approval`, u.airdrops, u.resupply];
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="hdr-count-btn hdr-count-info" onClick={() => setOpen((v) => !v)}>
        <Calendar size={13} />
        <span>What&rsquo;s coming</span>
        <span className="hdr-count-badge hdr-badge-info">{items.length}</span>
      </button>
      {open && (
        <div className="hdr-popover" style={{ position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 2000, minWidth: 320 }}>
          <button type="button" className="hdr-popover-close" onClick={() => setOpen(false)} aria-label="Close">×</button>
          <div style={{ padding: '10px 14px' }}>
            <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>What&rsquo;s coming ({items.length})</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, lineHeight: 1.6 }}>
              {items.map((t) => <li key={t}>{t}</li>)}
            </ul>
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
            <WhatsComingButton hazard={hazardMode} pendingCount={pendingRequests.length} />
            <button type="button" className="app-control-btn btn-sm" onClick={() => navigate('/situational-awareness?preset=logistics')} style={{ display:'inline-flex', alignItems:'center', gap:4 }}><Map size={12} /> View on map</button>
            <SourcePopover sourceNames={['India Disaster Resource Network (IDRN)', 'State Health Department']} label="Resources & Assets" />
            {canRequest && (
              <button className="app-primary-btn btn-md" onClick={() => { setApprovalStage('idle'); setRequestOpen(true); }} type="button">Request / allocate</button>
            )}
          </>
        )}
      />

      <AttentionBanner module="resources" />

      <KpiRow kpis={moduleKpis ?? []} icons={KPI_ICON} defaultIcon={Boxes} headlineCount={999} />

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
        <Panel title={canApprove ? 'Asset requests' : 'Your requests'} eyebrow={canApprove ? 'Approve or reject pending requests' : 'Status of resources you requested'}>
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

      {/* Assets list — compact */}
      <Panel
        title="Assets"
        eyebrow={`${scenario.assets.length} tracked items`}
        actions={<span style={{ fontSize: 11, color: 'var(--app-text-faint)' }}>{scenario.assets.length} items</span>}
        flush
      >
        {scenario.assets.length === 0 ? (
          <EmptyState title="No assets in this scenario" />
        ) : (
          <div className="table-wrap">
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
