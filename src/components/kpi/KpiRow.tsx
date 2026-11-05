import type { KpiTileDef } from '@shared';
import { KpiCard } from './KpiCard';
import { MoreIndicators } from './MoreIndicators';
import { partitionKpis } from '../../lib/kpiTiers';
import { fmtOf, pluralizeUnit } from '../../lib/format';
import { useStore } from '../../store/uiStore';
import { useSimKpis } from '../../store/simulationStore';
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber';

/** One KPI card whose numeric value eases toward the latest live engine reading (falling back to the REST-polled value before the first WS message arrives). */
function LiveKpiCard({ k, icons, defaultIcon: DefaultIcon, liveValue }: {
  k: KpiTileDef; icons: Record<string, any>; defaultIcon: any; liveValue?: number;
}) {
  const Icon = icons[k.id] ?? DefaultIcon;
  const fmt = fmtOf(k.fmt);
  const target = liveValue ?? k.value;
  const animated = useAnimatedNumber(target);
  const displayed = k.fmt === 'full' ? animated : Math.round(animated);
  return (
    <KpiCard
      id={k.id} label={k.label} value={fmt(displayed)} unit={k.unit ? pluralizeUnit(k.unit, displayed) : undefined} tone={k.tone}
      icon={<Icon size={16} />} foot={k.footText} status={k.status} provenance={k.provenance}
      trendDirection={k.trendDirection} trendPct={k.trendPct} displayType={k.displayType} insightKind={k.insightKind}
      description={k.description} rawValue={displayed} target={k.target} polarity={k.polarity}
      thresholdWarning={k.thresholdWarning} thresholdCritical={k.thresholdCritical}
      comparisonPeriodLabel={k.comparisonPeriodLabel} fmt={k.fmt}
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
  const { headline, operational, more } = partitionKpis(kpis, headlineCount);

  function renderGroup(group: KpiTileDef[]) {
    return group.map((k) => <LiveKpiCard key={k.id} k={k} icons={icons} defaultIcon={defaultIcon} liveValue={liveKpis[k.id]} />);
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
