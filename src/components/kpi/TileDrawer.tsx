import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useTileDrillDown } from '../../api/queries';
import type { TileStatus, DrillDownSection } from '@simulation';

const STATUS_ROW_CLASS: Record<TileStatus, string> = {
  green: 'row-ok', amber: 'row-warn', red: 'row-urgent', neutral: '',
};

function DrillDownTable({ section }: { section: DrillDownSection }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div className="sub-h">{section.heading}</div>
      {section.rows.length === 0 ? (
        <div className="app-empty" style={{ fontSize: 12, color: 'var(--app-text-faint)' }}>{section.emptyText}</div>
      ) : (
        // Fix Round F item 4 — this table had no horizontal-scroll wrapper, so a wide section (e.g.
        // Shelter Occupancy's 7 columns) genuinely got squeezed/cut off in the narrow fixed-width
        // drawer instead of scrolling. `.table-wrap` (already used by every other scrollable table in
        // this app, e.g. the KPI drawer's own records table) provides `overflow-x:auto`.
        <div className="table-wrap">
          <table className="app-table compact">
            <thead>
              <tr>{section.columns.map((c) => <th key={c}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {section.rows.map((r, i) => (
                <tr key={i} className={r.status ? STATUS_ROW_CLASS[r.status] : undefined}>
                  {r.cells.map((cell, j) => <td key={j}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * A Core/hazard tile's drill-down (KPI rebuild Stage 3) — every tile is clickable and opens this
 * panel, which renders only real, live sections dispatched off the tile's own `drillDownKind`
 * (simulation/drillDowns.ts); never a placeholder, and every section states an explicit "none at
 * this phase" line instead of ever showing an empty table.
 */
export function TileDrawer() {
  const hazardMode = useStore((s) => s.hazardMode);
  const tileOpen = useStore((s) => s.tileOpen);
  const closeTile = useStore((s) => s.closeTile);
  const { data: content } = useTileDrillDown(hazardMode, tileOpen?.kind);

  if (!tileOpen) return null;

  return createPortal(
    <>
      <div className="app-drawer-catcher" onClick={closeTile} />
      <aside className="app-drawer" role="dialog" aria-modal="true" aria-labelledby="tile-drawer-title" tabIndex={-1}>
        <header className="app-drawer-head">
          <div className="app-drawer-titles">
            <h2 className="app-drawer-title" id="tile-drawer-title">{content?.title ?? tileOpen.label}</h2>
            {content && <div className="app-drawer-sub">{content.summary}</div>}
          </div>
          <button className="icon-btn sm" aria-label="Close" onClick={closeTile} type="button"><X size={15} /></button>
        </header>
        <div className="app-drawer-body">
          {!content && <div className="app-empty">Loading…</div>}
          {content?.sections.map((s) => <DrillDownTable key={s.heading} section={s} />)}
        </div>
      </aside>
    </>,
    document.body,
  );
}
