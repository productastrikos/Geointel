import { useEffect, useState } from 'react';
import { Check, ChevronRight, Radio, Zap, ShieldCheck, Hourglass, ShieldX, Info, X, Send, Clock } from 'lucide-react';
import { useScenario } from '../../api/queries';
import { fmtSimTimeFromTick } from '../../lib/format';
import { useSimTick } from '../../store/simulationStore';
import { useAuthStore } from '../../auth/authStore';
import { useStore } from '../../store/uiStore';
import { usePlanStore, type AgencyStatus, type PlanStep } from '../../store/planStore';
import { AGENCIES, ROUTES, WHY, RISK_LABEL, recommendedRoute, execProgress, type RouteOpt } from './planConfig';
import type { HazardMode, ResponsePlanApproval } from '@shared';

const STEP_ORDER: PlanStep[] = ['survey', 'locate', 'decide', 'awaiting', 'executing'];
const CRUMBS = ['Survey', 'Locate', 'Propose', 'Approval', 'Execute'] as const;

export interface ResponsePlanCardProps {
  hazard: HazardMode;
  /** `live` = the interactive plan on the SA page; `log` = the read-only record on Operations. */
  mode: 'live' | 'log';
  /** Rendered inside the header popover — no outer panel chrome. */
  embedded?: boolean;
}

function PlanWrap({ embedded, children }: { embedded?: boolean; children: React.ReactNode }) {
  return embedded ? <>{children}</> : <div className="astk-panel">{children}</div>;
}

export function ResponsePlanCard({ hazard, mode, embedded }: ResponsePlanCardProps) {
  const scenario = useScenario();
  const tick = useSimTick(hazard);
  const role = useAuthStore((s) => s.user?.role);
  const progress = usePlanStore((s) => s.byHazard[hazard]);
  const approvals = usePlanStore((s) => s.approvals[hazard]);
  const select = usePlanStore((s) => s.select);
  const submit = usePlanStore((s) => s.submit);
  const restart = usePlanStore((s) => s.restart);

  const myId = useAuthStore((s) => s.user?.id);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const executing = progress?.step === 'executing';
  useEffect(() => {
    if (!executing) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [executing]);

  async function decideInline(plan: ResponsePlanApproval, decision: 'approve' | 'reject') {
    setBusy(true);
    try { await usePlanStore.getState().decide(plan, decision, decision === 'reject' ? 'Rejected from the plan panel' : undefined); }
    catch (err) { useStore.getState().pushToast({ tone: 'danger', title: 'Could not record the decision', body: err instanceof Error ? err.message : undefined }); }
    finally { setBusy(false); }
  }

  // The Operations log can be the first page opened — make sure "authorised by" has data to show.
  useEffect(() => {
    if (mode === 'log') void usePlanStore.getState().loadApprovals(hazard);
  }, [mode, hazard]);

  const routes = ROUTES[hazard];
  const recRoute = recommendedRoute(hazard);
  const agencies = AGENCIES[hazard];
  const isApprover = role === 'admin' || role === 'commander';
  const canPropose = isApprover || role === 'agency_officer';

  // ── Operations log: the read-only record of the executed plan ─────────────────────────────────
  if (mode === 'log') {
    const doneStatus: Record<string, AgencyStatus> = Object.fromEntries(agencies.map((a) => [a, 'done' as const]));
    const authorised = approvals?.find((p) => p.status === 'approved');
    return (
      <PlanWrap embedded={embedded}>
        <div className="rplan-card">
          <div className="panel-head" style={{ padding: 0, marginBottom: 4 }}>
            <div>
              <div className="astk-eyebrow">AI-assisted · Estimate</div>
              <h3 className="panel-title" style={{ marginBottom: 0 }}>AI-Assisted Response Plan · Executed {fmtSimTimeFromTick(tick)}</h3>
            </div>
            <span className="status-chip status-chip-success">{agencies.length} agencies deployed</span>
          </div>
          {authorised && <AuthorisedLine plan={authorised} />}
          <RouteRow route={recRoute} selected recommended />
          <AgencyList agencies={agencies} statusMap={doneStatus} />
        </div>
      </PlanWrap>
    );
  }

  // ── Live plan ────────────────────────────────────────────────────────────────────────────────
  if (!progress || progress.step === 'idle') return null;
  const { step, triggerLabel, selectedId, submitting, error, planId } = progress;
  const selected = routes.find((r) => r.id === selectedId) ?? recRoute;
  const mine: ResponsePlanApproval | undefined = approvals?.find((p) => p.id === planId);
  const crumbIdx = step === 'awaiting' || step === 'rejected' ? 3 : step === 'executing' ? 4 : STEP_ORDER.indexOf(step);
  const planAgencies = mine?.agencies ?? agencies;
  const exec = step === 'executing' ? execProgress(planAgencies, elapsedMs(mine, now)) : null;
  const finished = !!exec?.finished;
  const crumbDone = finished ? CRUMBS.length : crumbIdx;

  const nearestShelter = scenario.settlements
    .filter((s) => (s.kind === 'shelter' || s.kind === 'school-shelter') && (s.occupancy ?? 100) < 90)
    .sort((a, b) => (a.occupancy ?? 50) - (b.occupancy ?? 50))[0];
  const availableTeam = scenario.ndrfTeams.find((t) => t.status === 'Assigned' || t.status === 'En-route');
  const showRoutes = step === 'decide' || step === 'awaiting' || step === 'executing' || step === 'rejected';

  return (
    <PlanWrap embedded={embedded}>
      <div className="rplan-card">
        <div className="panel-head" style={{ padding: 0, marginBottom: 4 }}>
          <div>
            <div className="astk-eyebrow">AI-assisted · Estimate</div>
            <h3 className="panel-title" style={{ marginBottom: 0 }}>AI-Assisted Response Plan</h3>
          </div>
        </div>

        <div className="rplan-trigger-bar">
          <Zap size={13} style={{ color: 'var(--app-danger)', flexShrink: 0 }} />
          <span className="rplan-trigger-label">{triggerLabel}</span>
          <span style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>{fmtSimTimeFromTick(tick)}</span>
        </div>

        {/* Survey → Locate → Propose → Approval → Execute, full width; the proposal sits directly beneath it. */}
        <div className="rplan-stepper" role="list" aria-label="Plan progress">
          {CRUMBS.map((label, i) => {
            const state = crumbDone > i ? 'is-done' : crumbIdx === i ? (step === 'rejected' && i === 3 ? 'is-rejected' : 'is-active') : '';
            return (
              <div key={label} className={`rplan-stepper-step ${state}`} role="listitem">
                <span className="rplan-stepper-dot">{crumbDone > i ? <Check size={10} /> : i + 1}</span>
                <span className="rplan-stepper-label">{label}</span>
                {i < CRUMBS.length - 1 && <ChevronRight size={11} className="rplan-stepper-sep" />}
              </div>
            );
          })}
        </div>

        {(step === 'survey' || step === 'locate') && (
          <div className="rplan-step-row">
            <div className="rplan-spinner" />
            <span style={{ color: 'var(--app-text-muted)' }}>{step === 'survey' ? 'Scanning incident data…' : 'Triangulating affected locations…'}</span>
          </div>
        )}

        {step === 'decide' && (
          <div className="rplan-actions rplan-propose">
            {error && <div className="rplan-error" role="alert"><Info size={12} /> {error}</div>}
            {canPropose ? (
              <button type="button" className="app-primary-btn btn-sm" disabled={submitting} onClick={() => submit(hazard)}>
                {isApprover ? <><ShieldCheck size={12} /> Authorise &amp; execute</> : <><Hourglass size={12} /> Propose plan · send to Commander</>}
              </button>
            ) : (
              <div className="rplan-note"><ShieldX size={12} /> Read-only — only an Agency Officer or Commander can put a plan forward.</div>
            )}
            <span className="rplan-note">
              {isApprover
                ? 'As Commander your authorisation starts the plan immediately.'
                : canPropose ? 'It will not start until a Commander approves it.' : ''}
            </span>
          </div>
        )}

        {step === 'awaiting' && (
          <div className="rplan-banner is-waiting" role="status">
            <Hourglass size={15} />
            <div>
              <strong>{mine && mine.requestedBy.id !== myId ? `Commander approval needed — proposed by ${mine.requestedBy.name}` : 'Waiting for Commander approval'}</strong>
              <span>
                {mine ? `Request ${mine.id} sent by ${mine.requestedBy.name} at ${hhmm(mine.requestedAt)}. ` : ''}
                {isApprover ? 'Nothing starts until you authorise it.' : 'Nothing starts until a Commander authorises this plan — the Commander has been notified on screen.'}
              </span>
              {isApprover && mine && (
                <div className="rplan-actions" style={{ marginTop: 8 }}>
                  <button type="button" className="app-primary-btn btn-sm" disabled={busy} onClick={() => void decideInline(mine, 'approve')}>
                    <Check size={12} /> Approve &amp; start plan
                  </button>
                  <button type="button" className="app-control-btn btn-sm" disabled={busy} onClick={() => void decideInline(mine, 'reject')}>
                    <X size={12} /> Reject
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 'rejected' && (
          <>
            <div className="rplan-banner is-rejected" role="status">
              <ShieldX size={15} />
              <div>
                <strong>Not authorised{mine?.decidedBy ? ` by ${mine.decidedBy.name}` : ''}</strong>
                <span>{mine?.note ? `Reason: ${mine.note}` : 'The Commander did not approve this plan. Choose another route or revise it.'}</span>
              </div>
            </div>
            <div className="rplan-actions">
              <button type="button" className="app-ghost-btn btn-sm" onClick={() => restart(hazard)}>Revise plan</button>
            </div>
          </>
        )}

        {step === 'executing' && mine && exec && (
          <PlanTracker plan={mine} exec={exec} routeEta={selected.etaH} onReplay={() => restart(hazard)} />
        )}

        {showRoutes && (
          <>
            <div className="rplan-route-head" aria-hidden="true">
              <span style={{ width: 13 }} /><span className="rplan-route-mode">Mode</span><span className="rplan-route-via">Route</span>
              <span className="rplan-route-eta">ETA</span><span className="rplan-route-cap">Capacity</span><span className="rplan-col-risk">Risk</span><span className="rplan-col-score">Score</span>
            </div>
            <div className="rplan-routes">
              {routes.map((r) => (
                <RouteRow
                  key={r.id} route={r} selected={selectedId === r.id} recommended={r.id === recRoute.id}
                  onSelect={step === 'decide' ? () => select(hazard, r.id) : undefined}
                />
              ))}
            </div>
            <WhyBox hazard={hazard} route={selected} />

            <div className="rplan-also">
              {availableTeam && <span>Team: <strong>{availableTeam.battalion}</strong> · {availableTeam.strength} personnel · {availableTeam.specialisation}</span>}
              {nearestShelter && <span>Open shelter: <strong>{nearestShelter.name}</strong> · {nearestShelter.occupancy ?? 0}% occupied</span>}
            </div>
          </>
        )}
      </div>
    </PlanWrap>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function AuthorisedLine({ plan }: { plan: ResponsePlanApproval }) {
  if (plan.status !== 'approved' || !plan.decidedBy) return null;
  const who = `${plan.decidedBy.name} (${plan.decidedBy.role === 'admin' ? 'Admin' : 'Commander'})`;
  return (
    <div className="rplan-auth-line">
      <ShieldCheck size={13} />
      <span>{plan.selfAuthorised ? 'Authorised by' : 'Approved by'} <strong>{who}</strong>
        {!plan.selfAuthorised && <> on request from {plan.requestedBy.name}</>}
        {' · '}{new Date(plan.decidedAt ?? plan.requestedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
      </span>
    </div>
  );
}

/** Why the highlighted route is (or isn't) the recommendation — ranked against the alternatives. */
function WhyBox({ hazard, route }: { hazard: HazardMode; route: RouteOpt }) {
  const open = ROUTES[hazard].filter((r) => !r.unavailable).sort((a, b) => b.score - a.score);
  const rank = open.findIndex((r) => r.id === route.id) + 1;
  const best = recommendedRoute(hazard);
  const fastest = [...open].sort((a, b) => a.etaH - b.etaH)[0];
  const lines: string[] = [];
  if (route.unavailable) lines.push(`Not selectable: ${route.unavailable}.`);
  else {
    lines.push(`${route.recommendNote ?? WHY[route.id] ?? 'Best overall score'}.`);
    lines.push(`Ranks ${rank} of ${open.length} open routes on ETA, risk, capacity and availability (score ${route.score}/100).`);
    if (route.id !== best.id) lines.push(`The recommended ${best.mode} scores ${best.score}/100.`);
    else if (fastest.id !== route.id) lines.push(`${fastest.mode} is faster (${fastest.etaH} h) but scores lower once risk and capacity are counted.`);
    else lines.push(`It is also the fastest open route (${route.etaH} h).`);
  }
  return (
    <div className="rplan-why">
      <strong>Why this route:</strong> {lines.join(' ')}
    </div>
  );
}

function RouteRow({ route, selected, recommended, onSelect }: {
  route: RouteOpt; selected: boolean; recommended: boolean; onSelect?: () => void;
}) {
  const interactive = !!onSelect && !route.unavailable;
  const cls = ['rplan-route-row', selected ? 'is-selected' : '', route.unavailable ? 'is-unavailable' : ''].filter(Boolean).join(' ');
  return (
    <div
      className={cls} onClick={interactive ? onSelect : undefined}
      role={interactive ? 'button' : undefined} tabIndex={interactive ? 0 : undefined}
      onKeyDown={interactive ? (e) => { if (e.key === 'Enter' || e.key === ' ') onSelect?.(); } : undefined}
    >
      {selected && !route.unavailable ? <Radio size={13} style={{ color: 'var(--app-accent)', flexShrink: 0 }} /> : <span style={{ width: 13 }} />}
      <span className="rplan-route-mode">{route.mode}</span>
      <span className="rplan-route-via">{route.via}</span>
      <span className="rplan-route-eta">{route.etaH} h</span>
      <span className="rplan-route-cap">{route.capacity} people</span>
      {route.unavailable
        ? <span className="rplan-risk-chip rplan-risk-high rplan-col-risk">Closed</span>
        : <span className={`rplan-risk-chip rplan-risk-${route.risk} rplan-col-risk`}>{RISK_LABEL[route.risk]}</span>}
      <span className="rplan-col-score">{route.unavailable ? '—' : `${route.score}`}</span>
      {recommended && !route.unavailable && <span className="rplan-rec-chip">★ Recommended</span>}
    </div>
  );
}

function AgencyList({ agencies, statusMap }: { agencies: string[]; statusMap: Record<string, AgencyStatus> }) {
  const LABEL: Record<AgencyStatus, string> = { notified: 'Notified', accepted: 'Accepted', en_route: 'En route', done: 'Done' };
  return (
    <div className="rplan-agency-list">
      {agencies.map((a) => {
        const s = statusMap[a] ?? 'notified';
        return (
          <div key={a} className={`rplan-agency-chip rplan-agency-${s}`}>
            {s === 'done' && <Check size={10} />}
            {s === 'en_route' && <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />}
            {a} · {LABEL[s]}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tracking — shared by the plan panel and the on-screen tracker for everyone concerned
// ---------------------------------------------------------------------------

export function hhmm(iso: string | undefined): string {
  return iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
}

/** Milliseconds since the plan was authorised (0 until then). */
export function elapsedMs(plan: ResponsePlanApproval | undefined, now: number): number {
  if (!plan || plan.status !== 'approved') return 0;
  return Math.max(0, now - Date.parse(plan.decidedAt ?? plan.requestedAt));
}

export function PlanTracker({ plan, exec, routeEta, onReplay }: {
  plan: ResponsePlanApproval;
  exec: ReturnType<typeof execProgress>;
  routeEta?: number;
  onReplay?: () => void;
}) {
  const pct = Math.round((exec.done / Math.max(1, exec.total)) * 100);
  const authorised = plan.status === 'approved' ? plan : undefined;
  return (
    <div className="rplan-tracker">
      <div className="rplan-exec-head">
        <h3 className="panel-title" style={{ margin: 0, fontSize: 12 }}>Plan tracking · {plan.id}</h3>
        <span className={`status-chip ${exec.finished ? 'status-chip-success' : 'status-chip-neutral'}`}>
          {exec.finished ? <><Check size={10} /> All agencies done{routeEta ? ` · ETA ${routeEta}h` : ''}</> : `${exec.done}/${exec.total} agencies done`}
        </span>
      </div>
      <div className="rplan-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <ol className="rplan-timeline">
        <li><Send size={11} /><span><strong>Proposed</strong> by {plan.requestedBy.name}{plan.requestedBy.agency ? ` (${plan.requestedBy.agency})` : ''}</span><time>{hhmm(plan.requestedAt)}</time></li>
        {authorised?.decidedBy && (
          <li className="is-ok"><ShieldCheck size={11} /><span><strong>{plan.selfAuthorised ? 'Authorised' : 'Approved'}</strong> by {authorised.decidedBy.name} ({authorised.decidedBy.role === 'admin' ? 'Admin' : 'Commander'})</span><time>{hhmm(authorised.decidedAt)}</time></li>
        )}
        <li className={exec.finished ? 'is-ok' : ''}><Clock size={11} /><span><strong>{exec.finished ? 'Execution complete' : 'Executing'}</strong> · {plan.routeLabel}{plan.routeVia ? ` · ${plan.routeVia}` : ''}</span></li>
      </ol>
      <AgencyList agencies={plan.agencies} statusMap={exec.status} />
      {exec.finished && onReplay && (
        <div className="rplan-actions">
          <button type="button" className="app-ghost-btn btn-sm" onClick={onReplay}>Replay plan</button>
        </div>
      )}
    </div>
  );
}
