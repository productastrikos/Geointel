import { useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp } from 'lucide-react';
import { useModuleAdvisories } from '../../api/queries';
import { useStore } from '../../store/uiStore';
import type { KpiModule } from '@shared';

/** Page-level advisory strip: top-3 priority actions for a module, ranked by severity (brief §6). */
export function AdvisoryStrip({ pageId, module }: { pageId: string; module: KpiModule }) {
  const hazardMode = useStore((s) => s.hazardMode);
  const { data } = useModuleAdvisories(hazardMode, module);
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(`ax-adv-open:${pageId}`) === '1'; } catch { return false; }
  });

  if (!data) return null;
  const top = data[0];
  const level = top?.severity === 'critical' ? 'danger' : top?.severity === 'high' ? 'warning' : 'success';

  function toggle() {
    const next = !open;
    setOpen(next);
    try { localStorage.setItem(`ax-adv-open:${pageId}`, next ? '1' : '0'); } catch { /* ignore */ }
  }

  return (
    <div className={`ax-strip axt-${level}`}>
      <div className="ax-strip-head">
        <span className="ax-strip-brand"><Sparkles size={12} /> AI Advisory</span>
        <span className="ax-strip-text">{top ? top.whatIsHappening : 'No unusual activity flagged for this module.'}</span>
        <button className="ax-strip-btn" onClick={toggle} type="button">
          {open ? 'Hide' : `Show ${data.length}`} {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>
      {open && (
        <ul className="ax-strip-list">
          {data.map((a) => (
            <li key={a.id}>
              <span className={`status-chip status-chip-${a.severity === 'critical' ? 'danger' : a.severity === 'high' ? 'warning' : 'info'}`}>{a.severity}</span>
              <span>{a.whatIsHappening}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
