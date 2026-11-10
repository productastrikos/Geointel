import { RotateCcw } from 'lucide-react';
import type { EventMapTarget } from '../../lib/eventLocation';

/** Short label card shown on the map while the incident timeline has panned/zoomed to a selected
 * event (brief: "open its short label card on the map"). The "Return to live" button is the one
 * documented way back to the normal, non-pinned view and current tick. */
export function EventFocusCard({ target, onReturnToLive }: { target: EventMapTarget; onReturnToLive: () => void }) {
  return (
    <div className="map-float map-event-card">
      <div className="map-event-card-label">{target.label}</div>
      <div className="map-event-card-detail">{target.detail}</div>
      <span className="status-chip status-chip-neutral" style={{ marginTop: 4 }}>SIMULATED</span>
      <button type="button" className="app-control-btn btn-sm" style={{ marginTop: 8 }} onClick={onReturnToLive}>
        <RotateCcw size={12} /> Return to live
      </button>
    </div>
  );
}
