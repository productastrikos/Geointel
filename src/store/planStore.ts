import { create } from 'zustand';
import type { HazardMode, ResponsePlanApproval } from '@shared';
import { apiJson } from '../api/client';
import { useStore } from './uiStore';
import { AGENCIES, FALLBACK_TRIGGER, ROUTES, recommendedRoute } from '../components/response-plan/planConfig';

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
  decide: (plan: ResponsePlanApproval, decision: 'approve' | 'reject', note?: string) => Promise<void>;
  loadApprovals: (hazard: HazardMode, myUserId?: string) => Promise<void>;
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
    later(h, 1500, () => patch(h, { step: 'locate' }));
    later(h, 3000, () => { if (cur(h).step === 'locate') patch(h, { step: 'decide' }); });
  }

  /** Only ever called once a plan is `approved` — the execution timeline of agency acknowledgements. */
  function startExecution(h: HazardMode) {
    clearTimers(h);
    const agencies = AGENCIES[h];
    patch(h, { step: 'executing', doneCount: 0, agencyStatus: Object.fromEntries(agencies.map((a) => [a, 'notified' as const])) });
    agencies.forEach((a, i) => {
      const base = i * 600;
      later(h, 1500 + base, () => patch(h, { agencyStatus: { ...cur(h).agencyStatus, [a]: 'accepted' } }));
      later(h, 3000 + base, () => patch(h, { agencyStatus: { ...cur(h).agencyStatus, [a]: 'en_route' } }));
      later(h, 5000 + base, () => patch(h, { agencyStatus: { ...cur(h).agencyStatus, [a]: 'done' }, doneCount: cur(h).doneCount + 1 }));
    });
    later(h, 5000 + agencies.length * 600 + 1000, () => patch(h, { step: 'done' }));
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
        // A Commander/Admin is the authority — their plan starts at once; everyone else waits.
        if (plan.status === 'approved') startExecution(h);
        else patch(h, { step: 'awaiting' });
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
      if (p.planId !== plan.id || before?.status === plan.status) return;
      const toast = useStore.getState().pushToast;
      if (plan.status === 'approved' && p.step === 'awaiting') {
        toast({ tone: 'success', title: 'Plan authorised', body: `${plan.decidedBy?.name ?? 'The Commander'} approved the response plan — execution has started.` });
        startExecution(h);
      } else if (plan.status === 'rejected') {
        toast({ tone: 'danger', title: 'Plan rejected', body: plan.note ? `${plan.decidedBy?.name ?? 'The Commander'}: ${plan.note}` : `${plan.decidedBy?.name ?? 'The Commander'} did not authorise this plan.` });
        clearTimers(h);
        patch(h, { step: 'rejected' });
      } else if (plan.status === 'expired' && p.step === 'awaiting') {
        patch(h, { step: 'decide', planId: null, error: 'The approval request expired before a Commander answered. Submit it again.' });
      }
    },

    decide: async (plan, decision, note) => {
      const updated = await apiJson<ResponsePlanApproval>(`/response-plans/${plan.id}/decision`, {
        method: 'POST', body: JSON.stringify({ scenarioHazard: plan.hazard, decision, note }),
      });
      get().applyApproval(updated);
    },

    // On (re)load: pick up approvals for the log view, and re-attach to my own still-pending request
    // so a page refresh doesn't make a submitted plan look like it never went anywhere.
    loadApprovals: async (h, myUserId) => {
      try {
        const rows = await apiJson<ResponsePlanApproval[]>(`/response-plans?scenarioHazard=${h}`);
        set((s) => ({ approvals: { ...s.approvals, [h]: rows.slice(0, 20) } }));
        const mine = myUserId ? rows.find((r) => r.status === 'pending' && r.requestedBy.id === myUserId) : undefined;
        if (mine && cur(h).planId === null) {
          clearTimers(h);
          patch(h, { planId: mine.id, step: 'awaiting' });
        }
      } catch { /* the plan list is a convenience — the card still works without it */ }
    },
  };
});
