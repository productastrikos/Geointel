import type { ResponseCycleCounts } from '@simulation';

export type ResponseCycleStage = keyof ResponseCycleCounts;

const STAGES: { id: ResponseCycleStage; label: string }[] = [
  { id: 'survey', label: 'Survey' },
  { id: 'locate', label: 'Locate' },
  { id: 'decide', label: 'Decide' },
  { id: 'dispatch', label: 'Dispatch' },
  { id: 'shelter', label: 'Shelter' },
  { id: 'sustain', label: 'Sustain' },
  { id: 'review', label: 'Review' },
];

/**
 * Phase 3 sub-item 2 — the Response Cycle bar. Clicking a stage filters the incident list/map to it
 * (see `simulation/areaBrief.ts`'s `responseCycleCounts` doc comment for exactly how each of these 7
 * stages maps onto the real request pipeline — Survey/Locate is a coarse split of "no request raised
 * yet" since the data model doesn't track those two sub-steps separately).
 */
export function ResponseCycleBar({ counts, active, onSelect }: { counts: ResponseCycleCounts | undefined; active: ResponseCycleStage | null; onSelect: (s: ResponseCycleStage | null) => void }) {
  return (
    <div className="response-cycle-bar" role="tablist" aria-label="Response cycle">
      {STAGES.map((s, i) => (
        <button
          key={s.id} type="button" role="tab" aria-selected={active === s.id}
          className={`response-cycle-stage ${active === s.id ? 'is-active' : ''}`}
          onClick={() => onSelect(active === s.id ? null : s.id)}
          title={`${s.label}: ${counts ? counts[s.id] : '—'} incidents have reached this stage during the response`}
        >
          <span className="response-cycle-label">{s.label}</span>
          <span className="response-cycle-count">{counts ? counts[s.id] : '—'}</span>
          {i < STAGES.length - 1 && <span className="response-cycle-arrow">›</span>}
        </button>
      ))}
    </div>
  );
}
