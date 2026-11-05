import { Radio, Clock, UserRound, Calculator, FlaskConical } from 'lucide-react';
import type { Tone } from '../../store/uiStore';
import type { ProvenanceType, KpiStatusValue, TrendDirection } from '@shared';
import { RagLabel } from '../ui/Primitives';

const PROVENANCE_CONFIG: Record<ProvenanceType, { label: string; icon: typeof Radio; tone: Tone }> = {
  live: { label: 'Live', icon: Radio, tone: 'success' },
  periodic: { label: 'Periodic', icon: Clock, tone: 'info' },
  manual: { label: 'Manual', icon: UserRound, tone: 'neutral' },
  simulated: { label: 'Simulated', icon: FlaskConical, tone: 'warning' },
  derived: { label: 'Derived', icon: Calculator, tone: 'accent' },
};

/** Every KPI/row carries one of these (brief §2) — in this PoC it is always Simulated or Derived, never Live. */
export function ProvenanceChip({ provenance, title }: { provenance: ProvenanceType; title?: string }) {
  const cfg = PROVENANCE_CONFIG[provenance];
  const Icon = cfg.icon;
  return (
    <span className={`status-chip status-chip-${cfg.tone}`} title={title ?? `Data provenance: ${cfg.label}`}>
      <Icon size={10} style={{ marginRight: 3 }} /> {cfg.label}
    </span>
  );
}

const KPI_STATUS_CONFIG: Record<KpiStatusValue, { label: string; rag: 'normal' | 'warning' | 'critical' }> = {
  on_track: { label: 'On Track', rag: 'normal' },
  watch: { label: 'Watch', rag: 'warning' },
  critical: { label: 'Critical', rag: 'critical' },
};

/** Status is computed server-side from the KPI's polarity/target/thresholds (brief §5) — never set client-side. */
export function KpiStatusBadge({ status, title }: { status: KpiStatusValue; title?: string }) {
  const cfg = KPI_STATUS_CONFIG[status];
  return <span title={title}><RagLabel rag={cfg.rag} text={cfg.label} /></span>;
}

export function TrendArrow({ direction, pct }: { direction: TrendDirection; pct?: number }) {
  const symbol = direction === 'up' ? '▲' : direction === 'down' ? '▼' : '—';
  return (
    <span className={`trend-badge ${direction === 'flat' ? 'is-flat' : 'is-neutral'}`}>
      {symbol}{pct !== undefined && direction !== 'flat' ? ` ${Math.abs(pct).toFixed(1)}%` : ''}
    </span>
  );
}
