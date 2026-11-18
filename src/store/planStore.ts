import { create } from 'zustand';
import type { HazardMode, ResponsePlanApproval } from '@shared';
import { apiJson } from '../api/client';
import { useStore } from './uiStore';
import { AGENCIES, FALLBACK_TRIGGER, ROUTES, recommendedRoute, type RouteOpt } from '../components/response-plan/planConfig';

export type PlanStep = 'idle' | 'survey' | 'locate' | 'decide' | 'awaiting' | 'executing' | 'done' | 'rejected';
export type AgencyStatus = 'notified' | 'accepted' | 'en_route' | 'done';

export interface PlanProgress {
  step: PlanStep;
  triggerLabel: string;
  selectedId: string;
  /** The server-side approval this run is bound to — set once the plan has been submitted. */
  planId: string | null;
  agencyStatus: Record<string, AgencyStatus>;
  doneCount: number;
  submitting: boolean;
  error: string | null;
}

function fresh(hazard: HazardMode): PlanProgress {
  return {
    step: 'idle', triggerLabel: FALLBACK_TRIGGER[hazard], selectedId: recommendedRoute(hazard).id, planId: null,
    agencyStatus: {}, doneCount: 0, submitting: false, error: null,
  };
}

interface PlanState {
  byHazard: Partial<Record<HazardMode, PlanProgress>>;
  /** Latest approvals per hazard (newest first) — the Operations log reads "authorised by" off these. */
  approvals: Partial<Record<HazardMode, ResponsePlanApproval[]>>;

  begin: (hazard: HazardMode, triggerLabel?: string) => void;
  restart: (hazard: HazardMode) => void;
  select: (hazard: HazardMode, routeId: string) => void;
  submit: (hazard: HazardMode) => Promise<void>;
  applyApproval: (plan: ResponsePlanApproval) => void;
  decide: (plan: ResponsePlanApproval, decision: 'approve' | 'reject', note?: string, route?: RouteOpt) => Promise<void>;
  accept: (plan: ResponsePlanApproval) => Promise<void>;
  loadApprovals: (hazard: HazardMode) => Promise<void>;
}

// Animation timers live outside the store: they're per hazard and must survive the plan popover being
// closed and reopened (the old card lost its progress whenever it unmounted).
const timers = new Map<HazardMode, ReturnType<typeof setTimeout>[]>();
function clearTimers(h: HazardMode) { (timers.get(h) ?? []).forEach(clearTimeout); timers.set(h, []); }
function later(h: HazardMode, ms: number, fn: () => void) {
  const t = setTimeout(fn, ms);
  timers.set(h, [...(timers.get(h) ?? []), t]);
}

export const usePlanStore = create<PlanState>((set, get) => {
  const patch = (h: HazardMode, p: Partial<PlanProgress>) =>
    set((s) => ({ byHazard: { ...s.byHazard, [h]: { ...(s.byHazard[h] ?? fresh(h)), ...p } } }));
  const cur = (h: HazardMode): PlanProgress => get().byHazard[h] ?? fresh(h);

  function runAnalysis(h: HazardMode) {
    clearTimers(h);
    patch(h, { step: 'survey', agencyStatus: {}, doneCount: 0, error: null });
    later(h, 1500, () => { if (cur(h).step === 'survey') patch(h, { step: 'locate' }); });
    later(h, 3000, () => { if (cur(h).step === 'locate') patch(h, { step: 'decide' }); });
  }

  /** Only ever entered once a plan is `approved`. Agency progress is derived from the approval time
   *  (see execProgress), so it needs no timers and is identical for every viewer. */
  function startExecution(h: HazardMode) {
    clearTimers(h);
    patch(h, { step: 'executing', doneCount: 0, agencyStatus: {} });
  }

  /** Plans a person has replayed — never re-attach to these. */
  const dismissed = new Set<string>();
  const RECENT_MS = 10 * 60 * 1000;
  function attachable(plan: ResponsePlanApproval): boolean {
    if (dismissed.has(plan.id)) return false;
    if (plan.status === 'pending' || plan.status === 'authorised') return true;
    return plan.status === 'approved' && Date.now() - Date.parse(plan.acceptedAt ?? plan.decidedAt ?? plan.requestedAt) < RECENT_MS;
  }
  /** Follow a plan someone else proposed (or authorised): show it waiting, or executing, in this browser too. */
  function attach(plan: ResponsePlanApproval) {
    const h = plan.hazard;
    clearTimers(h);
    patch(h, { planId: plan.id, step: plan.status === 'approved' ? 'executing' : 'awaiting', selectedId: plan.routeId, error: null });
  }

  function remember(plan: ResponsePlanApproval) {
    set((s) => {
      const rows = (s.approvals[plan.hazard] ?? []).filter((p) => p.id !== plan.id);
      return { approvals: { ...s.approvals, [plan.hazard]: [plan, ...rows].slice(0, 20) } };
    });
  }

  return {
    byHazard: {},
    approvals: {},

    begin: (h, triggerLabel) => {
      if (cur(h).step !== 'idle') { if (triggerLabel && cur(h).step === 'decide') patch(h, { triggerLabel }); return; }
      patch(h, { triggerLabel: triggerLabel ?? FALLBACK_TRIGGER[h] });
      runAnalysis(h);
    },

    restart: (h) => {
      const old = cur(h).planId;
      if (old) dismissed.add(old);
      patch(h, { ...fresh(h), triggerLabel: cur(h).triggerLabel });
      runAnalysis(h);
    },

    select: (h, routeId) => patch(h, { selectedId: routeId }),

    submit: async (h) => {
      const p = cur(h);
      const route = ROUTES[h].find((r) => r.id === p.selectedId) ?? recommendedRoute(h);
      patch(h, { submitting: true, error: null });
      try {
        const plan = await apiJson<ResponsePlanApproval>('/response-plans', {
          method: 'POST',
          body: JSON.stringify({
            scenarioHazard: h, routeId: route.id, routeLabel: route.mode, routeVia: route.via, etaH: route.etaH,
            trigger: p.triggerLabel, agencies: AGENCIES[h],
          }),
        });
        remember(plan);
        patch(h, { planId: plan.id, submitting: false });
        // Every plan — even a Commander's own — waits for the mode to be authorised before it runs.
        patch(h, { step: 'awaiting' });
      } catch (err) {
        patch(h, { submitting: false, error: err instanceof Error ? err.message : 'Could not submit the plan.' });
      }
    },

    // Called for every plan update the server pushes (and after a decision) — this is how the Commander's
    // decision reaches the officer who proposed the plan.
    applyApproval: (plan) => {
      const h = plan.hazard;
      const before = get().approvals[h]?.find((p) => p.id === plan.id);
      remember(plan);
      const p = cur(h);
      // A plan someone else proposed (or authorised) — follow it in this browser as well.
      if (p.planId !== plan.id) {
        const free = p.planId === null || p.step === 'idle' || p.step === 'survey' || p.step === 'locate' || p.step === 'decide' || p.step === 'done';
        if (free && attachable(plan)) attach(plan);
        return;
      }
      if (before?.status === plan.status) return;
      const toast = useStore.getState().pushToast;
      if (plan.status === 'approved' || plan.status === 'authorised') patch(h, { selectedId: plan.routeId });
      if (plan.status === 'authorised' && p.step === 'awaiting') {
        toast({ tone: 'info', title: 'Mode authorised', body: `${plan.decidedBy?.name ?? 'The Commander'} authorised ${plan.routeLabel}. Pending acceptance by the ${plan.ownerAgency ?? 'NDRF'} officer.` });
      } else if (plan.status === 'approved' && p.step === 'awaiting') {
        toast({ tone: 'success', title: 'Plan accepted — executing', body: `${plan.acceptedBy?.name ?? 'The agency officer'} accepted the tasking. Execution has started.` });
        startExecution(h);
      } else if (plan.status === 'rejected') {
        toast({ tone: 'danger', title: 'Plan rejected', body: plan.note ? `${plan.decidedBy?.name ?? 'The Commander'}: ${plan.note}` : `${plan.decidedBy?.name ?? 'The Commander'} did not authorise this plan.` });
        clearTimers(h);
        patch(h, { step: 'rejected' });
      } else if (plan.status === 'expired' && p.step === 'awaiting') {
        patch(h, { step: 'decide', planId: null, error: 'The approval request expired before a Commander answered. Submit it again.' });
      }
    },

    decide: async (plan, decision, note, route) => {
      const override = decision === 'approve' && route && route.id !== plan.routeId
        ? { routeId: route.id, routeLabel: route.mode, routeVia: route.via, etaH: route.etaH } : {};
      const updated = await apiJson<ResponsePlanApproval>(`/response-plans/${plan.id}/decision`, {
        method: 'POST', body: JSON.stringify({ scenarioHazard: plan.hazard, decision, note, ...override }),
      });
      get().applyApproval(updated);
    },

    // The owning agency's officer accepts the tasking — this is what actually starts execution.
    accept: async (plan) => {
      const updated = await apiJson<ResponsePlanApproval>(`/response-plans/${plan.id}/accept`, {
        method: 'POST', body: JSON.stringify({ scenarioHazard: plan.hazard }),
      });
      get().applyApproval(updated);
    },

    // On (re)load: pick up approvals for the log view, and re-attach to my own still-pending request
    // so a page refresh doesn't make a submitted plan look like it never went anywhere.
    loadApprovals: async (h) => {
      try {
        const rows = await apiJson<ResponsePlanApproval[]>(`/response-plans?scenarioHazard=${h}`);
        set((s) => ({ approvals: { ...s.approvals, [h]: rows.slice(0, 20) } }));
        // The plan this browser was following no longer exists on the server (restart / expiry) — start afresh.
        const followed = cur(h).planId;
        if (followed && !rows.some((r) => r.id === followed) && (cur(h).step === 'awaiting' || cur(h).step === 'executing')) {
          dismissed.add(followed);
          patch(h, { ...fresh(h), triggerLabel: cur(h).triggerLabel });
          runAnalysis(h);
        }
        const active = rows.find(attachable);
        if (active && cur(h).planId === null) attach(active);
      } catch { /* the plan list is a convenience — the card still works without it */ }
    },
  };
});
