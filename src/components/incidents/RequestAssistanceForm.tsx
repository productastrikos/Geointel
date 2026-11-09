import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Send } from 'lucide-react';
import { ASSISTANCE_TYPES } from '@simulation';
import { useStore } from '../../store/uiStore';
import { useScenario } from '../../api/queries';
import { useCreateAssistanceRequest } from '../../api/queries';
import type { AlertSeverityValue } from '@shared';

const PRIORITIES: AlertSeverityValue[] = ['info', 'medium', 'high', 'critical'];

/**
 * A short, pre-filled form — "nothing is re-entered": the incident id is fixed, and every field opens
 * already set from the incident/recommendation that triggered it (see `IncidentDrawer`'s and
 * `AdvisoryPopover`'s own `openRequestForm(...)` calls). The requester can still change any of them
 * before submitting.
 */
export function RequestAssistanceForm() {
  const hazardMode = useStore((s) => s.hazardMode);
  const requestFormOpen = useStore((s) => s.requestFormOpen);
  const closeRequestForm = useStore((s) => s.closeRequestForm);
  const scenario = useScenario();
  const create = useCreateAssistanceRequest();

  const [assistanceType, setAssistanceType] = useState(requestFormOpen?.assistanceType ?? 'specialist_rescue');
  const [reason, setReason] = useState(requestFormOpen?.reason ?? '');
  const [priority, setPriority] = useState<AlertSeverityValue>(requestFormOpen?.priority ?? 'medium');
  const [agency, setAgency] = useState(scenario.agencies[0]?.name ?? '');

  if (!requestFormOpen) return null;
  const p = requestFormOpen;

  function submit() {
    create.mutate(
      { scenarioHazard: hazardMode, incidentId: p.incidentId, assistanceType, reason, priority, requestingAgency: agency },
      { onSuccess: () => closeRequestForm() },
    );
  }

  return createPortal(
    <>
      <div className="app-drawer-catcher" onClick={closeRequestForm} />
      <div className="astk-panel tone-info" role="dialog" aria-modal="true" aria-label="Request assistance" style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', zIndex: 1000, width: 420, maxWidth: '92vw' }}>
        <div className="panel-head">
          <h3 className="panel-title">Request assistance</h3>
          <button className="icon-btn sm" aria-label="Close" onClick={closeRequestForm} type="button"><X size={15} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="app-field">
            <span className="app-label">Requesting agency</span>
            <select className="app-select" value={agency} onChange={(e) => setAgency(e.target.value)}>
              {scenario.agencies.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
            </select>
          </label>
          <label className="app-field">
            <span className="app-label">Assistance type</span>
            <select className="app-select" value={assistanceType} onChange={(e) => setAssistanceType(e.target.value)}>
              {Object.values(ASSISTANCE_TYPES).map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
            </select>
          </label>
          <label className="app-field">
            <span className="app-label">Reason</span>
            <textarea className="app-textarea" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
          </label>
          <label className="app-field">
            <span className="app-label">Priority</span>
            <select className="app-select" value={priority} onChange={(e) => setPriority(e.target.value as AlertSeverityValue)}>
              {PRIORITIES.map((pr) => <option key={pr} value={pr}>{pr}</option>)}
            </select>
          </label>
        </div>
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="app-primary-btn btn-sm" type="button" disabled={!reason.trim() || !agency || create.isPending} onClick={submit}>
            <Send size={12} /> {create.isPending ? 'Raising…' : 'Raise request'}
          </button>
          <button className="app-ghost-btn btn-sm" type="button" onClick={closeRequestForm}>Cancel</button>
        </div>
      </div>
    </>,
    document.body,
  );
}
