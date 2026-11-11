import { Fragment, useMemo, useState } from 'react';
import { Search, ChevronUp, ChevronDown, Download, MapPin } from 'lucide-react';
import { useOperationalInsights, downloadExport } from '../../api/queries';
import { useStore } from '../../store/uiStore';
import { StatusChip, EmptyState } from '../ui/Primitives';
import { ProvenanceChip } from '../kpi/badges';
import { fmtDateTime, fmtSimTime, isIsoLike } from '../../lib/format';

function cell(v: string | number): string | number {
  return isIsoLike(v) ? fmtSimTime(v) : v;
}
import type { HazardMode } from '@shared';

const SEVERITY_TONE: Record<string, 'danger' | 'warning' | 'info' | 'neutral'> = {
  critical: 'danger', high: 'warning', medium: 'info', low: 'neutral',
};

/** Why each table's "No rows" state is fine, not broken — every kind here can legitimately empty out
 * (a genuinely good outcome, or just a quiet moment), so an empty table always says why instead of
 * leaving a delegate to wonder whether something is missing a data source. */
const EMPTY_REASON: Record<string, string> = {
  critical_zone: 'No district is currently at critical/high severity.',
  unassessed_location: 'Every location has been assessed.',
  missing_person: 'No open missing-person cases right now.',
  resource_shortage: 'No stock item is currently below its shortage threshold.',
  pending_delivery: 'No relief convoy is currently in transit.',
  blocked_route: 'No road or bridge is currently blocked or damaged.',
  unmet_requirement: 'No district currently has an unmet relief requirement.',
  unresolved_incident: 'No unresolved incident event right now.',
  outstanding_recommendation: 'No open after-action recommendation.',
  mission_outcome: 'No mission has completed yet.',
  pending_rescue_mission: 'No NDRF/SDRF team is currently on standby awaiting tasking — check back shortly, or see the task board above for teams already in the field.',
  assistance_request: 'No assistance request has been raised or auto-tasked yet for this scenario.',
  routine_mission: 'No background relief/rescue run is in flight right now — check back shortly.',
};

export function OperationalInsightsTable({
  hazard, kind, title, compact,
}: { hazard: HazardMode; kind: string; title: string; compact?: boolean }) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<string | undefined>();
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const pushToast = useStore((s) => s.pushToast);
  const openPreview = useStore((s) => s.openPreview);
  const { data, isLoading } = useOperationalInsights(hazard, kind, { search: search || undefined, sortBy, sortDir });

  function toggleSort(col: string) {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(col); setSortDir('asc'); }
  }

  const columns = useMemo(() => data?.columns ?? [], [data]);

  async function handleExport(format: 'CSV' | 'EXCEL') {
    if (!data) return;
    try {
      await downloadExport(
        {
          title, subtitle: `Operational insight · ${data.rows.length} rows`,
          sections: [{
            type: 'table', title,
            data: { cols: [...columns, 'Reporting agency', 'Last updated'], rows: data.rows.map((r) => [...columns.map((c) => r.fields[c] ?? ''), r.reportingAgency, fmtDateTime(r.lastUpdatedAt)]) },
          }],
        },
        format, hazard,
      );
      pushToast({ tone: 'success', title: `${format} downloaded`, body: title });
    } catch (e) {
      pushToast({ tone: 'danger', title: 'Export failed', body: e instanceof Error ? e.message : String(e) });
    }
  }

  if (isLoading) return <div className="app-drawer-center"><span className="app-spinner" /></div>;
  if (!data || data.rows.length === 0) {
    return <EmptyState title="No rows for this table" text={EMPTY_REASON[kind] ?? 'Nothing currently matches this operational insight.'} />;
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
        <label className="global-search" style={{ flex: '1 1 220px', position: 'relative' }}>
          <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--app-text-faint)' }} />
          <input className="app-input" placeholder="Search rows…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <button className="app-control-btn btn-sm" type="button" onClick={() => handleExport('CSV')}><Download size={12} /> CSV</button>
        <button className="app-control-btn btn-sm" type="button" onClick={() => handleExport('EXCEL')}><Download size={12} /> Excel</button>
      </div>

      <div className="table-wrap" style={compact ? { maxHeight: 320, overflowY: 'auto' } : undefined}>
        <table className="app-table compact">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c} className="is-clickable" onClick={() => toggleSort(c)} style={{ cursor: 'pointer', userSelect: 'none' }}>
                  {c} {sortBy === c && (sortDir === 'asc' ? <ChevronUp size={11} style={{ verticalAlign: 'middle' }} /> : <ChevronDown size={11} style={{ verticalAlign: 'middle' }} />)}
                </th>
              ))}
              <th>Status</th>
              <th>Reporting agency</th>
              <th>Provenance</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr
                key={r.id}
                className={r.pos ? 'is-clickable' : undefined}
                onClick={r.pos ? () => openPreview({
                  title: r.title,
                  body: (
                    <div className="kv">
                      {Object.entries(r.fields).map(([k, v]) => (
                        <Fragment key={k}><dt>{k}</dt><dd>{isIsoLike(v) ? fmtSimTime(v) : String(v)}</dd></Fragment>
                      ))}
                      <dt>Reporting agency</dt><dd>{r.reportingAgency}</dd>
                      <dt>Last updated</dt><dd>{fmtDateTime(r.lastUpdatedAt)}</dd>
                    </div>
                  ),
                }) : undefined}
              >
                {columns.map((c) => (
                  <td key={c}>{c === columns[0] && r.pos ? <><MapPin size={10} style={{ marginRight: 4, color: 'var(--app-accent)' }} />{cell(r.fields[c])}</> : cell(r.fields[c])}</td>
                ))}
                <td><StatusChip tone={SEVERITY_TONE[r.severity ?? 'low'] ?? 'neutral'}>{r.status}</StatusChip></td>
                <td style={{ color: 'var(--app-text-faint)', fontSize: 11 }}>{r.reportingAgency}</td>
                <td><ProvenanceChip provenance="simulated" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
