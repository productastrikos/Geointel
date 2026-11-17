import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useSimAlerts, useSimTick } from '../../store/simulationStore';
import { useSnoozeAlert } from '../../api/queries';
import type { AlertRecord, AlertSeverityValue, KpiModule } from '@shared';

const SEVERITY_RANK: Record<AlertSeverityValue, number> = { info: 0, medium: 1, high: 2, critical: 3 };
const SEVERITY_TONE: Record<AlertSeverityValue, 'danger' | 'warning' | 'info' | 'neutral'> = {
  critical: 'danger', high: 'warning', medium: 'info', info: 'neutral',
};
const MAX_SHOWN = 5;
const ROTATE_MS = 5000;

/** Single rotating banner — top 5 by severity, auto-advances every 5 s. */
export function AttentionBanner({ module }: { module?: KpiModule }) {
  const hazardMode = useStore((s) => s.hazardMode);
  const openAlert = useStore((s) => s.openAlert);
  const openAlertsOverview = useStore((s) => s.openAlertsOverview);
  const allAlerts = useSimAlerts(hazardMode);
  const tick = useSimTick(hazardMode);
  const snooze = useSnoozeAlert();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const visible = useMemo(() => {
    return allAlerts
      .filter((a) => a.status !== 'resolved')
      .filter((a) => a.severity === 'critical' || a.severity === 'high')
      .filter((a) => !a.snoozedUntilTick || a.snoozedUntilTick <= tick)
      .filter((a) => !module || a.module === module)
      .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.raisedAtTick - a.raisedAtTick)
      .slice(0, MAX_SHOWN);
  }, [allAlerts, tick, module]);

  useEffect(() => { if (index >= visible.length) setIndex(0); }, [visible.length, index]);

  useEffect(() => {
    if (paused || visible.length <= 1) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % visible.length), ROTATE_MS);
    return () => clearInterval(timer);
  }, [paused, visible.length]);

  if (visible.length === 0) return null;
  const current: AlertRecord = visible[index];
  const tone = SEVERITY_TONE[current.severity];

  function go(delta: number) {
    setIndex((i) => (i + delta + visible.length) % visible.length);
  }

  return (
    <div className={`attn-banner attn-${tone}`} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <button type="button" className="attn-main" onClick={() => openAlert(current.id)}>
        <div className="attn-head">
          <span className="attn-eyebrow">Attention Required</span>
          <span className={`status-chip status-chip-${tone}`}>{current.severity}</span>
        </div>
        <div className="attn-title">{current.title}</div>
        <div className="attn-summary">
          {current.place ? <>{current.place} · </> : null}{current.summary}
        </div>
      </button>
      <div className="attn-controls">
        {visible.length > 1 && (
          <>
            <button type="button" className="icon-btn sm" aria-label="Previous" onClick={() => go(-1)}><ChevronLeft size={14} /></button>
            <span className="attn-pager">{index + 1} / {visible.length}</span>
            <button type="button" className="icon-btn sm" aria-label="Next" onClick={() => go(1)}><ChevronRight size={14} /></button>
          </>
        )}
        <button type="button" className="app-control-btn btn-sm" onClick={openAlertsOverview}>View All</button>
        <button type="button" className="icon-btn sm" aria-label="Dismiss 15 min"
          onClick={() => snooze.mutate({ scenarioHazard: hazardMode, alertId: current.id })}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
