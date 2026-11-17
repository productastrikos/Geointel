import { useMemo } from 'react';
import { useStore } from '../../store/uiStore';
import { useSimAlerts, useSimTick } from '../../store/simulationStore';
import type { AlertSeverityValue, KpiModule } from '@shared';

const SEVERITY_RANK: Record<AlertSeverityValue, number> = { info: 0, medium: 1, high: 2, critical: 3 };
const SEVERITY_TONE: Record<AlertSeverityValue, 'danger' | 'warning' | 'info' | 'neutral'> = {
  critical: 'danger', high: 'warning', medium: 'info', info: 'neutral',
};
const MAX_SHOWN = 6;

/**
 * "Attention Required" compact list — shows top 6 critical/high alerts as one-line rows.
 * SA page passes no module (sees all); other pages filter to their own module.
 */
export function AttentionBanner({ module }: { module?: KpiModule }) {
  const hazardMode = useStore((s) => s.hazardMode);
  const openAlert = useStore((s) => s.openAlert);
  const openAlertsOverview = useStore((s) => s.openAlertsOverview);
  const allAlerts = useSimAlerts(hazardMode);
  const tick = useSimTick(hazardMode);

  const visible = useMemo(() => {
    return allAlerts
      .filter((a) => a.status !== 'resolved')
      .filter((a) => a.severity === 'critical' || a.severity === 'high')
      .filter((a) => !a.snoozedUntilTick || a.snoozedUntilTick <= tick)
      .filter((a) => !module || a.module === module)
      .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.raisedAtTick - a.raisedAtTick);
  }, [allAlerts, tick, module]);

  if (visible.length === 0) return null;

  const shown = visible.slice(0, MAX_SHOWN);
  const hasMore = visible.length > MAX_SHOWN;
  // Top tone driven by most-severe item
  const topTone = SEVERITY_TONE[shown[0].severity];

  return (
    <div className={`attn-list-banner attn-${topTone}`}>
      <div className="attn-list-head">
        <span className="attn-eyebrow">Attention Required</span>
        <span className="attn-count">{shown.length}</span>
        {hasMore && (
          <button type="button" className="app-control-btn btn-sm" style={{ marginLeft: 'auto' }} onClick={openAlertsOverview}>
            View all {visible.length}
          </button>
        )}
        {!hasMore && (
          <button type="button" className="app-control-btn btn-sm" style={{ marginLeft: 'auto' }} onClick={openAlertsOverview}>
            View all
          </button>
        )}
      </div>
      <div className="attn-list-rows">
        {shown.map((a) => {
          const tone = SEVERITY_TONE[a.severity];
          return (
            <button
              key={a.id}
              type="button"
              className="attn-list-row"
              onClick={() => openAlert(a.id)}
            >
              <span className={`status-chip status-chip-${tone}`}>{a.severity}</span>
              <span className="attn-row-title">{a.title}</span>
              {a.place && <span className="attn-row-place">{a.place}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
