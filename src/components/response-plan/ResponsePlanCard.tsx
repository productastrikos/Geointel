import { useState, useEffect, useRef } from 'react';
import { Check, ChevronRight, Radio, Zap } from 'lucide-react';
import { useScenario } from '../../api/queries';
import { useSimIncidents, useSimTick } from '../../store/simulationStore';
import { fmtSimTimeFromTick } from '../../lib/format';
import type { HazardMode } from '@shared';
import type { ResponseCycleStage } from '../map/ResponseCycleBar';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

type PlanStep = 'idle' | 'survey' | 'locate' | 'decide' | 'executing' | 'done';
type AgencyStatus = 'notified' | 'accepted' | 'en_route' | 'done';

interface RouteOpt {
  id: string;
  mode: string;
  via: string;
  etaH: number;
  capacity: number;
  risk: 'low' | 'medium' | 'high';
  score: number;
  unavailable?: string;
  recommendNote?: string;
}

const ROUTES: Record<HazardMode, RouteOpt[]> = {
  flood: [
    { id: 'heli', mode: 'Helicopter (IAF)', via: 'Direct · Jorhat airbase', etaH: 0.9, capacity: 15, risk: 'low', score: 91 },
    { id: 'boat', mode: 'Rescue boat (NDRF)', via: 'Brahmaputra tributary network', etaH: 1.8, capacity: 40, risk: 'low', score: 88 },
    { id: 'road', mode: 'Road convoy', via: 'NH-15 → Pasighat bypass', etaH: 3.2, capacity: 120, risk: 'medium', score: 62 },
  ],
  landslide: [
    { id: 'heli', mode: 'Helicopter (IAF)', via: 'Direct · Tezpur airbase', etaH: 1.2, capacity: 12, risk: 'medium', score: 84, recommendNote: 'Cloud ceiling ≥ 1200 ft — flyable' },
    { id: 'detour', mode: 'Road detour (BRO)', via: 'NH-13 alt via Tenga', etaH: 5.1, capacity: 80, risk: 'medium', score: 70 },
    { id: 'foot', mode: 'Foot + BRO team', via: 'Trail via ridge path', etaH: 8.0, capacity: 20, risk: 'high', score: 38 },
  ],
  seismic: [
    { id: 'heli', mode: 'Helicopter + USAR', via: 'Direct · Lilabari airbase', etaH: 0.8, capacity: 14, risk: 'low', score: 94 },
    { id: 'road', mode: 'Road convoy (NDRF)', via: 'NH-415 → Naharlagun', etaH: 2.4, capacity: 60, risk: 'medium', score: 78 },
    { id: 'road2', mode: 'State road (SDRF)', via: 'SH-2 → Itanagar', etaH: 3.1, capacity: 40, risk: 'medium', score: 65 },
  ],
  cyclone: [
    { id: 'bus2', mode: 'Bus + NDRF escort', via: 'SH-6 → Khambhalia', etaH: 2.8, capacity: 150, risk: 'low', score: 85 },
    { id: 'road', mode: 'Road evacuation bus', via: 'NH-51 → Jamnagar', etaH: 2.2, capacity: 200, risk: 'medium', score: 72, unavailable: 'NH-51 blocked km 42 — detour +1.4h' },
    { id: 'cg', mode: 'Coast Guard vessel', via: 'Sea route · Okha port', etaH: 3.5, capacity: 120, risk: 'medium', score: 69 },
  ],
};

const AGENCIES: Record<HazardMode, string[]> = {
  flood:     ['NDRF', 'IAF', 'State SDRF', 'Health Dept', 'District Admin'],
  landslide: ['NDRF', 'IAF', 'BRO', 'Health Dept', 'District Admin'],
  seismic:   ['NDRF', 'IAF', 'SDRF', 'Health Dept', 'District Admin'],
  cyclone:   ['NDRF', 'IAF', 'Coast Guard', 'Health Dept', 'District Admin'],
};

const FALLBACK_TRIGGER: Record<HazardMode, string> = {
  flood:     'River at Pasighat exceeded danger mark',
  cyclone:   'Landfall imminent · Dwarka coastal belt',
  landslide: 'NH-13 blocked · Kameng valley slide',
  seismic:   'M6.2 · Itanagar-Naharlagun zone',
};

const WHY: Record<string, string> = {
  heli:   'Fastest ETA · direct route · airbase on standby',
  boat:   'High capacity · safest in inundated terrain',
  road:   'Maximum capacity · recommended if road open',
  detour: 'BRO crew already deployed · road access confirmed',
  bus2:   'Only clear route · NDRF escort secured',
  road2:  'State road open · SDRF pre-positioned',
  foot:   'Last resort · extreme terrain conditions',
  cg:     'Coastal assets on standby · port accessible',
};

const STEP_LABELS: PlanStep[] = ['survey', 'locate', 'decide', 'executing', 'done'];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface ResponsePlanCardProps {
  hazard: HazardMode;
  mode: 'live' | 'log';
  onStageChange?: (stage: ResponseCycleStage | null) => void;
}

export function ResponsePlanCard({ hazard, mode, onStageChange }: ResponsePlanCardProps) {
  const scenario = useScenario();
  const liveIncidents = useSimIncidents(hazard);
  const tick = useSimTick(hazard);

  const routes = ROUTES[hazard];
  const recRoute = routes.reduce((best, r) => (!r.unavailable && r.score > best.score ? r : best), routes[0]);
  const agencies = AGENCIES[hazard];

  const [step, setStep] = useState<PlanStep>(mode === 'log' ? 'done' : 'idle');
  const [triggerLabel, setTriggerLabel] = useState('');
  const [selectedId, setSelectedId] = useState(recRoute.id);
  const [agencyStatus, setAgencyStatus] = useState<Record<string, AgencyStatus>>({});
  const [doneCount, setDoneCount] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  function clearTimers() { timers.current.forEach(clearTimeout); timers.current = []; }

  // Auto-trigger on mount for live mode
  useEffect(() => {
    if (mode !== 'live') return;
    const worstIncident = liveIncidents
      .filter((i) => i.status === 'open')
      .sort((a, b) => (b.severity === 'critical' ? 1 : 0) - (a.severity === 'critical' ? 1 : 0))[0];
    const label = worstIncident
      ? `${worstIncident.typeLabel} · ${worstIncident.location.placeName}`
      : FALLBACK_TRIGGER[hazard];
    setTriggerLabel(label);
    setStep('survey');
    const t1 = setTimeout(() => setStep('locate'), 1500);
    const t2 = setTimeout(() => setStep('decide'), 3000);
    timers.current.push(t1, t2);
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hazard, mode]);

  function replay() {
    clearTimers();
    setStep('survey');
    setSelectedId(recRoute.id);
    setAgencyStatus({});
    setDoneCount(0);
    const t1 = setTimeout(() => setStep('locate'), 1500);
    const t2 = setTimeout(() => setStep('decide'), 3000);
    timers.current.push(t1, t2);
  }

  function approve() {
    setStep('executing');
    onStageChange?.('dispatch');
    const initStatus: Record<string, AgencyStatus> = {};
    agencies.forEach((a) => { initStatus[a] = 'notified'; });
    setAgencyStatus(initStatus);

    agencies.forEach((a, i) => {
      const base = i * 600;
      const t1 = setTimeout(() => setAgencyStatus((prev) => ({ ...prev, [a]: 'accepted' })), 1500 + base);
      const t2 = setTimeout(() => setAgencyStatus((prev) => ({ ...prev, [a]: 'en_route' })), 3000 + base);
      const t3 = setTimeout(() => {
        setAgencyStatus((prev) => ({ ...prev, [a]: 'done' }));
        setDoneCount((n) => n + 1);
      }, 5000 + base);
      timers.current.push(t1, t2, t3);
    });

    const finalT = setTimeout(() => {
      setStep('done');
      onStageChange?.('shelter');
    }, 5000 + agencies.length * 600 + 1000);
    timers.current.push(finalT);
  }

  // Nearest shelter with headroom
  const nearestShelter = scenario.settlements
    .filter((s) => (s.kind === 'shelter' || s.kind === 'school-shelter') && (s.occupancy ?? 100) < 90)
    .sort((a, b) => (a.occupancy ?? 50) - (b.occupancy ?? 50))[0];
  const availableTeam = scenario.ndrfTeams.find((t) => t.status === 'Assigned' || t.status === 'En-route');

  if (step === 'done' && mode !== 'log') {
    const done = Object.values(agencyStatus).filter((s) => s === 'done').length;
    const sel = routes.find((r) => r.id === selectedId) ?? recRoute;
    return (
      <div className="astk-panel">
        <div className="rplan-done-bar">
          <span className="status-chip status-chip-success"><Check size={10} /> Response under way</span>
          <span className="rplan-done-label">ETA {sel.etaH}h · {done}/{agencies.length} agencies done</span>
          <button type="button" className="app-ghost-btn btn-sm" onClick={replay}>Replay plan</button>
        </div>
      </div>
    );
  }

  if (mode === 'log') {
    const doneStatus: Record<string, AgencyStatus> = {};
    agencies.forEach((a) => { doneStatus[a] = 'done'; });
    return (
      <div className="astk-panel">
        <div className="rplan-card">
          <div className="panel-head" style={{ padding: 0, marginBottom: 4 }}>
            <div>
              <div className="astk-eyebrow">AI-assisted · Estimate</div>
              <h3 className="panel-title" style={{ marginBottom: 0 }}>AI-Assisted Response Plan · Executed {fmtSimTimeFromTick(tick)}</h3>
            </div>
            <span className="status-chip status-chip-success">{agencies.length} agencies deployed</span>
          </div>
          <RouteRow route={recRoute} selected isRecommended />
          <AgencyList agencies={agencies} statusMap={doneStatus} />
        </div>
      </div>
    );
  }

  if (step === 'idle') return null;

  const currentStepIdx = STEP_LABELS.indexOf(step);

  return (
    <div className="astk-panel">
      <div className="rplan-card">
        <div className="panel-head" style={{ padding: 0, marginBottom: 4 }}>
          <div>
            <div className="astk-eyebrow">AI-assisted · Estimate</div>
            <h3 className="panel-title" style={{ marginBottom: 0 }}>Response Plan</h3>
          </div>
          <div className="rplan-steps-breadcrumb">
            {(['Survey', 'Locate', 'Decide', 'Execute'] as const).map((s, i) => (
              <span key={s} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                {i > 0 && <ChevronRight size={10} />}
                <span className={currentStepIdx > i ? 'is-done' : currentStepIdx === i ? 'is-active' : ''}>{s}</span>
              </span>
            ))}
          </div>
        </div>

        {triggerLabel && (
          <div className="rplan-trigger-bar">
            <Zap size={13} style={{ color: 'var(--app-danger)', flexShrink: 0 }} />
            <span className="rplan-trigger-label">{triggerLabel}</span>
            <span style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>{fmtSimTimeFromTick(tick)}</span>
          </div>
        )}

        {(step === 'survey' || step === 'locate') && (
          <div className="rplan-step-row">
            <div className="rplan-spinner" />
            <span style={{ color: 'var(--app-text-muted)' }}>
              {step === 'survey' ? 'Scanning incident data…' : 'Triangulating affected locations…'}
            </span>
          </div>
        )}

        {(step === 'decide' || step === 'executing') && (
          <>
            <div className="rplan-routes">
              {routes.map((r) => (
                <RouteRow
                  key={r.id}
                  route={r}
                  selected={selectedId === r.id}
                  isRecommended={r.id === recRoute.id}
                  onSelect={step === 'decide' ? () => setSelectedId(r.id) : undefined}
                />
              ))}
            </div>

            {step === 'decide' && (() => {
              const sel = routes.find((r) => r.id === selectedId) ?? recRoute;
              const why = sel.recommendNote ?? WHY[sel.id] ?? 'Best overall score';
              return (
                <div className="rplan-why">
                  <strong>Why:</strong> {why}
                </div>
              );
            })()}

            <div className="rplan-also">
              {availableTeam && (
                <span>Team: <strong>{availableTeam.battalion}</strong> · {availableTeam.strength} personnel · {availableTeam.specialisation}</span>
              )}
              {nearestShelter && (
                <span>Open shelter: <strong>{nearestShelter.name}</strong> · {nearestShelter.occupancy ?? 0}% occupied</span>
              )}
            </div>

            {step === 'decide' && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="app-primary-btn btn-sm" onClick={approve}>
                  <Check size={11} /> Approve &amp; execute
                </button>
              </div>
            )}

            {step === 'executing' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 2 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>AI-Assisted Response Plan</span>
                  <span className="status-chip status-chip-neutral">{doneCount}/{agencies.length} done</span>
                </div>
                <AgencyList agencies={agencies} statusMap={agencyStatus} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function RouteRow({ route, selected, isRecommended, onSelect }: {
  route: RouteOpt;
  selected: boolean;
  isRecommended: boolean;
  onSelect?: () => void;
}) {
  const cls = [
    'rplan-route-row',
    selected ? 'is-selected' : '',
    route.unavailable ? 'is-unavailable' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={cls} onClick={!route.unavailable ? onSelect : undefined} role={onSelect && !route.unavailable ? 'button' : undefined} tabIndex={onSelect && !route.unavailable ? 0 : undefined}>
      {selected && !route.unavailable && <Radio size={13} style={{ color: 'var(--app-accent)', flexShrink: 0 }} />}
      {(!selected || route.unavailable) && <span style={{ width: 13 }} />}
      <span className="rplan-route-mode">{route.mode}</span>
      <span className="rplan-route-via">{route.via}</span>
      <span className="rplan-route-eta">{route.etaH}h ETA</span>
      <span className="rplan-route-cap">cap. {route.capacity}</span>
      {route.unavailable ? (
        <span className="rplan-risk-chip rplan-risk-high">{route.unavailable}</span>
      ) : (
        <span className={`rplan-risk-chip rplan-risk-${route.risk}`}>{route.risk}</span>
      )}
      {isRecommended && !route.unavailable && (
        <span className="rplan-rec-chip">★ Recommended</span>
      )}
    </div>
  );
}

function AgencyList({ agencies, statusMap }: { agencies: string[]; statusMap: Record<string, AgencyStatus> }) {
  const STATUS_LABEL: Record<AgencyStatus, string> = {
    notified: 'Notified', accepted: 'Accepted', en_route: 'En route', done: 'Done',
  };
  return (
    <div className="rplan-agency-list">
      {agencies.map((a) => {
        const s = statusMap[a] ?? 'notified';
        return (
          <div key={a} className={`rplan-agency-chip rplan-agency-${s}`}>
            {s === 'done' && <Check size={10} />}
            {s === 'en_route' && <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />}
            {a} · {STATUS_LABEL[s]}
          </div>
        );
      })}
    </div>
  );
}
