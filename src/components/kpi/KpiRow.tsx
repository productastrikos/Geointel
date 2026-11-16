import type { KpiTileDef } from '@shared';
import { KpiCard } from './KpiCard';
import { MoreIndicators } from './MoreIndicators';
import { partitionKpis } from '../../lib/kpiTiers';
import { fmtOf, pluralizeUnit } from '../../lib/format';
import { useStore } from '../../store/uiStore';
import { useSimKpis, useSimKpiHistory, useSimTick } from '../../store/simulationStore';
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber';
import { liveTrendFor, liveStatusFor, type KpiHistoryEntry } from '../../lib/kpiTrend';

/** One KPI card whose numeric value eases toward the latest live engine reading (falling back to the REST-polled value before the first WS message arrives). Its trend badge and status are likewise
 * recomputed live from the same rolling tick history whenever a live reading exists, so neither one can sit stale while the number underneath it keeps changing (see `lib/kpiTrend.ts`). */
function LiveKpiCard({ k, icons, defaultIcon: DefaultIcon, liveValue, kpiHistory, currentTick }: {
  k: KpiTileDef; icons: Record<string, any>; defaultIcon: any; liveValue?: number;
  kpiHistory: KpiHistoryEntry[]; currentTick: number;
}) {
  const Icon = icons[k.id] ?? DefaultIcon;
  const fmt = fmtOf(k.fmt);
  const target = liveValue ?? k.value;
  const animated = useAnimatedNumber(target);
  const displayed = k.fmt === 'full' ? animated : Math.round(animated);

  const liveTrend = liveValue !== undefined ? liveTrendFor(kpiHistory, currentTick, k.id, liveValue) : null;
  const liveStatus = liveValue !== undefined
    ? liveStatusFor(k.label, liveValue, k.unit, k.polarity, k.target, k.thresholdWarning, k.thresholdCritical)
    : null;

  return (
    <KpiCard
      id={k.id} label={k.label} value={fmt(displayed)} unit={k.unit ? pluralizeUnit(k.unit, displayed) : undefined} tone={k.tone}
      icon={<Icon size={16} />} foot={k.footText} status={liveStatus ?? k.status} provenance={k.provenance}
      trendDirection={liveTrend?.direction ?? k.trendDirection} trendPct={liveTrend?.pct ?? k.trendPct}
      displayType={k.displayType} insightKind={k.insightKind}
      description={k.description} rawValue={displayed} target={k.target} polarity={k.polarity}
      thresholdWarning={k.thresholdWarning} thresholdCritical={k.thresholdCritical}
      comparisonPeriodLabel={liveTrend ? `~60 ticks ago` : k.comparisonPeriodLabel} fmt={k.fmt}
      sourceEntity={k.sourceEntity} sourceDocument={k.sourceDocument}
    />
  );
}

/**
 * Renders a module's KPI cards in three tiers: headline (6-8 cards), the
 * shared "Operational counts" row (Teams/Personnel/Resources/Missions
 * deployed-and-logged counts), and the rest collapsed under "More indicators".
 * Every card's value reads live off the simulation store, ticking up smoothly
 * every second rather than jumping on each slower REST refetch.
 */
export function KpiRow({ kpis, icons, defaultIcon, headlineCount = 7 }: {
  kpis: KpiTileDef[];
  icons: Record<string, any>;
  defaultIcon: any;
  headlineCount?: number;
}) {
  const hazardMode = useStore((s) => s.hazardMode);
  const liveKpis = useSimKpis(hazardMode);
  const kpiHistory = useSimKpiHistory(hazardMode);
  const currentTick = useSimTick(hazardMode);
  const { headline, operational, more } = partitionKpis(kpis, headlineCount);

  function renderGroup(group: KpiTileDef[]) {
    return group.map((k) => (
      <LiveKpiCard
        key={k.id} k={k} icons={icons} defaultIcon={defaultIcon} liveValue={liveKpis[k.id]}
        kpiHistory={kpiHistory} currentTick={currentTick}
      />
    ));
  }

  return (
    <>
      <div className="kpi-row">{renderGroup(headline)}</div>
      {operational.length > 0 && (
        <>
          <div className="sub-h">Operational counts</div>
          <div className="kpi-row kpi-row-operational">{renderGroup(operational)}</div>
        </>
      )}
      <MoreIndicators count={more.length}>{renderGroup(more)}</MoreIndicators>
    </>
  );
}
