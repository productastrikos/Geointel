import { Fragment, type ReactNode } from 'react';
import { Info, AlertTriangle, AlertOctagon, CheckCircle2, Sparkles } from 'lucide-react';
import type { Tone } from '../../store/uiStore';

export function Panel({
  title, eyebrow, actions, children, flush, className = '', tone,
}: { title?: string; eyebrow?: string; actions?: ReactNode; children: ReactNode; flush?: boolean; className?: string; tone?: 'danger' | 'warning' }) {
  return (
    <div className={`astk-panel ${flush ? 'is-flush' : ''} ${tone ? `tone-${tone}` : ''} ${className}`}>
      {(title || actions) && (
        <div className="panel-head">
          <div>
            {eyebrow && <div className="astk-eyebrow">{eyebrow}</div>}
            {title && <h3 className="panel-title">{title}</h3>}
          </div>
          {actions && <div className="panel-actions">{actions}</div>}
        </div>
      )}
      <div className={flush ? '' : 'panel-body'}>{children}</div>
    </div>
  );
}

export function StatusChip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`status-chip status-chip-${tone}`}>{children}</span>;
}

export function TrendBadge({ pct, good }: { pct: number; good: boolean }) {
  const flat = Math.abs(pct) < 0.05;
  return (
    <span className={`trend-badge ${flat ? 'is-flat' : good ? 'is-good' : 'is-bad'}`}>
      {flat ? '' : pct > 0 ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

export function RagLabel({ rag, text }: { rag: 'normal' | 'warning' | 'critical' | 'neutral'; text?: string }) {
  return <span className={`rag-label rag-${rag}`}>{text ?? rag.toUpperCase()}</span>;
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="app-empty">
      <div className="app-empty-icon">{icon ?? <Info size={44} />}</div>
      <div className="app-empty-title">{title}</div>
      {text && <div className="app-empty-text">{text}</div>}
      {action}
    </div>
  );
}

export function Callout({ tone, title, children }: { tone: 'info' | 'warning' | 'danger' | 'success' | 'advisory' | 'teal'; title: string; children?: ReactNode }) {
  const Icon = tone === 'danger' ? AlertOctagon : tone === 'warning' ? AlertTriangle : tone === 'success' ? CheckCircle2 : tone === 'advisory' ? Sparkles : Info;
  return (
    <div className={`callout callout-${tone}`}>
      <div className="callout-icon"><Icon size={16} /></div>
      <div>
        <div className="callout-title">{title}</div>
        {children && <div className="callout-body">{children}</div>}
      </div>
    </div>
  );
}

export function ProgressBar({ pct, tone }: { pct: number; tone?: Tone }) {
  const t = tone ?? (pct >= 90 ? 'danger' : pct >= 70 ? 'warning' : 'success');
  return (
    <div className="progress-track">
      <div className="progress-fill" style={{ width: `${Math.min(100, pct)}%`, background: `var(--app-${t})` }} />
    </div>
  );
}

export function StatGrid({ items }: { items: { label: string; value: string; sub?: string }[] }) {
  return (
    <div className="stat-grid">
      {items.map((it) => (
        <div className="stat" key={it.label}>
          <div className="stat-label">{it.label}</div>
          <div className="stat-value astk-numeric">{it.value}</div>
          {it.sub && <div className="stat-sub">{it.sub}</div>}
        </div>
      ))}
    </div>
  );
}

export function Kv({ rows }: { rows: { k: string; v: ReactNode }[] }) {
  return (
    <dl className="kv">
      {rows.map((r) => (
        <Fragment key={r.k}>
          <dt>{r.k}</dt>
          <dd>{r.v}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function SegmentedControl<T extends string>({ value, onChange, options, disabled }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; disabled?: T[] }) {
  return (
    <div className="app-timeframe-control" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          disabled={disabled?.includes(o.value)}
          className={`app-timeframe-btn ${value === o.value ? 'is-active' : ''}`}
          onClick={() => onChange(o.value)}
          type="button"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="app-tabs">
      {options.map((o) => (
        <button key={o.value} className={`app-tab ${value === o.value ? 'is-active' : ''}`} onClick={() => onChange(o.value)} type="button">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Timeline({ items }: { items: { text: string; meta: string }[] }) {
  return (
    <ul className="timeline">
      {items.map((it, i) => (
        <li key={i}>
          <span className="tl-dot" />
          <div>
            <div className="tl-text">{it.text}</div>
            <div className="tl-meta">{it.meta}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}
