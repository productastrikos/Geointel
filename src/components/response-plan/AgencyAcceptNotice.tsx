import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ClipboardCheck, ArrowRight } from 'lucide-react';
import { agencyMatchesOwner, type ResponsePlanApproval } from '@shared';
import { apiJson } from '../../api/client';
import { useAuthStore } from '../../auth/authStore';
import { usePlanStore } from '../../store/planStore';
import { useStore } from '../../store/uiStore';
import { hazardLabels } from '../../lib/hazardLabels';
import { hhmm } from './ResponsePlanCard';

/**
 * The owning agency's on-screen prompt. Once a Commander has authorised a mode, the plan stays pending for
 * everyone until the officer of the agency that operates it (IAF for helicopters, NDRF otherwise) accepts
 * the tasking here — that is the moment execution starts.
 */
export function AgencyAcceptNotice() {
  const user = useAuthStore((s) => s.user);
  const isOfficer = user?.role === 'agency_officer';
  const qc = useQueryClient();
  const pushToast = useStore((s) => s.pushToast);
  const [busy, setBusy] = useState<string | null>(null);

  const { data: plans = [] } = useQuery({
    queryKey: ['plan-approvals', 'active'],
    queryFn: () => apiJson<ResponsePlanApproval[]>('/response-plans/active'),
    refetchInterval: 3000,
    enabled: isOfficer,
  });

  const mine = plans.filter((p) => p.status === 'authorised' && agencyMatchesOwner(user?.agencyName, p.ownerAgency ?? 'NDRF'));
  if (!isOfficer || mine.length === 0) return null;

  async function accept(plan: ResponsePlanApproval) {
    setBusy(plan.id);
    try {
      await usePlanStore.getState().accept(plan);
      pushToast({ tone: 'success', title: 'Tasking accepted', body: `${plan.routeLabel} · ${hazardLabels[plan.hazard]} — the plan is now executing.` });
    } catch (err) {
      pushToast({ tone: 'danger', title: 'Could not accept the tasking', body: err instanceof Error ? err.message : undefined });
    } finally {
      setBusy(null);
      qc.invalidateQueries({ queryKey: ['plan-approvals'] });
    }
  }

  return (
    <div className="plan-notice is-agency" role="alert" aria-live="assertive">
      <div className="plan-notice-head">
        <ClipboardCheck size={16} />
        <strong>Accept tasking · {mine[0]!.ownerAgency ?? 'NDRF'}</strong>
        <span className="plan-notice-count">{mine.length}</span>
      </div>
      <div className="plan-notice-list">
        {mine.map((p) => (
          <div className="plan-notice-item" key={p.id}>
            <div className="plan-notice-meta">
              <span className="status-chip status-chip-warning">{hazardLabels[p.hazard]}</span>
              <span className="plan-notice-id">{p.id}</span>
              <span className="plan-notice-time">{hhmm(p.decidedAt)}</span>
            </div>
            <div className="plan-notice-title">
              {p.decidedBy?.name ?? 'The Commander'} authorised <strong>{p.routeLabel}</strong>
              {p.proposedRouteLabel ? <> (switched from {p.proposedRouteLabel})</> : null}
            </div>
            <div className="plan-notice-detail">{p.routeVia && <>{p.routeVia} · </>}ETA {p.etaH} h · {p.trigger}</div>
            <div className="plan-notice-detail">Status: <strong>Pending</strong> for the Commander, Admin and everyone else until you accept.</div>
            <div className="plan-notice-actions">
              <button type="button" className="app-primary-btn btn-sm" disabled={busy === p.id} onClick={() => void accept(p)}>
                <Check size={12} /> Accept &amp; start plan <ArrowRight size={11} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
