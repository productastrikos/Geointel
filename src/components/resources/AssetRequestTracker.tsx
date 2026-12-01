import { Check, X as XIcon, Hourglass, Boxes, Truck, CircleCheck, CircleX } from 'lucide-react';
import type { Asset } from '@shared';
import { StatusChip } from '../ui/Primitives';
import type { AssetRequestRow } from '../../modules/resources-assets/useAssetApprovals';

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * Status / tracking of asset requests, shown beside the KPI cards. Each request walks
 * Requested -> Decision -> Asset movement (taken from the live asset status). Approvers get Approve / Reject
 * on pending rows, and the card glows amber while anything is waiting for them.
 */
export function AssetRequestTracker({ requests, assets, canApprove, busy, onDecide }: {
  requests: AssetRequestRow[];
  assets: Asset[];
  canApprove: boolean;
  busy: boolean;
  onDecide: (id: string, decision: 'Approved' | 'Rejected') => void;
}) {
  const pending = requests.filter((r) => r.status === 'Pending').length;
  const shown = [...requests]
    .sort((a, b) => (a.status === 'Pending' ? 0 : 1) - (b.status === 'Pending' ? 0 : 1) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);
  const attention = canApprove && pending > 0;

  return (
    <aside className={`req-track ${attention ? 'is-attn' : ''}`} aria-label="Asset request tracking">
      <div className="req-track-head">
        <Boxes size={14} />
        <strong>{canApprove ? 'Asset requests' : 'Your requests'}</strong>
        {pending > 0 && <span className="req-track-count">{pending} {canApprove ? 'to approve' : 'pending'}</span>}
      </div>
      <div className="req-track-list">
        {shown.map((r) => {
          const live = r.asset ? assets.find((a) => a.id === r.asset!.id) : undefined;
          const decided = r.status !== 'Pending';
          const approved = r.status === 'Approved';
          return (
            <div className={`req-track-item ${r.status === 'Pending' ? 'is-pending' : ''}`} key={r.id}>
              <div className="req-track-row">
                <strong>{r.category}</strong>
                <StatusChip tone={approved ? 'success' : decided ? 'danger' : 'warning'}>{r.status}</StatusChip>
              </div>
              <div className="req-track-sub">
                {r.requestedBy} · {hhmm(r.createdAt)}{r.asset ? ` · ${r.asset.name}` : ' · no available asset'}
              </div>
              <ol className="req-track-steps">
                <li className="is-done"><Check size={11} /> Requested</li>
                <li className={decided ? (approved ? 'is-done' : 'is-bad') : 'is-active'}>
                  {decided ? (approved ? <CircleCheck size={11} /> : <CircleX size={11} />) : <Hourglass size={11} />}
                  {decided ? `${approved ? 'Approved' : 'Rejected'}${r.decidedBy ? ` by ${r.decidedBy}` : ''}` : 'Awaiting approval'}
                </li>
                {approved && (
                  <li className={live?.status === 'Deployed' ? 'is-done' : 'is-active'}>
                    <Truck size={11} /> {live ? live.status : 'Asset assigned'}
                  </li>
                )}
              </ol>
              {canApprove && !decided && (
                <div className="req-track-actions">
                  <button type="button" className="app-primary-btn btn-sm" disabled={busy} onClick={() => onDecide(r.id, 'Approved')}><Check size={12} /> Approve</button>
                  <button type="button" className="app-control-btn btn-sm" disabled={busy} onClick={() => onDecide(r.id, 'Rejected')}><XIcon size={12} /> Reject</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
