import { Radio, Clock, UserRound, Calculator, FlaskConical } from 'lucide-react';
import type { Tone } from '../../store/uiStore';
import type { ProvenanceType, KpiStatusValue, TrendDirection, KpiPolarity } from '@shared';
import { RagLabel } from '../ui/Primitives';
import { trendTone } from '../../lib/kpiTrend';
import { fmtTrendPct } from '../../lib/format';

const PROVENANCE_CONFIG: Record<ProvenanceType, { label: string; icon: typeof Radio; tone: Tone }> = {
  live: { label: 'Live', icon: Radio, tone: 'success' },
  periodic: { label: 'Periodic', icon: Clock, tone: 'info' },
  manual: { label: 'Manual', icon: UserRound, tone: 'neutral' },
  simulated: { label: 'Internal', icon: FlaskConical, tone: 'warning' },
  derived: { label: 'Internal calculation', icon: Calculator, tone: 'accent' },
};

/** Every KPI/row carries one of these (brief §2) — in this PoC it is always Internal or Internal calculation, never Live. */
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

/** Status is computed from the KPI's polarity/target/thresholds via the one shared rule (brief §5) —
 * server-side at REST-load time, or live client-side off the same rule (`liveStatusFor` in
 * `lib/kpiTrend.ts`) once a WS value exists — never a second, independently-drifting copy of it. */
export function KpiStatusBadge({ status, title }: { status: KpiStatusValue; title?: string }) {
  const cfg = KPI_STATUS_CONFIG[status];
  return <span title={title}><RagLabel rag={cfg.rag} text={cfg.label} /></span>;
}

const TONE_CLASS: Record<ReturnType<typeof trendTone>, string> = {
  good: 'is-good', watch: 'is-watch', bad: 'is-bad', neutral: 'is-flat',
};

/**
 * Arrow direction is purely informational (▲/▼/–); the badge's colour is the good/watch/bad/neutral
 * rule from `trendTone` — never colour alone, the sign + magnitude text is always shown too.
 */
export function TrendArrow({
  direction, pct, status, polarity, comparisonPeriodLabel,
}: {
  direction: TrendDirection; pct?: number; status?: KpiStatusValue; polarity?: KpiPolarity; comparisonPeriodLabel?: string;
}) {
  // One decision, not two disagreeing ones: whether this reads as "no change" is decided by the same
  // rule `fmtTrendPct` itself uses (|pct| < 0.05), not a second, looser "direction === 'flat'" check —
  // that mismatch is exactly what used to pair a flat dash with a real, nonzero "+0.1%" text. When
  // there genuinely is a change, the arrow always matches the real sign of `pct`, never the stale
  // `direction` classification alone.
  const text = pct !== undefined ? fmtTrendPct(pct) : undefined;
  const noChange = text === 'No change' || (text === undefined && direction === 'flat');
  const isUp = pct !== undefined ? pct > 0 : direction === 'up';
  const tone = status && polarity ? trendTone({ status, direction, trendPct: pct ?? 0, polarity }) : 'neutral';
  return (
    <span className={`trend-badge ${TONE_CLASS[tone]}`} title={comparisonPeriodLabel ? `vs ${comparisonPeriodLabel}` : undefined}>
      {noChange ? 'No change' : `${isUp ? '▲' : '▼'} ${text ?? ''}`}
    </span>
  );
}
