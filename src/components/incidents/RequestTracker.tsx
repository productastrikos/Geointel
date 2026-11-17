import { CheckCircle2, Clock, XCircle, RefreshCw } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useApproveAssistanceRequest, useRequestAlternative } from '../../api/queries';
import { useCan } from '../../auth/authStore';
import { fmtSimTime } from '../../lib/format';
import type { AssistanceRequest, AssistanceRequestStatus } from '@shared';

const STEPS: AssistanceRequestStatus[] = ['requested', 'approved', 'mobilising', 'deployed', 'completed'];
const STEP_LABEL: Record<AssistanceRequestStatus, string> = {
  requested: 'Requested', approved: 'Approved', mobilising: 'Mobilising', deployed: 'Deployed',
  completed: 'Completed', rejected: 'Rejected', unavailable: 'Unavailable',
};

/** A simple status-sequence stepper with timestamps — the request's own `history` is the single
 * source of truth, never re-derived or guessed from elsewhere. */
export function RequestTracker({ request }: { request: AssistanceRequest }) {
  const hazardMode = useStore((s) => s.hazardMode);
  const canApprove = useCan('approveAssistanceRequest');
  const approve = useApproveAssistanceRequest();
  const alternative = useRequestAlternative();

  const terminal = request.status === 'rejected' || request.status === 'unavailable';
  const chosen = request.chosenOptionIndex !== undefined ? request.routeOptions[request.chosenOptionIndex] : undefined;
  const historyByStatus = new Map(request.history.map((h) => [h.status, h]));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <strong style={{ fontSize: 12.5 }}>{request.id} · {request.assistanceTypeLabel}</strong>
        <span style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>{request.requestingAgency}</span>
      </div>
      <p style={{ fontSize: 11.5, color: 'var(--app-text-muted)', margin: '4px 0' }}>{request.reason}</p>

      {!terminal ? (
        <div style={{ display: 'flex', gap: 4, margin: '8px 0', flexWrap: 'wrap' }}>
          {STEPS.map((step, i) => {
            const stepIdx = STEPS.indexOf(request.status);
            const done = i <= stepIdx;
            const h = historyByStatus.get(step);
            return (
              <div key={step} className={`status-chip status-chip-${done ? 'success' : 'neutral'}`} title={h ? fmtSimTime(h.at) : undefined}>
                {done ? <CheckCircle2 size={10} /> : <Clock size={10} />} {STEP_LABEL[step]}
              </div>
            );
          })}
        </div>
      ) : (
        <div className={`status-chip status-chip-${request.status === 'rejected' ? 'danger' : 'warning'}`} style={{ margin: '8px 0' }}>
          <XCircle size={10} /> {STEP_LABEL[request.status]}
        </div>
      )}

      {chosen && (
        <div className="kv" style={{ fontSize: 11 }}>
          <dt>Assigned resource</dt><dd>{chosen.resourceName} ({chosen.agency})</dd>
          <dt>ETA</dt><dd>{Number(chosen.etaHrs).toFixed(1)}h (mobilisation {Number(chosen.mobilisationHrs).toFixed(1)}h + travel {Number(chosen.travelHrs).toFixed(1)}h)</dd>
          {request.outcome && <><dt>Outcome</dt><dd style={{ textTransform: 'capitalize' }}>{request.outcome}</dd></>}
        </div>
      )}

      <div style={{ fontSize: 10.5, color: 'var(--app-text-faint)', marginTop: 4 }}>
        {request.history.map((h, i) => (
          <div key={i}>{fmtSimTime(h.at)} — {STEP_LABEL[h.status]}{h.note ? ` · ${h.note}` : ''}</div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        {request.status === 'requested' && canApprove && (
          <button
            className="app-primary-btn btn-sm" type="button" disabled={approve.isPending}
            onClick={() => approve.mutate({ scenarioHazard: hazardMode, requestId: request.id })}
          >
            <CheckCircle2 size={12} /> Approve
          </button>
        )}
        {terminal && (
          <button
            className="app-control-btn btn-sm" type="button" disabled={alternative.isPending}
            onClick={() => alternative.mutate({ scenarioHazard: hazardMode, requestId: request.id })}
          >
            <RefreshCw size={12} /> Try next alternative
          </button>
        )}
      </div>
    </div>
  );
}
