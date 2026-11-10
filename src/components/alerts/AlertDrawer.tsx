import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CircleMarker } from 'react-leaflet';
import { X, MapPin, Clock, CheckCircle2, UserCheck2, ArrowUpCircle, Flag } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import {
  useScenario, useKpiInsight, useAcknowledgeAlert, useAssignAlert, useEscalateAlert, useResolveAlert, useApplyAlertAction,
} from '../../api/queries';
import { useSimAlerts, useSimKpis, useSimTick } from '../../store/simulationStore';
import { MapPanel } from '../map/MapPanel';
import { getMapRegion } from '../../lib/mapRegions';
import { TrendChart } from '../kpi/TrendChart';
import { ProvenanceChip } from '../kpi/badges';
import { fmtDateTimeIST } from '../../lib/format';
import { ALERT_ACTION_TEMPLATES } from './alertActionTemplates';
import type { KpiModule } from '@shared';

const MODULE_ROUTE: Record<KpiModule, string> = {
  situational_awareness: '/situational-awareness', resources: '/resources', ndrf: '/ndrf',
  operations: '/operations', after_action: '/after-action',
};
const MODULE_LABEL: Record<KpiModule, string> = {
  situational_awareness: 'Situational Awareness', resources: 'Resources & Assets', ndrf: 'NDRF',
  operations: 'Operations & Logistics', after_action: 'After-Action Review',
};
const SEVERITY_TONE: Record<string, 'danger' | 'warning' | 'info' | 'neutral'> = {
  critical: 'danger', high: 'warning', medium: 'info', info: 'neutral',
};

function ageFromTicks(raisedAtTick: number, nowTick: number): string {
  const seconds = Math.max(0, nowTick - raisedAtTick);
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m ago`;
}

export function AlertDrawer() {
  const hazardMode = useStore((s) => s.hazardMode);
  const alertOpen = useStore((s) => s.alertOpen);
  const closeAlert = useStore((s) => s.closeAlert);
  const scenario = useScenario();
  const alerts = useSimAlerts(hazardMode);
  const liveKpis = useSimKpis(hazardMode);
  const tick = useSimTick(hazardMode);
  const navigate = useNavigate();
  const [resolveNote, setResolveNote] = useState('');
  const [assignAgency, setAssignAgency] = useState('');

  const acknowledge = useAcknowledgeAlert();
  const assign = useAssignAlert();
  const escalate = useEscalateAlert();
  const resolve = useResolveAlert();
  const applyAction = useApplyAlertAction();

  const alert = alertOpen ? alerts.find((a) => a.id === alertOpen.id) : undefined;
  const primaryKpi = alert?.kpiKeys[0];
  const { data: kpiInsight } = useKpiInsight(hazardMode, primaryKpi ?? '', '24H', undefined, false, false, !!primaryKpi);

  if (!alertOpen) return null;
  if (!alert) return null;

  const tone = SEVERITY_TONE[alert.severity] ?? 'neutral';
  const templates = ALERT_ACTION_TEMPLATES[alert.rule] ?? [];

  return createPortal(
    <>
      <div className="app-drawer-catcher" onClick={closeAlert} />
      <aside className="app-drawer alert-drawer" role="dialog" aria-modal="true" aria-labelledby="alert-drawer-title" tabIndex={-1}>
        <header className="app-drawer-head">
          <span className={`status-chip status-chip-${tone}`}>{alert.severity}</span>
          <div className="app-drawer-titles">
            <h2 className="app-drawer-title" id="alert-drawer-title">{alert.title}</h2>
            <div className="app-drawer-sub">{alert.id} · {MODULE_LABEL[alert.module]}</div>
          </div>
          <button className="icon-btn sm" aria-label="Close" onClick={closeAlert} type="button"><X size={15} /></button>
        </header>

        <div className="app-drawer-body alert-drawer-grid">
          <section className="alert-col">
            <h3 className="kpi-sec-title">Details</h3>
            <div className="kv">
              <dt>Status</dt><dd style={{ textTransform: 'capitalize' }}>{alert.status}</dd>
              <dt>Severity</dt><dd style={{ textTransform: 'capitalize' }}>{alert.severity}</dd>
              <dt>Module</dt><dd>{MODULE_LABEL[alert.module]}</dd>
              <dt>Hazard</dt><dd style={{ textTransform: 'capitalize' }}>{alert.hazard}</dd>
              {alert.place && <><dt>Location</dt><dd>{alert.place}</dd></>}
              <dt>Raised</dt><dd>{fmtDateTimeIST(alert.raisedAt)} · {ageFromTicks(alert.raisedAtTick, tick)}</dd>
              <dt>Source</dt><dd>Simulation engine rule &ldquo;{alert.rule}&rdquo;</dd>
              {alert.peopleAffected !== undefined && <><dt>People affected</dt><dd>{alert.peopleAffected.toLocaleString('en-IN')}</dd></>}
              {alert.assetsAffected !== undefined && <><dt>Assets affected</dt><dd>{alert.assetsAffected}</dd></>}
              {alert.acknowledgedBy && <><dt>Acknowledged by</dt><dd>{alert.acknowledgedBy}</dd></>}
              {alert.assignedAgency && <><dt>Assigned to</dt><dd>{alert.assignedAgency}</dd></>}
            </div>
            <div style={{ marginTop: 4 }}><ProvenanceChip provenance="simulated" /></div>

            {alert.pos && (
              <>
                <div className="sub-h">Location</div>
                <MapPanel center={alert.pos} zoom={scenario.zoom + 2} bounds={getMapRegion(hazardMode).bounds} minZoom={getMapRegion(hazardMode).minZoom} height={160}>
                  <CircleMarker center={alert.pos as any} radius={8} pathOptions={{ color: 'var(--app-danger)', fillColor: 'var(--app-danger)', fillOpacity: 0.85, weight: 2 }} />
                </MapPanel>
                <button
                  type="button" className="app-control-btn btn-sm" style={{ marginTop: 8 }}
                  onClick={() => { closeAlert(); navigate(MODULE_ROUTE[alert.module]); }}
                >
                  <MapPin size={12} /> Show on map
                </button>
              </>
            )}

            {alert.kpiKeys.length > 0 && (
              <>
                <div className="sub-h">KPIs affected</div>
                <ul className="list-plain">
                  {alert.kpiKeys.map((key) => {
                    const info = scenario.kpiThresholds?.[key];
                    const live = liveKpis[key];
                    return (
                      <li key={key} style={{ fontSize: 12, padding: '4px 0' }}>
                        <strong>{info?.label ?? key}</strong>
                        {live !== undefined && info && (
                          <span style={{ color: 'var(--app-text-faint)' }}> — {live}{info.unit ? ` ${info.unit}` : ''} (critical {info.critical}{info.unit ? ` ${info.unit}` : ''})</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {alert.entityRefs.length > 0 && (
              <>
                <div className="sub-h">Related entities</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {alert.entityRefs.map((r) => (
                    <span key={r.id} className="status-chip status-chip-neutral" title={r.kind}>{r.label}</span>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="alert-col">
            <h3 className="kpi-sec-title">Description</h3>
            <div className="callout callout-info">
              <div className="callout-body">{alert.summary}</div>
            </div>
            <div className="sub-h">Why it matters</div>
            <p style={{ fontSize: 12.5, color: 'var(--app-text-muted)', lineHeight: 1.5 }}>
              Left unresolved, this will keep weighing on the {MODULE_LABEL[alert.module]} picture for this {alert.hazard} response, and may trigger further downstream alerts.
            </p>

            {kpiInsight && kpiInsight.series.length > 0 && (
              <>
                <div className="sub-h">Trend</div>
                <TrendChart series={kpiInsight.series} showForecast={false} showCompare={false} fmt={(v) => String(Math.round(v))} label={kpiInsight.label} target={kpiInsight.target} />
              </>
            )}

            {templates.length > 0 && (
              <>
                <div className="sub-h">Recommended actions</div>
                <ul className="list-plain">
                  {templates.map((t, i) => (
                    <li key={i} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, padding: '6px 0' }}>
                      <div style={{ fontSize: 12 }}>
                        {t.text}
                        <div style={{ color: 'var(--app-text-faint)', fontSize: 10.5 }}>{t.ownerAgency} · ETA {t.etaHours}h</div>
                      </div>
                      <button
                        type="button" className="app-control-btn btn-sm" style={{ flexShrink: 0 }}
                        disabled={applyAction.isPending}
                        onClick={() => applyAction.mutate({ scenarioHazard: hazardMode, alertId: alert.id, actionText: t.text, ownerAgency: t.ownerAgency })}
                      >
                        Apply
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="sub-h">Live update timeline</div>
            <ul className="list-plain">
              {alert.history.slice().reverse().map((h, i) => (
                <li key={i} style={{ fontSize: 11.5, padding: '4px 0', color: 'var(--app-text-faint)' }}>
                  <span style={{ textTransform: 'capitalize', color: 'var(--app-text)' }}>{h.kind.replace('_', ' ')}</span> — tick {h.tick}
                  {h.note ? ` · ${h.note}` : ''}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <footer className="app-drawer-foot">
          {alert.status !== 'resolved' && (
            <>
              <button
                type="button" className="app-control-btn btn-sm" disabled={acknowledge.isPending}
                onClick={() => acknowledge.mutate({ scenarioHazard: hazardMode, alertId: alert.id })}
              >
                <CheckCircle2 size={12} /> Acknowledge
              </button>
              <select className="app-select" style={{ width: 140 }} value={assignAgency} onChange={(e) => setAssignAgency(e.target.value)}>
                <option value="">Assign to…</option>
                {scenario.agencies.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
              </select>
              <button
                type="button" className="app-control-btn btn-sm" disabled={!assignAgency || assign.isPending}
                onClick={() => assign.mutate({ scenarioHazard: hazardMode, alertId: alert.id, agency: assignAgency })}
              >
                <UserCheck2 size={12} /> Assign
              </button>
              <button
                type="button" className="app-control-btn btn-sm" disabled={escalate.isPending}
                onClick={() => escalate.mutate({ scenarioHazard: hazardMode, alertId: alert.id })}
              >
                <ArrowUpCircle size={12} /> Escalate
              </button>
              <input
                className="app-input" style={{ width: 180 }} placeholder="Resolution note…" value={resolveNote}
                onChange={(e) => setResolveNote(e.target.value)}
              />
              <button
                type="button" className="app-primary-btn btn-sm" disabled={!resolveNote.trim() || resolve.isPending}
                onClick={() => { resolve.mutate({ scenarioHazard: hazardMode, alertId: alert.id, note: resolveNote }); setResolveNote(''); }}
              >
                <Flag size={12} /> Resolve
              </button>
            </>
          )}
          {alert.status === 'resolved' && (
            <span style={{ fontSize: 11, color: 'var(--app-text-faint)' }}><Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Resolved {alert.resolvedAt ? fmtDateTimeIST(alert.resolvedAt) : ''}</span>
          )}
        </footer>
      </aside>
    </>,
    document.body,
  );
}
