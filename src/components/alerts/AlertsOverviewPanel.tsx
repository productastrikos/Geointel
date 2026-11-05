import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useSimAlerts, useSimTick } from '../../store/simulationStore';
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

/** "View All" — every alert for this hazard, filterable by severity/module/status/agency, opened
 * from the bell or the banner. Clicking a row closes this and opens that alert's drill-down. */
export function AlertsOverviewPanel() {
  const hazardMode = useStore((s) => s.hazardMode);
  const open = useStore((s) => s.alertsOverviewOpen);
  const close = useStore((s) => s.closeAlertsOverview);
  const openAlert = useStore((s) => s.openAlert);
  const alerts = useSimAlerts(hazardMode);
  const tick = useSimTick(hazardMode);

  const [severity, setSeverity] = useState<AlertSeverityValue | ''>('');
  const [module, setModule] = useState<KpiModule | ''>('');
  const [status, setStatus] = useState<AlertStatusValue | ''>('');
  const [agency, setAgency] = useState('');

  const agencies = useMemo(() => Array.from(new Set(alerts.map((a) => a.assignedAgency).filter((a): a is string => !!a))), [alerts]);

  const rows = useMemo(() => {
    return alerts
      .filter((a) => !severity || a.severity === severity)
      .filter((a) => !module || a.module === module)
      .filter((a) => !status || a.status === status)
      .filter((a) => !agency || a.assignedAgency === agency)
      .sort((a: AlertRecord, b: AlertRecord) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.raisedAtTick - a.raisedAtTick);
  }, [alerts, severity, module, status, agency]);

  if (!open) return null;

  function pick(id: string) {
    close();
    openAlert(id);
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
        </div>
        <div className="alerts-overview-body">
          {rows.length === 0 ? (
            <div className="app-empty"><div className="app-empty-title">No alerts match these filters.</div></div>
          ) : (
            <table className="app-table compact">
              <thead>
                <tr><th>Severity</th><th>Alert</th><th>Module</th><th>Status</th><th>Raised</th></tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className="is-clickable" onClick={() => pick(a.id)}>
                    <td><StatusChip tone={SEVERITY_TONE[a.severity]}>{a.severity}</StatusChip></td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{a.title}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>{a.id}{a.place ? ` · ${a.place}` : ''}</div>
                    </td>
                    <td>{MODULE_LABEL[a.module]}</td>
                    <td style={{ textTransform: 'capitalize' }}>{a.status}</td>
                    <td style={{ fontSize: 11, color: 'var(--app-text-faint)' }} title={fmtDateTimeIST(a.raisedAt)}>
                      tick {a.raisedAtTick} ({Math.max(0, tick - a.raisedAtTick)}s ago)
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
