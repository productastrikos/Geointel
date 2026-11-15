import { X } from 'lucide-react';
import { ResponseProgressBar } from '../incidents/ResponseProgressBar';
import { incidentAdvisory, responseStages } from '../../lib/incidentAdvisory';
import type { IncidentRecord, AssistanceRequest } from '@shared';

const SEVERITY_RANK: Record<string, number> = { critical: 3, high: 2, medium: 1, low: 0 };

/**
 * The short map-overlay card the briefing shows at each step (brief §11): what the step is looking at,
 * and — for a state step — that state's own most severe open incident with its real response
 * progression and recommended action, reusing the same `ResponseProgressBar`/`incidentAdvisory` the
 * incident drawer already shows rather than a second, bespoke "briefing view" of the same data.
 * Positioned top-left (see `.briefing-step-card` in theme.css) so it never sits over the top-right
 * layer-control panel or the Assets panel — both float in that same corner on every hazard map.
 */
export function BriefingStepCard({
  title, summary, liveIncidents, liveAssistanceRequests, onClose,
}: {
  title: string;
  summary: string;
  liveIncidents?: IncidentRecord[];
  liveAssistanceRequests?: AssistanceRequest[];
  onClose?: () => void;
}) {
  const incident = (liveIncidents ?? [])
    .filter((i) => i.status === 'open')
    .sort((a, b) => (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0))[0];
  const linked = incident ? (liveAssistanceRequests ?? []).filter((r) => r.incidentId === incident.id) : [];

  return (
    <div className="map-float briefing-step-card">
      {onClose && (
        <button type="button" className="icon-btn sm briefing-step-close" aria-label="Dismiss briefing card" onClick={onClose}>
          <X size={13} />
        </button>
      )}
      <div className="briefing-step-title">{title}</div>
      <div className="briefing-step-summary">{summary}</div>
      {incident && (
        <>
          <div className="briefing-step-incident">{incident.typeLabel} · {incident.location.placeName}</div>
          <ResponseProgressBar stages={responseStages(incident, linked)} />
          <div className="briefing-step-advisory">{incidentAdvisory(incident).recommendedAction}</div>
        </>
      )}
    </div>
  );
}
