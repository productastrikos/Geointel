import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Boxes, Check, X as XIcon, ArrowRight } from 'lucide-react';
import { usePendingAssetApprovals } from '../../modules/resources-assets/useAssetApprovals';
import { useDecideAssetRequest } from '../../modules/resources-assets/queries';
import { useStore } from '../../store/uiStore';
import { hazardLabels } from '../../lib/hazardLabels';

/**
 * Amber pop-up for approvers (Admin / Commander) when an agency officer raises an asset request, on whatever
 * page they are looking at. Approve or reject right here, or open Resources & Assets. It stays quiet on the
 * Resources page itself, where the same requests already glow in their own panel. "Later" hides one request
 * for this session only; the sidebar badge keeps blinking until it is decided.
 */
export function AssetApprovalNotice() {
  const pending = usePendingAssetApprovals();
  const decide = useDecideAssetRequest();
  const pushToast = useStore((s) => s.pushToast);
  const hazardMode = useStore((s) => s.hazardMode);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());

  // On the Resources page the current hazard's requests already glow in their own panel and tracker card,
  // so only requests raised against the other hazards still pop up there.
  const onResources = pathname.startsWith('/resources');
  const visible = pending.filter((r) => !hidden.has(r.id) && !(onResources && r.hazard === hazardMode));
  if (visible.length === 0) return null;

  function answer(id: string, hazard: (typeof visible)[number]['hazard'], decision: 'Approved' | 'Rejected', category: string) {
    decide.mutate({ requestId: id, decision, hazard }, {
      onSuccess: () => pushToast({ tone: decision === 'Approved' ? 'success' : 'info', title: `Request ${decision.toLowerCase()}`, body: `${category} · ${hazardLabels[hazard]}` }),
      onError: (err) => pushToast({ tone: 'danger', title: 'Could not record the decision', body: err instanceof Error ? err.message : undefined }),
    });
  }

  const r = visible[0]; // one request at a time keeps the card small; the rest follow as each is answered
  const goToResources = () => { if (r.hazard !== hazardMode) useStore.getState().setHazardMode(r.hazard); navigate('/resources'); };

  return (
    <div className="asset-notice" role="alert" aria-live="polite">
      <div className="asset-notice-head">
        <Boxes size={14} />
        <strong>Asset request · {hazardLabels[r.hazard]}</strong>
        <button type="button" className="asset-notice-x" onClick={() => setHidden((s) => new Set(s).add(r.id))} aria-label="Hide for now" title="Hide for now"><XIcon size={13} /></button>
      </div>
      <div className="asset-notice-detail"><strong>{r.category}</strong> requested by {r.requestedBy} · suggested: {r.asset?.name ?? 'no available asset'}</div>
      <div className="asset-notice-actions">
        <button type="button" className="app-primary-btn btn-sm" disabled={decide.isPending} onClick={() => answer(r.id, r.hazard, 'Approved', r.category)}><Check size={12} /> Approve</button>
        <button type="button" className="app-control-btn btn-sm" disabled={decide.isPending} onClick={() => answer(r.id, r.hazard, 'Rejected', r.category)}><XIcon size={12} /> Reject</button>
        <button type="button" className="asset-notice-more" onClick={goToResources}>{visible.length > 1 ? `+${visible.length - 1} more · ` : ''}Open <ArrowRight size={11} /></button>
      </div>
    </div>
  );
}
