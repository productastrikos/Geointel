import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export function PreviewDrawer({ spec, onClose }: { spec: { title: string; body: ReactNode }; onClose: () => void }) {
  return createPortal(
    <>
      <div className="app-drawer-catcher" onClick={onClose} />
      <aside className="app-drawer" role="dialog" aria-modal="true" aria-labelledby="preview-drawer-title" tabIndex={-1}>
        <header className="app-drawer-head">
          <div className="app-drawer-titles">
            <h2 className="app-drawer-title" id="preview-drawer-title">{spec.title}</h2>
            <div className="app-drawer-sub">Record preview</div>
          </div>
          <button className="icon-btn sm" aria-label="Close" onClick={onClose} type="button"><X size={15} /></button>
        </header>
        <div className="app-drawer-body">{spec.body}</div>
      </aside>
    </>,
    document.body,
  );
}
