import { Check } from 'lucide-react';
import type { ResponseStage } from '../../lib/incidentAdvisory';

/**
 * The response progression strip (brief §8): Disaster Reported → Impact Assessed → Assistance
 * Recommended → Response Requested → Assistance Approved → Team Mobilised → Rescue/Relief Activity →
 * Situation Updated. Every stage's `reached` flag already comes from real records (`responseStages()`
 * in `src/lib/incidentAdvisory.ts`) — this component only renders what it's given, so it can never
 * claim a stage ahead of the data.
 */
export function ResponseProgressBar({ stages }: { stages: ResponseStage[] }) {
  return (
    <div className="response-progress">
      {stages.map((s, i) => (
        <div key={s.key} className={`response-progress-step ${s.reached ? 'is-reached' : ''}`}>
          <span className="response-progress-dot">{s.reached ? <Check size={10} /> : i + 1}</span>
          <span className="response-progress-label">{s.label}</span>
          {i < stages.length - 1 && <span className="response-progress-connector" />}
        </div>
      ))}
    </div>
  );
}
