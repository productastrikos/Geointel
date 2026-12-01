import { ChevronRight } from 'lucide-react';
import type { CoreTile, TileStatus } from '@simulation';
import { RagLabel } from '../ui/Primitives';
import { useStore } from '../../store/uiStore';

const STATUS_RAG: Record<TileStatus, 'normal' | 'warning' | 'critical' | 'neutral'> = {
  green: 'normal', amber: 'warning', red: 'critical', neutral: 'neutral',
};
const STATUS_LABEL: Record<TileStatus, string> = { green: 'Green', amber: 'Amber', red: 'Red', neutral: 'No data' };

/** Compares against the value exactly 1 hour of sim time ago (follow-up fix §4) — `trend` is
 * `undefined` whenever that comparison isn't possible yet (run under an hour old, or this tile has
 * no data to compare), shown as a plain dash rather than the misleading "No change" a real Steady
 * reading gets. */
function TrendMark({ trend }: { trend?: CoreTile['trend'] }) {
  if (!trend) return <span className="core-tile-trend is-flat">—</span>;
  if (trend.direction === 'flat') return <span className="core-tile-trend is-flat">Steady</span>;
  return (
    <span className={`core-tile-trend ${trend.direction === 'up' ? 'is-up' : 'is-down'}`} title="vs. 1 hour of sim time ago">
      {trend.direction === 'up' ? '▲ Up' : '▼ Down'} {trend.pct}%
    </span>
  );
}

/**
 * The 5 Core tiles, same order/position on every hazard page (KPI rebuild Stage 1) — each one shows
 * value, Green/Amber/Red (never a 0-100 score), a one-line reason, and a trend badge. All four
 * fields come straight off `deriveCoreTiles` (simulation/coreTiles.ts); this component only renders
 * them, never recomputes a status of its own.
 */
export function CoreTileRow({ tiles, className = '' }: { tiles: CoreTile[]; className?: string }) {
  const openTile = useStore((s) => s.openTile);
  return (
    <div className={`kpi-row kpi-6 core-tile-row ${className}`}>
      {tiles.map((t) => (
        <div
          key={t.id} className={`kpi-card core-tile core-tile-${t.status} is-clickable`} role="button" tabIndex={0}
          onClick={() => openTile({ kind: t.drillDownKind, label: t.label })}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') openTile({ kind: t.drillDownKind, label: t.label }); }}
        >
          <div className="kpi-top">
            <span className="kpi-label">{t.label}</span>
            <TrendMark trend={t.trend} />
          </div>
          <div className="kpi-value-row">
            <div className="kpi-value astk-numeric core-tile-value">{t.value}</div>
          </div>
          {t.sub && <div className="core-tile-sub">{t.sub}</div>}
          <div className="core-tile-foot">
            <RagLabel rag={STATUS_RAG[t.status]} text={STATUS_LABEL[t.status]} />
            <span className="core-tile-reason">{t.reason}</span>
          </div>
          <div className="kpi-foot">
            <span className="kpi-more">View details <ChevronRight size={12} /></span>
          </div>
        </div>
      ))}
    </div>
  );
}
