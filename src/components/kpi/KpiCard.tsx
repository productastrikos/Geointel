import { ChevronRight, Table2 } from 'lucide-react';
import { useStore, type KpiOpen } from '../../store/uiStore';
import { ProvenanceChip, KpiStatusBadge, TrendArrow } from './badges';

export function KpiCard(p: KpiOpen & { foot?: string; trend?: React.ReactNode }) {
  const kpiOpen = useStore((s) => s.kpiOpen);
  const openKpi = useStore((s) => s.openKpi);
  const isOpen = kpiOpen?.id === p.id;

  return (
    <button
      type="button"
      className={`kpi-card ${isOpen ? 'is-open' : ''}`}
      onClick={() => openKpi(p)}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      aria-label={`${p.label}: ${p.value}${p.unit ? ' ' + p.unit : ''}. Open details`}
    >
      <div className="kpi-top">
        <span className="kpi-label">{p.label}</span>
        <span className={`kpi-icon tone-${p.tone ?? 'accent'} ${p.ai ? 'is-ai' : ''}`}>{p.icon}</span>
      </div>
      <div className="kpi-value-row">
        <div className="kpi-value astk-numeric">
          {p.displayType === 'table' && <Table2 size={16} style={{ marginRight: 6, color: 'var(--app-text-faint)' }} />}
          {p.value}{p.unit ? <span style={{ fontSize: 16, marginLeft: 4, color: 'var(--app-text-faint)' }}>{p.unit}</span> : null}
        </div>
        {p.trend ?? (p.trendDirection && <TrendArrow direction={p.trendDirection} pct={p.trendPct} />)}
      </div>
      {(p.status || p.provenance) && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2, marginBottom: 2 }}>
          {p.status && <KpiStatusBadge status={p.status} />}
          {p.provenance && <ProvenanceChip provenance={p.provenance} />}
        </div>
      )}
      <div className="kpi-foot">
        <span className="kpi-foot-text">{p.foot ?? p.sub}</span>
        <span className="kpi-more">Details <ChevronRight size={12} /></span>
      </div>
    </button>
  );
}
