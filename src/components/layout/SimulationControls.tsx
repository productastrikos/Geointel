import { Pause, Play, RotateCcw, Snowflake } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useSimControls, useSimTick, useSimAt } from '../../store/simulationStore';
import { useSimulationControl } from '../../api/queries';
import { useCan } from '../../auth/authStore';

const SPEEDS: (1 | 10 | 60)[] = [1, 10, 60];
type Phase = 'warning' | 'impact' | 'peak_response' | 'recovery';
const PHASES: { value: Phase; label: string }[] = [
  { value: 'warning', label: 'Warning' }, { value: 'impact', label: 'Impact' },
  { value: 'peak_response', label: 'Peak response' }, { value: 'recovery', label: 'Recovery' },
];

/** Header controls: pause/resume, speed, freeze-for-presentation, reset — plus the "Simulation · Tick N · time" badge. */
export function SimulationControls() {
  const hazardMode = useStore((s) => s.hazardMode);
  const { paused, frozen, speed, connected } = useSimControls(hazardMode);
  const tick = useSimTick(hazardMode);
  const at = useSimAt(hazardMode);
  const control = useSimulationControl();
  const canControl = useCan('controlSimulation');

  function send(action: 'pause' | 'resume' | 'freeze' | 'unfreeze' | 'speed' | 'reset', speedArg?: 1 | 10 | 60) {
    control.mutate({ scenarioHazard: hazardMode, action, speed: speedArg });
  }

  function jumpToPhase(phase: Phase) {
    control.mutate({ scenarioHazard: hazardMode, action: 'jumpToPhase', phase });
  }

  const timeLabel = at ? new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--:--:--';

  return (
    <div className="sim-controls hide-mobile">
      <span className="sim-badge" title="All figures on this screen are simulated for demonstration">
        {!connected && <span className="sim-reconnecting">Reconnecting…</span>}
        {connected && <>Simulation · Tick {tick} · {timeLabel}</>}
      </span>

      {canControl && (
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

          <button className="icon-btn" type="button" aria-label="Reset scenario" title="Reset scenario" onClick={() => send('reset')}>
            <RotateCcw size={14} />
          </button>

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
