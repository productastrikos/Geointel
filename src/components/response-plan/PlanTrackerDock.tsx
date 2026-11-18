import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, X, Hourglass } from 'lucide-react';
import type { ResponsePlanApproval } from '@shared';
import { apiJson } from '../../api/client';
import { useAuthStore } from '../../auth/authStore';
import { hazardLabels } from '../../lib/hazardLabels';
import { execProgress, isConcernedWith } from './planConfig';
import { PlanTracker, elapsedMs, hhmm } from './ResponsePlanCard';

/**
 * Live tracking of an AI-assisted response plan for everyone it concerns — Admin, Commander, the officer
 * who proposed it and the officers of the agencies it tasks. It follows the plan on whatever page they
 * are on: waiting for the Commander, then agency-by-agency progress once it is authorised. Viewers and
 * analysts are not concerned parties, so they never see it.
 */
export function PlanTrackerDock() {
  const user = useAuthStore((s) => s.user);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [now, setNow] = useState(() => Date.now());

  const { data: plans = [] } = useQuery({
    queryKey: ['plan-approvals', 'active'],
    queryFn: () => apiJson<ResponsePlanApproval[]>('/response-plans/active'),
    refetchInterval: 3000,
    enabled: !!user,
  });

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const isApprover = user?.role === 'admin' || user?.role === 'commander';
  const mine = plans
    .filter((p) => !dismissed.has(p.id))
    .filter((p) => isConcernedWith(user, p))
    // Approvers answer plans waiting for a mode decision in the approval prompt; everything else they follow here.
    .filter((p) => !(isApprover && p.status === 'pending'));

  if (mine.length === 0) return null;

  return (
    <div className="plan-dock" aria-live="polite">
      {mine.slice(0, 2).map((p) => {
        const dismiss = () => setDismissed((s) => new Set(s).add(p.id));
        if (p.status === 'pending' || p.status === 'authorised') {
          const authorised = p.status === 'authorised';
          return (
            <div className="plan-dock-card is-waiting" key={p.id}>
              <div className="plan-dock-head">
                <Hourglass size={14} /><strong>{authorised ? `Pending · waiting for ${p.ownerAgency ?? 'NDRF'} acceptance` : 'Pending · waiting for Commander'}</strong>
                <button type="button" className="plan-dock-x" onClick={dismiss} aria-label="Hide"><X size={13} /></button>
              </div>
              <div className="plan-dock-sub">
                <span className="status-chip status-chip-warning">{hazardLabels[p.hazard]}</span>
                {p.routeLabel} · proposed by {p.requestedBy.name} at {hhmm(p.requestedAt)}
              </div>
              <div className="plan-dock-sub">
                {authorised
                  ? `Mode authorised by ${p.decidedBy?.name ?? 'the Commander'}. Nothing starts until the ${p.ownerAgency ?? 'NDRF'} officer accepts the tasking.`
                  : 'Nothing starts until a Commander authorises the mode. You will be updated here.'}
              </div>
            </div>
          );
        }
        const exec = execProgress(p.agencies, elapsedMs(p, now));
        return (
          <div className={`plan-dock-card ${exec.finished ? 'is-done' : ''}`} key={p.id}>
            <div className="plan-dock-head">
              <Activity size={14} /><strong>Response plan {exec.finished ? 'complete' : 'running'}</strong>
              <span className="status-chip status-chip-neutral">{hazardLabels[p.hazard]}</span>
              <button type="button" className="plan-dock-x" onClick={dismiss} aria-label="Hide"><X size={13} /></button>
            </div>
            <PlanTracker plan={p} exec={exec} routeEta={p.etaH} />
          </div>
        );
      })}
    </div>
  );
}
