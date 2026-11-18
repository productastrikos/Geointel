import { Radio, Circle } from 'lucide-react';
import type { HazardMode } from '@shared';
import { ROUTES, RISK_LABEL } from './planConfig';

/**
 * The authority's choice of response MODE (helicopter / boat / bus / road …). Defaults to the mode the
 * officer proposed; closed routes cannot be authorised. Used by the on-screen prompt and the plan panel.
 */
export function ModeChoice({ hazard, value, proposedId, onChange }: {
  hazard: HazardMode; value: string; proposedId: string; onChange: (routeId: string) => void;
}) {
  return (
    <div className="mode-choice" role="radiogroup" aria-label="Mode to authorise">
      {ROUTES[hazard].map((r) => {
        const on = value === r.id;
        return (
          <button
            key={r.id} type="button" role="radio" aria-checked={on} disabled={!!r.unavailable}
            className={`mode-choice-row ${on ? 'is-on' : ''}`} onClick={() => onChange(r.id)}
            title={r.unavailable ?? undefined}
          >
            {on ? <Radio size={13} /> : <Circle size={13} />}
            <span className="mode-choice-name">{r.mode}</span>
            <span className="mode-choice-meta">{r.unavailable ? 'Closed' : `${r.etaH} h · ${r.capacity} people · ${RISK_LABEL[r.risk]}`}</span>
            {r.id === proposedId && <span className="mode-choice-tag">Proposed</span>}
          </button>
        );
      })}
    </div>
  );
}
