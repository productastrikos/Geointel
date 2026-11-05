import { Sparkles, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAdvisories } from '../../api/queries';
import { useStore } from '../../store/uiStore';

export function OverviewAdvisoryPanel() {
  const hazardMode = useStore((s) => s.hazardMode);
  const navigate = useNavigate();
  const { data } = useAdvisories(hazardMode);

  if (!data) return null;

  return (
    <div className="astk-panel is-flush overview-advisory">
      <div className="panel-head" style={{ padding: '16px 18px 0' }}>
        <div>
          <div className="astk-eyebrow">Where problems keep coming back, what to deal with first, and why</div>
          <h3 className="panel-title adv-panel-title"><Sparkles size={14} /> AI Advisory</h3>
        </div>
        <button className="app-ghost-btn btn-sm" onClick={() => navigate('/after-action?tab=drawbacks')} type="button">
          Full advisory <ChevronRight size={12} />
        </button>
      </div>
      <ul className="adv-summary" style={{ padding: '10px 18px 0' }}>
        <li>{data.gapCount} operational gaps are being tracked for this scenario.</li>
        <li>{data.criticalDistrictCount} districts show a high or critical relief gap right now.</li>
      </ul>
      <div className="adv-strip">
        {data.topGaps.map((g) => (
          <button className="adv-card" key={g.id} onClick={() => navigate('/after-action?tab=drawbacks')} type="button">
            <div className="top">
              <span className="t">{g.title}</span>
              <span className={`status-chip status-chip-${g.severity === 'critical' ? 'danger' : g.severity === 'high' ? 'warning' : 'info'}`}>{g.severity}</span>
            </div>
            <span className="h">{g.location}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
