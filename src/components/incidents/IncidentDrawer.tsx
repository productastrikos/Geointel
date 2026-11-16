import { createPortal } from 'react-dom';
import { CircleMarker } from 'react-leaflet';
import { X, MapPin, PlusCircle, Download, Sparkles } from 'lucide-react';
import { ASSISTANCE_TYPES, suggestedAssistanceType, functionForIncidentType, nextRecommendedAgency } from '@simulation';
import { useStore } from '../../store/uiStore';
import { useScenario } from '../../api/queries';
import { useCan } from '../../auth/authStore';
import { useSimIncidents, useSimAssistanceRequests } from '../../store/simulationStore';
import { MapPanel } from '../map/MapPanel';
import { getMapRegion } from '../../lib/mapRegions';
import { ProvenanceChip } from '../kpi/badges';
import { fmtSimTime } from '../../lib/format';
import { RequestTracker } from './RequestTracker';
import { ResponseProgressBar } from './ResponseProgressBar';
import { accessibilityFor, situationSummary, incidentAdvisory, responseStages } from '../../lib/incidentAdvisory';
import type { Severity } from '@shared';

const SEVERITY_TONE: Record<string, 'danger' | 'warning' | 'info' | 'neutral'> = {
  critical: 'danger', high: 'warning', medium: 'info', low: 'neutral',
};
const SEVERITY_TO_PRIORITY: Record<Severity, 'info' | 'medium' | 'high' | 'critical'> = {
  low: 'info', medium: 'medium', high: 'high', critical: 'critical',
};

export function IncidentDrawer() {
  const hazardMode = useStore((s) => s.hazardMode);
  const incidentOpen = useStore((s) => s.incidentOpen);
  const closeIncident = useStore((s) => s.closeIncident);
  const openRequestForm = useStore((s) => s.openRequestForm);
  const openStudio = useStore((s) => s.openStudio);
  const scenario = useScenario();
  const canRequest = useCan('createAssistanceRequest');
  const incidents = useSimIncidents(hazardMode);
  const requests = useSimAssistanceRequests(hazardMode);

  const incident = incidentOpen ? incidents.find((i) => i.id === incidentOpen.id) : undefined;
  if (!incidentOpen || !incident) return null;

  const tone = SEVERITY_TONE[incident.severity] ?? 'neutral';
  const linkedRequests = requests.filter((r) => r.incidentId === incident.id);
  const defaultType = suggestedAssistanceType(incident.type);
  const access = accessibilityFor(incident);
  const advisory = incidentAdvisory(incident);
  const stages = responseStages(incident, linkedRequests);
  const stateName = scenario.region.split('·')[0].trim();
  const nextAgency = nextRecommendedAgency(functionForIncidentType(incident.type), incident.reportingAgency);

  function handleExport() {
    if (!incident) return;
    openStudio({
      title: `${incident.id} — ${incident.typeLabel}`,
      subtitle: `${incident.location.placeName} · ${incident.status} · ${incident.reportingAgency}`,
      sections: [
        {
          type: 'table', title: 'Incident record',
          data: {
            cols: ['Field', 'Value'],
            rows: [
              ['Incident ID', incident.id], ['Type', incident.typeLabel], ['Location', incident.location.placeName],
              ['Severity', incident.severity], ['Reported at', fmtSimTime(incident.reportedAt)],
              ['Reporting agency', incident.reportingAgency], ['Verification status', incident.verificationStatus],
              ['Status', incident.status], ['Data provenance', 'Internal'],
            ],
          },
        },
        {
          type: 'table', title: 'Assistance requests for this incident',
          data: {
            cols: ['Request ID', 'Type', 'Status', 'Agency', 'Requested at', 'Outcome', 'Source entity', 'Provenance'],
            rows: linkedRequests.map((r) => [
              r.id, r.assistanceTypeLabel, r.status, r.requestingAgency, fmtSimTime(r.requestedAt),
              r.outcome ?? '—', 'Rule engine', 'Internal',
            ]),
          },
        },
      ],
    });
  }

  return createPortal(
    <>
      <div className="app-drawer-catcher" onClick={closeIncident} />
      <aside className="app-drawer alert-drawer" role="dialog" aria-modal="true" aria-labelledby="incident-drawer-title" tabIndex={-1}>
        <header className="app-drawer-head">
          <span className={`status-chip status-chip-${tone}`}>{incident.severity}</span>
          <div className="app-drawer-titles">
            <h2 className="app-drawer-title" id="incident-drawer-title">{incident.typeLabel}</h2>
            <div className="app-drawer-sub">{incident.id} · {incident.location.placeName}</div>
          </div>
          <button className="icon-btn sm" aria-label="Close" onClick={closeIncident} type="button"><X size={15} /></button>
        </header>

        <div style={{ padding: '0 20px' }}>
          <ResponseProgressBar stages={stages} />
        </div>

        <div className="app-drawer-body alert-drawer-grid">
          <section className="alert-col">
            <h3 className="kpi-sec-title">Current situation</h3>
            <p style={{ fontSize: 12.5, lineHeight: 1.6, color: 'var(--app-text)' }}>{situationSummary(incident)}</p>

            <div className="kv">
              <dt>State</dt><dd>{stateName}</dd>
              <dt>Location</dt><dd>{incident.location.placeName}</dd>
              <dt>Status</dt><dd style={{ textTransform: 'capitalize' }}>{incident.status}</dd>
              <dt>Verification</dt><dd style={{ textTransform: 'capitalize' }}>{incident.verificationStatus}</dd>
              <dt>Reporting agency</dt><dd>{incident.reportingAgency}</dd>
              {nextAgency && <><dt>Next recommended agency</dt><dd>{nextAgency} <span style={{ color: 'var(--app-text-faint)', fontSize: 10.5 }}>(per standard doctrine)</span></dd></>}
              <dt>Reported</dt><dd>{fmtSimTime(incident.reportedAt)}</dd>
              <dt>Accessibility</dt><dd><span className={`status-chip status-chip-${access.tone}`}>{access.label}</span></dd>
              <dt>Affected</dt><dd>{incident.counts.affected.toLocaleString('en-IN')}</dd>
              <dt>Stranded</dt><dd>{incident.counts.stranded.toLocaleString('en-IN')}</dd>
              <dt>Rescued</dt><dd>{incident.counts.rescued.toLocaleString('en-IN')}</dd>
              <dt>Evacuated</dt><dd>{incident.counts.evacuated.toLocaleString('en-IN')}</dd>
              <dt>Requiring medical</dt><dd>{incident.counts.requiringMedical.toLocaleString('en-IN')}</dd>
              <dt>Assisted</dt><dd>{incident.counts.assisted.toLocaleString('en-IN')}</dd>
            </div>
            <div style={{ marginTop: 4 }}><ProvenanceChip provenance="simulated" /></div>

            <div className="kpi-advisory" style={{ marginTop: 14 }}>
              <div className="kpi-advisory-eyebrow">
                <Sparkles size={12} /> AI ADVISORY
                <span className="kpi-advisory-engine">Rule-based advisory</span>
              </div>
              <p className="kpi-advisory-headline">{advisory.recommendedAction}</p>
              <p style={{ fontSize: 11.5, color: 'var(--app-text-muted)', margin: '4px 0 0' }}>{advisory.whyItMatters}</p>
              <div style={{ marginTop: 6 }}>
                <span className="status-chip status-chip-neutral" style={{ textTransform: 'capitalize' }}>{advisory.confidence} confidence</span>
              </div>
            </div>

            <MapPanel center={incident.location.pos} zoom={scenario.zoom + 2} bounds={getMapRegion(hazardMode).bounds} minZoom={getMapRegion(hazardMode).minZoom} height={160}>
              <CircleMarker center={incident.location.pos as any} radius={8} pathOptions={{ color: 'var(--app-danger)', fillColor: 'var(--app-danger)', fillOpacity: 0.85, weight: 2 }} />
            </MapPanel>

            {incident.villages.length > 0 && (
              <>
                <div className="sub-h">Villages ({incident.isolatedVillageCount} isolated)</div>
                <ul className="list-plain">
                  {incident.villages.map((v) => (
                    <li key={v.id} style={{ fontSize: 12, padding: '4px 0' }}>
                      <strong>{v.name}</strong>
                      <span style={{ color: 'var(--app-text-faint)' }}> — {v.cutOff ? `cut off, ETA ${v.etaHrs}h` : 'reachable'}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {incident.roads.length > 0 && (
              <>
                <div className="sub-h">Roads &amp; bridges ({incident.blockedLinkCount} blocked)</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {incident.roads.map((r) => (
                    <span key={r.id} className={`status-chip status-chip-${r.status === 'open' ? 'success' : 'danger'}`}>{r.name}</span>
                  ))}
                </div>
              </>
            )}
            {incident.hospitals.length > 0 && (
              <>
                <div className="sub-h">Nearby hospitals</div>
                <ul className="list-plain">
                  {incident.hospitals.map((h) => (
                    <li key={h.id} style={{ fontSize: 12, padding: '4px 0' }}>{h.name} <span style={{ color: 'var(--app-text-faint)' }}>— {h.distanceKm} km</span></li>
                  ))}
                </ul>
              </>
            )}
            {incident.camps.length > 0 && (
              <>
                <div className="sub-h">Nearby relief camps</div>
                <ul className="list-plain">
                  {incident.camps.map((c) => (
                    <li key={c.id} style={{ fontSize: 12, padding: '4px 0' }}>
                      {c.name} <span style={{ color: 'var(--app-text-faint)' }}>— {c.distanceKm} km · {c.occupancy}/{c.capacity}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="alert-col">
            <div className="kv" style={{ marginBottom: 10 }}>
              <dt>Assistance required</dt>
              <dd>{linkedRequests.length > 0 ? `${ASSISTANCE_TYPES[defaultType]?.label ?? 'Assistance'} requested` : (ASSISTANCE_TYPES[defaultType]?.label ?? 'Assess and determine need')}</dd>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="kpi-sec-title">Assistance requests</h3>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="app-ghost-btn btn-sm" type="button" onClick={handleExport}><Download size={12} /> Export</button>
                {canRequest && (
                  <button
                    className="app-primary-btn btn-sm" type="button"
                    onClick={() => openRequestForm({
                      incidentId: incident.id, assistanceType: defaultType,
                      reason: `${incident.typeLabel} at ${incident.location.placeName} — ${incident.counts.stranded.toLocaleString('en-IN')} people currently stranded.`,
                      priority: SEVERITY_TO_PRIORITY[incident.severity],
                    })}
                  >
                    <PlusCircle size={12} /> Request assistance
                  </button>
                )}
              </div>
            </div>

            {linkedRequests.length === 0 && (
              <p style={{ fontSize: 12, color: 'var(--app-text-faint)' }}>No assistance has been requested for this incident yet.</p>
            )}
            <ul className="list-plain">
              {linkedRequests.slice().reverse().map((r) => (
                <li key={r.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--app-border-soft)' }}>
                  <RequestTracker request={r} />
                </li>
              ))}
            </ul>

            <div className="sub-h">Nearby local rescue resources</div>
            <ul className="list-plain">
              {incident.resources.map((res) => (
                <li key={res.id} style={{ fontSize: 12, padding: '4px 0' }}>
                  {res.name} <span style={{ color: 'var(--app-text-faint)' }}>— {res.distanceKm} km · {res.status}</span>
                </li>
              ))}
            </ul>
            <div style={{ fontSize: 10.5, color: 'var(--app-text-faint)', marginTop: 8 }}>
              Assistance types available for this incident: {Object.values(ASSISTANCE_TYPES).map((t) => t.label).join(', ')}.
            </div>
          </section>
        </div>

        <footer className="app-drawer-foot">
          <span style={{ fontSize: 11, color: 'var(--app-text-faint)' }}>
            <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            {incident.location.placeName}
          </span>
        </footer>
      </aside>
    </>,
    document.body,
  );
}
