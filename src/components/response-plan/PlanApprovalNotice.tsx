import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, Check, X, ArrowRight } from 'lucide-react';
import { ModeChoice } from './ModeChoice';
import { ROUTES } from './planConfig';
import type { ResponsePlanApproval } from '@shared';
import { apiJson } from '../../api/client';
import { useAuthStore } from '../../auth/authStore';
import { usePlanStore } from '../../store/planStore';
import { useStore } from '../../store/uiStore';
import { hazardLabels } from '../../lib/hazardLabels';

/**
 * The Commander's on-screen approval prompt. When an Agency Officer submits an AI-assisted response
 * plan it lands here — on whatever page the Commander is looking at — and nothing starts until they
 * approve it. Reads every hazard's pending plans (not just the one being viewed) so a request raised
 * against another hazard still reaches them; live `plan.updated` pushes refresh it at once.
 */
export function PlanApprovalNotice() {
  const role = useAuthStore((s) => s.user?.role);
  const isApprover = role === 'admin' || role === 'commander';
  const qc = useQueryClient();
  const pushToast = useStore((s) => s.pushToast);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [picked, setPicked] = useState<Record<string, string>>({});

  const { data: pending = [] } = useQuery({
    queryKey: ['plan-approvals', 'pending'],
    queryFn: () => apiJson<ResponsePlanApproval[]>('/response-plans/pending'),
    refetchInterval: 4000,
    enabled: isApprover,
  });

  if (!isApprover || pending.length === 0) return null;

  async function decide(plan: ResponsePlanApproval, decision: 'approve' | 'reject', note?: string) {
    setBusy(plan.id);
    try {
      const route = ROUTES[plan.hazard].find((r) => r.id === (picked[plan.id] ?? plan.routeId));
      await usePlanStore.getState().decide(plan, decision, note, route);
      pushToast({
        tone: decision === 'approve' ? 'success' : 'info',
        title: decision === 'approve' ? 'Mode authorised' : 'Plan rejected',
        body: decision === 'approve'
          ? `${route?.mode ?? plan.routeLabel} · ${hazardLabels[plan.hazard]} — now pending acceptance by the ${(route?.id ?? plan.routeId) === 'heli' ? 'IAF' : 'NDRF'} officer.`
          : `${plan.routeLabel} · ${hazardLabels[plan.hazard]} — ${plan.requestedBy.name} has been notified.`,
      });
      setRejecting(null); setReason('');
    } catch (err) {
      pushToast({ tone: 'danger', title: 'Could not record the decision', body: err instanceof Error ? err.message : undefined });
    } finally {
      setBusy(null);
      qc.invalidateQueries({ queryKey: ['plan-approvals'] });
    }
  }

  return (
    <div className="plan-notice" role="alert" aria-live="assertive">
      <div className="plan-notice-head">
        <ShieldAlert size={16} />
        <strong>Authorise the response mode</strong>
        <span className="plan-notice-count">{pending.length}</span>
      </div>
      <div className="plan-notice-list">
        {pending.map((p) => (
          <div className="plan-notice-item" key={p.id}>
            <div className="plan-notice-meta">
              <span className="status-chip status-chip-warning">{hazardLabels[p.hazard]}</span>
              <span className="plan-notice-id">{p.id}</span>
              <span className="plan-notice-time">{new Date(p.requestedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div className="plan-notice-title">
              {p.requestedBy.name}{p.requestedBy.agency ? ` (${p.requestedBy.agency})` : ''} proposes a response plan
            </div>
            <div className="plan-notice-detail">{p.trigger}</div>
            <ModeChoice hazard={p.hazard} value={picked[p.id] ?? p.routeId} proposedId={p.routeId} onChange={(id) => setPicked((m) => ({ ...m, [p.id]: id }))} />
            <div className="plan-notice-detail">Then pending acceptance by the {(picked[p.id] ?? p.routeId) === 'heli' ? 'IAF' : 'NDRF'} officer · agencies: {p.agencies.join(', ')}</div>

            {rejecting === p.id ? (
              <div className="plan-notice-actions">
                <input
                  className="app-input" autoFocus placeholder="Reason (optional)" value={reason} maxLength={200}
                  onChange={(e) => setReason(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void decide(p, 'reject', reason.trim() || undefined); }}
                />
                <button type="button" className="app-control-btn btn-sm" disabled={busy === p.id} onClick={() => void decide(p, 'reject', reason.trim() || undefined)}>Confirm reject</button>
                <button type="button" className="app-ghost-btn btn-sm" onClick={() => { setRejecting(null); setReason(''); }}>Back</button>
              </div>
            ) : (
              <div className="plan-notice-actions">
                <button type="button" className="app-primary-btn btn-sm" disabled={busy === p.id} onClick={() => void decide(p, 'approve')}>
                  <Check size={12} /> Authorise {ROUTES[p.hazard].find((r) => r.id === (picked[p.id] ?? p.routeId))?.mode ?? p.routeLabel} <ArrowRight size={11} />
                </button>
                <button type="button" className="app-control-btn btn-sm" disabled={busy === p.id} onClick={() => setRejecting(p.id)}>
                  <X size={12} /> Reject
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
