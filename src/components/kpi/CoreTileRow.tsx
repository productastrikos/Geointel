import type { CoreTile, TileStatus } from '@simulation';
import { RagLabel } from '../ui/Primitives';
import { useStore } from '../../store/uiStore';

const STATUS_RAG: Record<TileStatus, 'normal' | 'warning' | 'critical'> = {
  green: 'normal', amber: 'warning', red: 'critical',
};
const STATUS_LABEL: Record<TileStatus, string> = { green: 'Green', amber: 'Amber', red: 'Red' };

function TrendMark({ trend }: { trend?: CoreTile['trend'] }) {
  if (!trend || trend.direction === 'flat' || trend.pct < 1) return <span className="core-tile-trend is-flat">No change</span>;
  return (
    <span className={`core-tile-trend ${trend.direction === 'up' ? 'is-up' : 'is-down'}`}>
      {trend.direction === 'up' ? '▲' : '▼'} {trend.pct}%
    </span>
  );
}

/**
 * The 5 Core tiles, same order/position on every hazard page (KPI rebuild Stage 1) — each one shows
 * value, Green/Amber/Red (never a 0-100 score), a one-line reason, and a trend badge. All four
 * fields come straight off `deriveCoreTiles` (simulation/coreTiles.ts); this component only renders
 * them, never recomputes a status of its own.
 */
export function CoreTileRow({ tiles }: { tiles: CoreTile[] }) {
  const openTile = useStore((s) => s.openTile);
  return (
    <div className="kpi-row core-tile-row">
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
        </div>
      ))}
    </div>
  );
}
