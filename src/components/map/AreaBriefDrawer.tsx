import { Fragment } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useAreaBrief } from '../../api/queries';
import { applyDemographicShares } from '../../lib/demographics';
import type { AreaBriefEntityType, AreaBriefStep } from '@simulation';

const SEVERITY_TONE: Record<string, 'danger' | 'warning' | 'info' | 'neutral'> = {
  critical: 'danger', high: 'warning', medium: 'info', low: 'neutral',
};
const ACCESS_LABEL: Record<string, string> = { open: 'Open', damaged: 'Damaged', blocked: 'Blocked', unknown: 'Unknown' };
const STEP_STATUS_LABEL: Record<AreaBriefStep['status'], string> = {
  done: 'Done', in_progress: 'In progress', pending: 'Pending', not_applicable: 'N/A',
};

/**
 * Phase 3 sub-item 1 — the generic "click any map object" plain-language brief, covering the six
 * entity kinds that previously had no equivalent summary (incidents already have IncidentDrawer).
 */
export function AreaBriefDrawer() {
  const hazardMode = useStore((s) => s.hazardMode);
  const areaBriefOpen = useStore((s) => s.areaBriefOpen);
  const closeAreaBrief = useStore((s) => s.closeAreaBrief);
  const entityType = areaBriefOpen?.entityType as AreaBriefEntityType | undefined;
  const { data: brief } = useAreaBrief(hazardMode, entityType, areaBriefOpen?.entityId);

  if (!areaBriefOpen) return null;

  const p = brief?.people;
  const hasPeople = !!p && [p.affected, p.stranded, p.rescued, p.evacuated, p.needingMedical].some((n) => n !== undefined);
  // Age / sex mix of the people at this place, from national-average shares — labelled as an estimate underneath.
  const headcount = p?.affected ?? p?.evacuated;
  const mix = p?.demographicsNote && headcount ? applyDemographicShares(headcount, null) : null;

  return createPortal(
    <>
      <div className="app-drawer-catcher" onClick={closeAreaBrief} />
      <aside className="app-drawer" role="dialog" aria-modal="true" aria-labelledby="area-brief-title" tabIndex={-1}>
        <header className="app-drawer-head">
          <div className="app-drawer-titles">
            <h2 className="app-drawer-title" id="area-brief-title">{brief?.placeName ?? 'Area brief'}</h2>
            {brief && <div className="app-drawer-sub">{brief.headline}</div>}
          </div>
          <button className="icon-btn sm" aria-label="Close" onClick={closeAreaBrief} type="button"><X size={15} /></button>
        </header>
        <div className="app-drawer-body">
          {!brief && <div className="app-empty">Loading…</div>}
          {brief && (
            <>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                <span className={`status-chip status-chip-${SEVERITY_TONE[brief.severity] ?? 'neutral'}`}>{brief.severity}</span>
                <span className="status-chip status-chip-neutral">Road: {ACCESS_LABEL[brief.access.road]}</span>
                <span className="status-chip status-chip-neutral">Air: {ACCESS_LABEL[brief.access.air]}</span>
                <span className="status-chip status-chip-neutral">Water: {ACCESS_LABEL[brief.access.water]}</span>
              </div>

              {brief.details && brief.details.length > 0 && (
                <>
                  <div className="sub-h">Details</div>
                  <div className="kv" style={{ marginBottom: 14 }}>
                    {brief.details.map((d) => <Fragment key={d.label}><dt>{d.label}</dt><dd>{d.value}</dd></Fragment>)}
                  </div>
                </>
              )}

              {hasPeople && <div className="sub-h">People</div>}
              {hasPeople && <div className="kv" style={{ marginBottom: 14 }}>
                {brief.people.affected !== undefined && <><dt>Affected</dt><dd>{brief.people.affected.toLocaleString('en-IN')}</dd></>}
                {brief.people.stranded !== undefined && <><dt>Stranded</dt><dd>{brief.people.stranded.toLocaleString('en-IN')}</dd></>}
                {brief.people.rescued !== undefined && <><dt>Rescued</dt><dd>{brief.people.rescued.toLocaleString('en-IN')}</dd></>}
                {brief.people.evacuated !== undefined && <><dt>Evacuated / sheltered</dt><dd>{brief.people.evacuated.toLocaleString('en-IN')}</dd></>}
                {brief.people.needingMedical !== undefined && <><dt>Needing medical</dt><dd>{brief.people.needingMedical.toLocaleString('en-IN')}</dd></>}
                {mix && (
                  <>
                    <dt>Women</dt><dd>{mix.women.toLocaleString('en-IN')}</dd>
                    <dt>Children under 15</dt><dd>{(mix.children0to4 + mix.children5to14).toLocaleString('en-IN')}</dd>
                    <dt>Elderly 60+</dt><dd>{mix.elderly60Plus.toLocaleString('en-IN')}</dd>
                    <dt>Pregnant women</dt><dd>{mix.pregnantWomen.toLocaleString('en-IN')}</dd>
                    <dt>With disabilities</dt><dd>{mix.personsWithDisabilities.toLocaleString('en-IN')}</dd>
                  </>
                )}
              </div>}
              {hasPeople && brief.people.demographicsNote && (
                <div style={{ fontSize: 11.5, color: 'var(--app-text-faint)', margin: '-6px 0 16px' }}>{brief.people.demographicsNote}</div>
              )}

              <div className="sub-h">Next steps</div>
              <ol className="list-plain" style={{ marginBottom: 16 }}>
                {brief.steps.map((s) => (
                  <li key={s.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--app-border-soft)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: 12.5 }}>{s.label}</strong>
                      <span className="status-chip status-chip-neutral" style={{ fontSize: 10.5 }}>{STEP_STATUS_LABEL[s.status]}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--app-text-faint)', marginTop: 2 }}>{s.detail}</div>
                  </li>
                ))}
              </ol>

              <div className="sub-h">Event timeline</div>
              {brief.timeline.length === 0 ? (
                <div className="app-empty" style={{ fontSize: 12 }}>No recorded events for this place yet.</div>
              ) : (
                <ul className="list-plain">
                  {brief.timeline.slice().reverse().map((e, i) => (
                    <li key={i} style={{ fontSize: 11.5, padding: '4px 0', color: 'var(--app-text-faint)' }}>
                      <span style={{ textTransform: 'capitalize', color: 'var(--app-text)' }}>{e.label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </aside>
    </>,
    document.body,
  );
}
