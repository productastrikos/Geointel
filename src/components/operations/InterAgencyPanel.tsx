import { useMemo, useState } from 'react';
import { Panel, StatusChip } from '../ui/Primitives';
import { useStore } from '../../store/uiStore';
import { useSimAssistanceRequests } from '../../store/simulationStore';
import {
  AGENCIES, AGENCY_FUNCTIONS, AGENCY_FUNCTION_LABEL, WHO_DOES_WHAT, AGENCY_DISCLAIMER,
  REPORTING_SCHEDULE, INFO_REQUIREMENTS,
} from '@simulation';
import { deriveMessageLog, type Precedence } from '../../lib/messageLog';

const PRECEDENCE_TONE: Record<Precedence, 'danger' | 'warning' | 'info' | 'neutral'> = {
  Flash: 'danger', Immediate: 'warning', Priority: 'info', Routine: 'neutral',
};

/**
 * Operations & Logistics > Inter-agency (brief Phase 5) — this is the one screen specifically meant
 * to counter agencies working in silos, so the who-does-what matrix and its disclaimer are the most
 * prominent thing on the page, not buried below the message log.
 */
export function InterAgencyPanel() {
  const hazardMode = useStore((s) => s.hazardMode);
  const openIncident = useStore((s) => s.openIncident);
  const requests = useSimAssistanceRequests(hazardMode);
  const [agencyFilter, setAgencyFilter] = useState<string>('all');

  const messages = useMemo(() => deriveMessageLog(requests), [requests]);
  const filtered = agencyFilter === 'all' ? messages : messages.filter((m) => m.from === agencyFilter || m.to === agencyFilter);
  const fromAgencies = useMemo(() => [...new Set(requests.map((r) => r.requestingAgency))].sort(), [requests]);

  return (
    <div className="stack">
      <Panel
        title="Who does what"
        eyebrow="Reference guidance, not live engine data — this is the answer to agencies working in silos"
      >
        <div className="role-legend">
          <span><StatusChip tone="accent">Lead</StatusChip> owns the function</span>
          <span><StatusChip tone="neutral">Support</StatusChip> assists the lead</span>
          <span><span className="role-standby">Standby</span> no standing role, called on request</span>
          <span className="role-legend-note">{AGENCY_DISCLAIMER}</span>
        </div>
        <div className="table-wrap">
          <table className="app-table compact">
            <thead>
              <tr>
                <th>Agency</th>
                {AGENCY_FUNCTIONS.map((fn) => <th key={fn}>{AGENCY_FUNCTION_LABEL[fn]}</th>)}
              </tr>
            </thead>
            <tbody>
              {AGENCIES.map((agency) => (
                <tr key={agency}>
                  <td style={{ fontWeight: 700 }}>{agency}</td>
                  {AGENCY_FUNCTIONS.map((fn) => {
                    const role = WHO_DOES_WHAT[agency][fn];
                    return (
                      <td key={fn}>
                        {role ? <StatusChip tone={role === 'Lead' ? 'accent' : 'neutral'}>{role}</StatusChip> : <span className="role-standby">Standby</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Message log" eyebrow="Derived from real request status changes — not free-text chat">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <button type="button" className={`app-control-btn btn-sm ${agencyFilter === 'all' ? 'active' : ''}`} onClick={() => setAgencyFilter('all')}>All agencies</button>
          {fromAgencies.map((a) => (
            <button key={a} type="button" className={`app-control-btn btn-sm ${agencyFilter === a ? 'active' : ''}`} onClick={() => setAgencyFilter(a)}>{a}</button>
          ))}
        </div>
        {filtered.length === 0 ? (
          <div className="app-empty">No inter-agency messages yet for this hazard.</div>
        ) : (
          <div className="table-wrap tall">
            <table className="app-table compact">
              <thead>
                <tr><th>Time</th><th>From</th><th>To</th><th>Type</th><th>Precedence</th><th>Status</th></tr>
              </thead>
              <tbody>
                {filtered.slice(0, 200).map((m) => (
                  <tr key={m.id} className="is-clickable" onClick={() => openIncident(requests.find((r) => r.id === m.requestId)?.incidentId ?? '')}>
                    <td>{m.time}</td>
                    <td>{m.from}</td>
                    <td>{m.to}</td>
                    <td>{m.type}</td>
                    <td><StatusChip tone={PRECEDENCE_TONE[m.precedence]}>{m.precedence}</StatusChip></td>
                    <td style={{ textTransform: 'capitalize' }}>{m.status.replace('_', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="split-wide">
        <Panel title="Reporting schedule" eyebrow="Reference guidance, not live engine data">
          <div className="table-wrap">
            <table className="app-table compact">
              <thead><tr><th>Report</th><th>From</th><th>To</th><th>Frequency</th></tr></thead>
              <tbody>
                {REPORTING_SCHEDULE.map((r) => (
                  <tr key={r.report}><td>{r.report}</td><td>{r.from}</td><td>{r.to}</td><td>{r.frequency}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Information requirements" eyebrow="Who needs what from whom — reference guidance">
          <div className="table-wrap">
            <table className="app-table compact">
              <thead><tr><th>Who</th><th>Needs</th><th>From</th></tr></thead>
              <tbody>
                {INFO_REQUIREMENTS.map((r) => (
                  <tr key={r.who}><td>{r.who}</td><td>{r.needs}</td><td>{r.from}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
