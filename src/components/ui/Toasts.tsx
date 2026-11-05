import { createPortal } from 'react-dom';
import { CheckCircle2, Info, AlertTriangle, AlertOctagon, X } from 'lucide-react';
import { useStore } from '../../store/uiStore';

const ICONS = { success: CheckCircle2, info: Info, warning: AlertTriangle, danger: AlertOctagon };

export function ToastStack() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;
  return createPortal(
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICONS[t.tone];
        return (
          <div className={`toast toast-${t.tone}`} key={t.id}>
            <Icon size={16} style={{ flexShrink: 0, color: `var(--app-${t.tone})` }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="toast-title">{t.title}</div>
              {t.body && <div className="toast-body">{t.body}</div>}
            </div>
            <button className="icon-btn sm" aria-label="Dismiss" onClick={() => dismiss(t.id)} type="button"><X size={12} /></button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
