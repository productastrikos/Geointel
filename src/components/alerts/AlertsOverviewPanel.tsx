import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronUp, ChevronDown, Check } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useSimAlerts, useSimTick } from '../../store/simulationStore';
import { useAcknowledgeAlert } from '../../api/queries';
import { StatusChip } from '../ui/Primitives';
import { fmtDateTimeIST } from '../../lib/format';
import type { AlertRecord, AlertSeverityValue, AlertStatusValue, KpiModule } from '@shared';

const SEVERITY_TONE: Record<AlertSeverityValue, 'danger' | 'warning' | 'info' | 'neutral'> = {
  critical: 'danger', high: 'warning', medium: 'info', info: 'neutral',
};
const SEVERITY_RANK: Record<AlertSeverityValue, number> = { info: 0, medium: 1, high: 2, critical: 3 };
const MODULE_LABEL: Record<KpiModule, string> = {
  situational_awareness: 'Situational Awareness', resources: 'Resources & Assets', ndrf: 'NDRF',
  operations: 'Operations & Logistics', after_action: 'After-Action Review',
};

function ageFromTicks(raisedAtTick: number, nowTick: number): string {
  const seconds = Math.max(0, nowTick - raisedAtTick);
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m ago`;
}

/** "View All" — every alert for this hazard, filterable by severity/module/status/agency, opened
 * from the bell or the banner. Clicking a row closes this and opens that alert's drill-down. */
export function AlertsOverviewPanel() {
  const hazardMode = useStore((s) => s.hazardMode);
  const open = useStore((s) => s.alertsOverviewOpen);
  const close = useStore((s) => s.closeAlertsOverview);
  const openAlert = useStore((s) => s.openAlert);
  const alerts = useSimAlerts(hazardMode);
  const tick = useSimTick(hazardMode);
  const acknowledge = useAcknowledgeAlert();

  const [severity, setSeverity] = useState<AlertSeverityValue | ''>('');
  const [module, setModule] = useState<KpiModule | ''>('');
  const [status, setStatus] = useState<AlertStatusValue | ''>('');
  const [agency, setAgency] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'severity' | 'raised'>('severity');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const agencies = useMemo(() => Array.from(new Set(alerts.map((a) => a.assignedAgency).filter((a): a is string => !!a))), [alerts]);

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = alerts
      .filter((a) => !severity || a.severity === severity)
      .filter((a) => !module || a.module === module)
      .filter((a) => !status || a.status === status)
      .filter((a) => !agency || a.assignedAgency === agency)
      .filter((a) => !needle || a.title.toLowerCase().includes(needle) || a.summary.toLowerCase().includes(needle) || a.id.toLowerCase().includes(needle));
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a: AlertRecord, b: AlertRecord) => {
      if (sortBy === 'severity') return (SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]) * dir || b.raisedAtTick - a.raisedAtTick;
      return (a.raisedAtTick - b.raisedAtTick) * dir;
    });
  }, [alerts, severity, module, status, agency, search, sortBy, sortDir]);

  const selectableRows = rows.filter((a) => a.status === 'new');
  const allSelected = selectableRows.length > 0 && selectableRows.every((a) => selected.has(a.id));

  if (!open) return null;

  function pick(id: string) {
    close();
    openAlert(id);
  }

  function toggleSort(col: 'severity' | 'raised') {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(col); setSortDir('desc'); }
  }

  function toggleSelect(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    setSelected((s) => { const next = new Set(s); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  function toggleSelectAll() {
    setSelected(allSelected ? new Set() : new Set(selectableRows.map((a) => a.id)));
  }

  function bulkAcknowledge() {
    for (const id of selected) acknowledge.mutate({ scenarioHazard: hazardMode, alertId: id });
    setSelected(new Set());
  }

  return createPortal(
    <>
      <div className="alerts-overview-backdrop" onClick={close} />
      <div className="alerts-overview" role="dialog" aria-modal="true" aria-label="All alerts">
        <div className="alerts-overview-head">
          <strong>All alerts · {rows.length} open of {alerts.length}</strong>
          <button className="icon-btn sm" aria-label="Close" onClick={close} type="button"><X size={15} /></button>
        </div>
        <div className="alerts-overview-filters">
          <input
            className="app-input" placeholder="Search title, summary or ID…" value={search}
            onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 200px', minWidth: 160 }}
          />
          <select className="app-select" value={severity} onChange={(e) => setSeverity(e.target.value as AlertSeverityValue | '')}>
            <option value="">All severities</option>
            {(['critical', 'high', 'medium', 'info'] as const).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="app-select" value={module} onChange={(e) => setModule(e.target.value as KpiModule | '')}>
            <option value="">All modules</option>
            {Object.entries(MODULE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <select className="app-select" value={status} onChange={(e) => setStatus(e.target.value as AlertStatusValue | '')}>
            <option value="">All statuses</option>
            {(['new', 'acknowledged', 'assigned', 'resolved'] as const).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          {agencies.length > 0 && (
            <select className="app-select" value={agency} onChange={(e) => setAgency(e.target.value)}>
              <option value="">All agencies</option>
              {agencies.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
          {selected.size > 0 && (
            <button type="button" className="app-control-btn btn-sm" onClick={bulkAcknowledge}>
              <Check size={13} /> Acknowledge {selected.size}
            </button>
          )}
        </div>
        <div className="alerts-overview-body">
          {rows.length === 0 ? (
            <div className="app-empty"><div className="app-empty-title">No alerts match these filters.</div></div>
          ) : (
            <table className="app-table compact">
              <thead>
                <tr>
                  <th style={{ width: 28 }}>
                    <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} aria-label="Select all acknowledgeable alerts" />
                  </th>
                  <th className="is-clickable" onClick={() => toggleSort('severity')} style={{ cursor: 'pointer' }}>
                    Severity {sortBy === 'severity' && (sortDir === 'asc' ? <ChevronUp size={11} /> : <ChevronDown size={11} />)}
                  </th>
                  <th>Alert</th>
                  <th>Module</th>
                  <th>Status</th>
                  <th className="is-clickable" onClick={() => toggleSort('raised')} style={{ cursor: 'pointer' }}>
                    Raised {sortBy === 'raised' && (sortDir === 'asc' ? <ChevronUp size={11} /> : <ChevronDown size={11} />)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className="is-clickable" onClick={() => pick(a.id)}>
                    <td onClick={(e) => e.stopPropagation()}>
                      {a.status === 'new' && (
                        <input type="checkbox" checked={selected.has(a.id)} onChange={() => {}} onClick={(e) => toggleSelect(a.id, e)} aria-label={`Select ${a.id}`} />
                      )}
                    </td>
                    <td><StatusChip tone={SEVERITY_TONE[a.severity]}>{a.severity}</StatusChip></td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{a.title}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>{a.id}{a.place ? ` · ${a.place}` : ''}</div>
                    </td>
                    <td>{MODULE_LABEL[a.module]}</td>
                    <td style={{ textTransform: 'capitalize' }}>{a.status}</td>
                    <td style={{ fontSize: 11, color: 'var(--app-text-faint)' }} title={fmtDateTimeIST(a.raisedAt)}>
                      {ageFromTicks(a.raisedAtTick, tick)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
