import { phaseForTick, PHASE_LABEL, type ScenarioPhase } from '../../lib/phase';
import type { HazardMode } from '@shared';

const ORDER: ScenarioPhase[] = ['warning', 'impact', 'peak_response', 'recovery'];

/** Warning > Impact > Peak response > Recovery, current phase highlighted (brief Phase 8b). Reads
 * the same `phaseForTick` the header's own "PHASE: X" badge uses — one phase computation, shown in
 * two places, never two copies that could disagree. */
export function PhaseBar({ hazard, tick }: { hazard: HazardMode; tick: number }) {
  const current = phaseForTick(hazard, tick);
  const currentIndex = ORDER.indexOf(current);
  return (
    <div className="map-phase-bar" role="list" aria-label="Scenario phase">
      {ORDER.map((p, i) => (
        <span
          key={p}
          role="listitem"
          className={`map-phase-seg ${i === currentIndex ? 'is-current' : ''} ${i < currentIndex ? 'is-past' : ''}`}
        >
          {PHASE_LABEL[p]}
        </span>
      ))}
    </div>
  );
}
