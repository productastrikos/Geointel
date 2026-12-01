import { AlertTriangle, Zap, Ban, Send, LifeBuoy, Info, Radio } from 'lucide-react';
import type { ReplayEvent } from '../../api/queries';
import { useSimFeed } from '../../store/simulationStore';
import { feedLabel, eventCategory, type EventCategory } from '../../lib/eventLabels';
import { fmtSimTimeFromTick } from '../../lib/format';
import type { HazardMode } from '@shared';

const CATEGORY_ICON: Record<EventCategory, typeof AlertTriangle> = {
  reported: AlertTriangle, impact: Zap, access: Ban, assistance: Send, response: LifeBuoy, update: Info,
};
const CATEGORY_TONE: Record<EventCategory, string> = {
  reported: 'var(--app-info)', impact: 'var(--app-danger)', access: 'var(--app-warning)',
  assistance: 'var(--app-accent)', response: 'var(--app-success)', update: 'var(--app-text-faint)',
};

/**
 * "What is happening" — a plain chronological feed of the real key events recorded this run (brief
 * Phase 8b), most recent first, each with an icon for its category. Shares the exact same event log
 * and the exact same `onFocusEvent` callback `MapIncidentTimeline` already uses, so clicking a row
 * here pans/zooms the map the same way clicking a dot on that strip does — one focus mechanism, not
 * two that could disagree. Limited to the real recorded kinds this engine actually emits (see
 * `eventLabels.ts`'s own comment on what's deliberately left out as internal scheduling noise) —
 * two of the brief's own example icons, "shelter full" and "camera alert", have no real recorded
 * event kind behind them yet in this build, so they're not shown rather than invented.
 */
export function WhatIsHappeningPanel({
  hazard, onFocusEvent, limit = 8,
}: { hazard: HazardMode; onFocusEvent?: (e: ReplayEvent) => void; limit?: number }) {
  // Fed straight off the engine's per-second WebSocket ticks (see simulationStore's `feed`) — so it moves
  // by itself, with no polling of the full event log.
  const feed = useSimFeed(hazard);
  const events = feed.slice(-limit).reverse();

  return (
    <div className="map-whatshappening">
      <div className="map-timeline-head">
        <Radio size={13} /> What is happening
      </div>
      {events.length === 0 ? (
        <div className="map-timeline-empty">Waiting for the next update from the field…</div>
      ) : (
        <ul className="list-plain">
          {events.map((e, i) => {
            const cat = eventCategory(e);
            const Icon = CATEGORY_ICON[cat];
            return (
              <li key={`${e.kind}-${e.tick}-${i}`}>
                <button type="button" className="whatshappening-row" onClick={() => onFocusEvent?.(e)}>
                  <span className="whatshappening-icon" style={{ color: CATEGORY_TONE[cat] }}><Icon size={13} /></span>
                  <span className="whatshappening-label">{feedLabel(e)}</span>
                  <span className="whatshappening-time">{fmtSimTimeFromTick(e.tick)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
