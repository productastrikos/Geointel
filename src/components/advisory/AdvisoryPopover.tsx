import { useRef, useEffect } from 'react';
import { Sparkles, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store/uiStore';
import { useAdvisories } from '../../api/queries';

export function AdvisoryPopover({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const hazardMode = useStore((s) => s.hazardMode);
  const { data } = useAdvisories(hazardMode);
  const navigate = useNavigate();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const now = new Date();
  if (!data) return null;

  return (
    <div className="adv-pop" ref={ref}>
      <div className="adv-pop-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={14} style={{ color: 'var(--app-advisory-soft)' }} />
          <strong style={{ fontFamily: 'Lexend Deca', fontSize: 13 }}>AI Advisory</strong>
          <span style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>Updated {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <button className="app-ghost-btn btn-sm" type="button" onClick={() => { onClose(); navigate('/after-action?tab=drawbacks'); }}>
          Full advisory <ChevronRight size={12} />
        </button>
      </div>
      <ul className="adv-summary">
        <li>{data.gapCount} operational gaps are being tracked across the response.</li>
        <li>{data.criticalDistrictCount} districts show high or critical relief gaps.</li>
      </ul>
      <div className="adv-section-label">Deal with first</div>
      <ul className="adv-list">
        {data.topGaps.map((g, i) => (
          <li className="adv-row" key={g.id}>
            <div className="adv-head">
              <span className="adv-rank">{i + 1}</span>
              <button
                className="adv-main"
                type="button"
                onClick={() => { onClose(); navigate('/after-action?tab=drawbacks'); }}
              >
                <span className="adv-title">{g.title}</span>
                <span className="adv-sub">{g.location} · {g.severity}</span>
              </button>
              <span className={`status-chip status-chip-${g.severity === 'critical' ? 'danger' : g.severity === 'high' ? 'warning' : 'info'}`}>{g.severity}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="adv-section-label">Operations</div>
      <button className="adv-note tone-info" type="button" onClick={onClose}>
        <Sparkles size={14} />
        <span>Shelter occupancy is rising fastest in districts with the lowest relief-delivery rate — consider reallocating stock there first.</span>
      </button>
      <div className="adv-foot">
        <span className="status-chip status-chip-neutral">rules-based · computed server-side</span>
        <span>Ranked from alerts, gaps and relief progress. A supervisor decides the action.</span>
      </div>
    </div>
  );
}
