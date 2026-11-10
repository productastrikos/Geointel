import { ChevronLeft, ChevronRight, Pause, Play, X, Presentation } from 'lucide-react';

/**
 * The National Situation Briefing's own control strip (brief §11) — pause/next/previous/exit, shown
 * only once the delegate has explicitly started the briefing (never autoplaying on its own). Sits
 * below the map, independent of whichever map view ('india' or a state) the current step is driving.
 */
export function BriefingBar({
  stepIndex, stepCount, title, isPlaying, onPrev, onNext, onTogglePlay, onExit,
}: {
  stepIndex: number; stepCount: number; title: string; isPlaying: boolean;
  onPrev: () => void; onNext: () => void; onTogglePlay: () => void; onExit: () => void;
}) {
  return (
    <div className="briefing-bar">
      <Presentation size={14} />
      <div className="briefing-bar-title">
        National Situation Briefing <span className="briefing-bar-step">· Step {stepIndex + 1} of {stepCount} · {title}</span>
      </div>
      <div className="briefing-bar-controls">
        <button type="button" className="icon-btn sm" aria-label="Previous step" disabled={stepIndex === 0} onClick={onPrev}>
          <ChevronLeft size={15} />
        </button>
        <button type="button" className="app-control-btn btn-sm" onClick={onTogglePlay}>
          {isPlaying ? <Pause size={13} /> : <Play size={13} />} {isPlaying ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="icon-btn sm" aria-label="Next step" disabled={stepIndex === stepCount - 1} onClick={onNext}>
          <ChevronRight size={15} />
        </button>
        <button type="button" className="app-control-btn btn-sm" onClick={onExit}>
          <X size={13} /> Exit briefing
        </button>
      </div>
    </div>
  );
}
