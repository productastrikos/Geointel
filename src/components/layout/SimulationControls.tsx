import { Pause, Play, RotateCcw, Snowflake, Theater, XCircle, LogOut } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useSimControls, useSimTick, useSimAt, useSimIncidents } from '../../store/simulationStore';
import { useSimulationControl, useDemoShowRejectedPath } from '../../api/queries';
import { useCan } from '../../auth/authStore';
import { fmtSimTime } from '../../lib/format';
import { phaseForTick, PHASE_LABEL } from '../../lib/phase';

const SPEEDS: (1 | 10 | 60)[] = [1, 10, 60];
type Phase = 'warning' | 'impact' | 'peak_response' | 'recovery';
const PHASES: { value: Phase; label: string }[] = [
  { value: 'warning', label: 'Warning' }, { value: 'impact', label: 'Impact' },
  { value: 'peak_response', label: 'Peak response' }, { value: 'recovery', label: 'Recovery' },
];
const SEVERITY_RANK: Record<string, number> = { critical: 3, high: 2, medium: 1, low: 0 };

/**
 * The header's scenario clock + phase label are always visible (brief §8). Pause/resume, speed,
 * freeze, Restart at Peak response, Jump to phase and Demo Mode are presenter-only — a live audience
 * never sees playback controls or the raw tick counter, only an operator in presenter mode
 * (`?presenter=1`, Ctrl+Shift+P, remembered per-browser) does.
 */
export function SimulationControls() {
  const hazardMode = useStore((s) => s.hazardMode);
  const { paused, frozen, speed, connected, demoMode } = useSimControls(hazardMode);
  const tick = useSimTick(hazardMode);
  const at = useSimAt(hazardMode);
  const control = useSimulationControl();
  const canControl = useCan('controlSimulation');
  const incidents = useSimIncidents(hazardMode);
  const openIncident = useStore((s) => s.openIncident);
  const pushToast = useStore((s) => s.pushToast);
  const demoRejectedPath = useDemoShowRejectedPath();
  const presenterMode = useStore((s) => s.presenterMode);
  const setPresenterMode = useStore((s) => s.setPresenterMode);

  function send(action: 'pause' | 'resume' | 'freeze' | 'unfreeze' | 'speed' | 'reset', speedArg?: 1 | 10 | 60) {
    control.mutate({ scenarioHazard: hazardMode, action, speed: speedArg });
  }

  function jumpToPhase(phase: Phase) {
    control.mutate({ scenarioHazard: hazardMode, action: 'jumpToPhase', phase });
  }

  function toggleDemoMode() {
    control.mutate({ scenarioHazard: hazardMode, action: 'demoMode', on: !demoMode });
  }

  function showRejectedPath() {
    const target = [...incidents].filter((i) => i.status === 'open').sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity])[0];
    if (!target) {
      pushToast({ tone: 'warning', title: 'No open incident', body: 'Nothing to stage the rejected-request path on yet.' });
      return;
    }
    demoRejectedPath.mutate(
      { scenarioHazard: hazardMode, incidentId: target.id },
      { onSuccess: () => openIncident(target.id) },
    );
  }

  const timeLabel = at ? fmtSimTime(at) : 'D+0 ---- IST';
  const phase = PHASE_LABEL[phaseForTick(hazardMode, tick)];

  return (
    <div className="sim-controls hide-mobile">
      <span className="sim-phase-badge" title="Current exercise phase">PHASE: {phase}</span>
      <span className="sim-badge" title="Exercise clock — scenario time, IST">
        {!connected && <span className="sim-reconnecting">Reconnecting…</span>}
        {connected && <>{presenterMode && <>Tick {tick} · </>}{timeLabel}{demoMode && ' · Demo mode'}</>}
      </span>

      {presenterMode && (
        <button
          className="icon-btn" type="button" aria-label="Exit presenter mode" title="Exit presenter mode"
          onClick={() => setPresenterMode(false)}
        >
          <LogOut size={14} />
        </button>
      )}

      {canControl && presenterMode && (
        <>
          <button
            className="icon-btn" type="button"
            aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
            title={paused ? 'Resume' : 'Pause'}
            onClick={() => send(paused ? 'resume' : 'pause')}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </button>

          <div className="sim-speed-group" role="group" aria-label="Simulation speed">
            {SPEEDS.map((s) => (
              <button
                key={s} type="button"
                className={`sim-speed-btn ${speed === s ? 'is-active' : ''}`}
                onClick={() => send('speed', s)}
              >
                {s}x
              </button>
            ))}
          </div>

          <button
            className={`icon-btn ${frozen ? 'active' : ''}`} type="button"
            aria-label="Freeze for presentation" title="Freeze for presentation"
            onClick={() => send(frozen ? 'unfreeze' : 'freeze')}
          >
            <Snowflake size={14} />
          </button>

          <button className="icon-btn" type="button" aria-label="Restart at Peak response" title="Restart at Peak response" onClick={() => send('reset')}>
            <RotateCcw size={14} />
          </button>

          <button
            className={`icon-btn ${demoMode ? 'active' : ''}`} type="button"
            aria-label="Demo mode" aria-pressed={demoMode}
            title={demoMode ? 'Demo mode on — approvals succeed deterministically' : 'Demo mode off — approvals carry their normal rejection chance'}
            onClick={toggleDemoMode}
          >
            <Theater size={14} />
          </button>

          {demoMode && (
            <button
              className="icon-btn" type="button" aria-label="Show rejected-request path"
              title="Stage a scripted Rejected request plus its alternative on the top incident"
              onClick={showRejectedPath} disabled={demoRejectedPath.isPending}
            >
              <XCircle size={14} />
            </button>
          )}

          <select
            className="app-select sim-phase-select" aria-label="Jump to phase" title="Jump to phase"
            value="" onChange={(e) => { if (e.target.value) jumpToPhase(e.target.value as Phase); }}
          >
            <option value="" disabled>Jump to phase…</option>
            {PHASES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </>
      )}
    </div>
  );
}
