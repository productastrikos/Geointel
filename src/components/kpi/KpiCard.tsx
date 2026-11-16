import { ChevronRight, Info, Table2 } from 'lucide-react';
import { useStore, type KpiOpen } from '../../store/uiStore';
import { KpiStatusBadge, TrendArrow } from './badges';
import { fmtOf, fmtUnit } from '../../lib/format';
import { SourcePopover } from '../ui/SourcePopover';
import type { KpiPolarity } from '@shared';

interface ThresholdSegment {
  tone: 'good' | 'watch' | 'bad';
  label: string;
  active: boolean;
}

/** The threshold line's 3 coloured segments, in ascending-value order, respecting polarity — the
 * middle segment is a closed range, the two ends are open ("≤ x" / "> y"). `target_band` shows
 * distance-from-target bands instead, since it has no single "good direction". */
function thresholdSegments(
  polarity: KpiPolarity, warning: number, critical: number, target: number | undefined,
  rawValue: number, fmt: (n: number) => string,
): ThresholdSegment[] {
  if (polarity === 'target_band' && target !== undefined) {
    const wDist = Math.abs(warning - target);
    const cDist = Math.abs(critical - target);
    const deviation = Math.abs(rawValue - target);
    return [
      { tone: 'good', label: `± ${fmt(wDist)} of ${fmt(target)}`, active: deviation < wDist },
      { tone: 'watch', label: `± ${fmt(cDist)}`, active: deviation >= wDist && deviation < cDist },
      { tone: 'bad', label: 'beyond', active: deviation >= cDist },
    ];
  }
  if (polarity === 'higher_better') {
    return [
      { tone: 'bad', label: `≤ ${fmt(critical)}`, active: rawValue <= critical },
      { tone: 'watch', label: `${fmt(critical)}–${fmt(warning)}`, active: rawValue > critical && rawValue <= warning },
      { tone: 'good', label: `> ${fmt(warning)}`, active: rawValue > warning },
    ];
  }
  // lower_better
  return [
    { tone: 'good', label: `≤ ${fmt(warning)}`, active: rawValue <= warning },
    { tone: 'watch', label: `${fmt(warning)}–${fmt(critical)}`, active: rawValue > warning && rawValue <= critical },
    { tone: 'bad', label: `> ${fmt(critical)}`, active: rawValue > critical },
  ];
}

function ThresholdLine({ p }: { p: KpiOpen }) {
  if (p.polarity === undefined || p.polarity === 'neutral' || p.thresholdWarning === undefined || p.thresholdCritical === undefined) return null;
  const fmt = fmtOf(p.fmt ?? 'count');
  const segments = thresholdSegments(p.polarity, p.thresholdWarning, p.thresholdCritical, p.target, p.rawValue ?? 0, fmt);
  return (
    <div className="kpi-threshold-line">
      {segments.map((s, i) => (
        <span key={i} className={`kpi-threshold-seg tone-${s.tone} ${s.active ? 'is-active' : ''}`}>
          <span className="kpi-threshold-dot" />{s.label}
        </span>
      ))}
    </div>
  );
}

export function KpiCard(p: KpiOpen & { foot?: string; trend?: React.ReactNode }) {
  const kpiOpen = useStore((s) => s.kpiOpen);
  const openKpi = useStore((s) => s.openKpi);
  const isOpen = kpiOpen?.id === p.id;
  const fmt = fmtOf(p.fmt ?? 'count');

  return (
    <button
      type="button"
      className={`kpi-card ${isOpen ? 'is-open' : ''}`}
      onClick={() => openKpi(p)}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      aria-label={`${p.label}: ${p.unit && !String(p.value).trim().endsWith(p.unit) ? `${p.value} ${p.unit}` : p.value}. Open details`}
    >
      <div className="kpi-top">
        <span className={`kpi-icon tone-${p.tone ?? 'accent'} ${p.ai ? 'is-ai' : ''}`}>{p.icon}</span>
        <span className="kpi-label">{p.label}</span>
        {p.description && (
          <span className="kpi-info-icon" title={p.description}><Info size={12} aria-hidden="true" /></span>
        )}
        {p.sourceEntity && p.sourceDocument && (
          <SourcePopover entity={p.sourceEntity} document={p.sourceDocument} provenance={p.provenance ?? 'derived'} label={p.label} />
        )}
        {p.trend ?? (p.trendDirection && (
          <TrendArrow
            direction={p.trendDirection} pct={p.trendPct} status={p.status} polarity={p.polarity}
            comparisonPeriodLabel={p.comparisonPeriodLabel}
          />
        ))}
      </div>
      <div className="kpi-value-row">
        <div className="kpi-value astk-numeric">
          {p.displayType === 'table' && <Table2 size={16} style={{ marginRight: 6, color: 'var(--app-text-faint)' }} />}
          {p.value}{p.unit && !String(p.value).trim().endsWith(p.unit) ? <span className="kpi-unit">{p.unit}</span> : null}
        </div>
        {p.target !== undefined && <span className="kpi-target">Target {fmtUnit(fmt(p.target), p.target, p.unit)}</span>}
      </div>
      {p.description && <div className="kpi-description">{p.description}</div>}
      <ThresholdLine p={p} />
      <div className="kpi-foot">
        {p.status && <KpiStatusBadge status={p.status} />}
        <span className="kpi-more">View details <ChevronRight size={12} /></span>
      </div>
    </button>
  );
}
