import { ChevronLeft, ChevronRight, History, RotateCcw } from 'lucide-react';
import { useAfterActionReplay, type ReplayEvent } from '../../api/queries';
import { eventLabel, eventCategory, isTimelineEvent, type EventCategory } from '../../lib/eventLabels';
import { fmtDateTimeIST } from '../../lib/format';
import type { HazardMode } from '@shared';

const CATEGORY_TONE: Record<EventCategory, string> = {
  reported: 'var(--app-info)', impact: 'var(--app-danger)', access: 'var(--app-warning)',
  assistance: 'var(--app-accent)', response: 'var(--app-success)', update: 'var(--app-text-faint)',
};

/**
 * The map-based incident timeline (brief §9) — a compact, scrubbable history strip under the
 * situational map, built only from the simulation engine's own real event log (the same
 * `/after-action/replay` data the After-Action module already uses — no second event source, no
 * invented timestamps). `at` is already the simulated IST clock the engine computes from `tick`
 * (`istAt(tick)` in `simulation/rules.ts`), so it reads correctly regardless of playback speed or a
 * phase jump — a jump just means consecutive events here are further apart in simulated time, which is
 * exactly what should show.
 *
 * Fully controlled by the parent via `focusedEvent`/`onFocusEvent` — this component holds no index
 * state of its own — so the map (which needs to pan/zoom/highlight to the same event) and the strip
 * always agree on what's selected. `focusedEvent == null` means "live": the strip follows the most
 * recent recorded event and the map stays on its normal scenario view; scrubbing (a dot, Prev/Next)
 * hands the parent a specific event, and "Return to live" hands back `null`.
 */
export function MapIncidentTimeline({
  hazard, focusedEvent, onFocusEvent,
}: {
  hazard: HazardMode;
  focusedEvent?: ReplayEvent | null;
  onFocusEvent?: (e: ReplayEvent | null) => void;
}) {
  const { data, isLoading } = useAfterActionReplay(hazard);
  const events = (data?.events ?? []).filter(isTimelineEvent);

  if (isLoading) return null;
  if (events.length === 0) {
    return (
      <div className="map-timeline">
        <div className="map-timeline-head">
          <History size={13} /> Incident timeline <span className="status-chip status-chip-neutral">SIMULATED</span>
        </div>
        <div className="map-timeline-empty">No recorded events yet for this scenario.</div>
      </div>
    );
  }

  const liveIndex = events.length - 1;
  const focusedIndex = focusedEvent ? events.indexOf(focusedEvent) : -1;
  const isLive = focusedIndex < 0;
  const clamped = isLive ? liveIndex : focusedIndex;
  const current: ReplayEvent = events[clamped];

  function select(i: number) {
    onFocusEvent?.(events[Math.max(0, Math.min(events.length - 1, i))]);
  }
  function returnToLive() {
    onFocusEvent?.(null);
  }

  return (
    <div className="map-timeline">
      <div className="map-timeline-head">
        <History size={13} /> Incident timeline <span className="status-chip status-chip-neutral">SIMULATED</span>
        {!isLive && (
          <button type="button" className="map-timeline-live-btn" onClick={returnToLive}>
            <RotateCcw size={11} /> Return to live
          </button>
        )}
        <span className="map-timeline-count">{clamped + 1} of {events.length} recorded events{isLive ? ' · showing latest' : ''}</span>
      </div>
      <div className="map-timeline-detail">
        <button type="button" className="icon-btn sm" aria-label="Previous event" disabled={clamped === 0} onClick={() => select(clamped - 1)}>
          <ChevronLeft size={15} />
        </button>
        <div className="map-timeline-current">
          <span className="map-timeline-dot" style={{ background: CATEGORY_TONE[eventCategory(current)] }} />
          <div>
            <div className="map-timeline-label">{eventLabel(current)}</div>
            <div className="map-timeline-time">{fmtDateTimeIST(current.at)} · tick {current.tick}</div>
          </div>
        </div>
        <button type="button" className="icon-btn sm" aria-label="Next event" disabled={clamped === events.length - 1} onClick={() => select(clamped + 1)}>
          <ChevronRight size={15} />
        </button>
      </div>
      <div className="map-timeline-track">
        {events.map((e, i) => (
          <button
            key={`${e.kind}-${e.tick}-${i}`}
            type="button"
            title={`${eventLabel(e)} — ${fmtDateTimeIST(e.at)}`}
            className={`map-timeline-tick ${i === clamped ? 'is-current' : ''}`}
            style={{ '--tick-color': CATEGORY_TONE[eventCategory(e)] } as React.CSSProperties}
            onClick={() => select(i)}
          />
        ))}
      </div>
    </div>
  );
}
