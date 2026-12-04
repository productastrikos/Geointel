import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useSimAlerts, useSimTick } from '../../store/simulationStore';
import { StatusChip, EmptyState } from '../ui/Primitives';
import type { AlertRecord, AlertSeverityValue, KpiModule } from '@shared';

const SEVERITIES: AlertSeverityValue[] = ['critical', 'high', 'medium', 'info'];
const SEVERITY_TONE: Record<AlertSeverityValue, 'danger' | 'warning' | 'info' | 'neutral'> = {
  critical: 'danger', high: 'warning', medium: 'info', info: 'neutral',
};
const SEVERITY_LABEL: Record<AlertSeverityValue, string> = { critical: 'Critical', high: 'High', medium: 'Medium', info: 'Info' };
const SEVERITY_RANK: Record<AlertSeverityValue, number> = { info: 0, medium: 1, high: 2, critical: 3 };
const TOP_N = 5;

/** A friendly, plural-aware name for a group of alerts sharing the same rule — "Supplies running
 * low" rather than showing four almost-identical "ST1 below 2 days of cover" rows side by side. */
const RULE_GROUP_LABEL: Record<string, string> = {
  stock_low: 'Supplies running low', sensor_offline: 'Sensors offline', road_blocked: 'Roads blocked',
  infra_damaged: 'Infrastructure damaged', convoy_delayed: 'Convoys delayed', team_overduty: 'Teams over duty hours',
  shelter_overcrowded: 'Shelters over capacity', request_overdue: 'Requests overdue', aftershock: 'Aftershocks',
  kpi_critical: 'KPIs at critical level', aftershock_outlook: 'Aftershock outlook', quake_rain_slope: 'Landslide risk (quake + rain)',
  rain_threshold: 'Rainfall limit', felt_tremor: 'Felt tremors',
};

interface AlertRow {
  key: string;
  severity: AlertSeverityValue;
  title: string;
  place?: string;
  status: AlertRecord['status'];
  raisedAtTick: number;
  members: AlertRecord[];
}

/** Groups same-rule alerts (2+) into one row — "Supplies running low (4 items)" instead of 4 nearly
 * identical rows — and deduplicates anything that's somehow double-raised under the same dedupeKey. */
function groupAlerts(alerts: AlertRecord[]): AlertRow[] {
  const byDedupe = new Map<string, AlertRecord>();
  for (const a of alerts) byDedupe.set(a.dedupeKey, a); // de-dupe repeats, keep latest
  const deduped = [...byDedupe.values()];

  const byRule = new Map<string, AlertRecord[]>();
  for (const a of deduped) {
    const list = byRule.get(a.rule) ?? [];
    list.push(a);
    byRule.set(a.rule, list);
  }

  const rows: AlertRow[] = [];
  for (const [rule, members] of byRule) {
    if (members.length === 1) {
      const a = members[0];
      rows.push({ key: a.id, severity: a.severity, title: a.title, place: a.place, status: a.status, raisedAtTick: a.raisedAtTick, members: [a] });
      continue;
    }
    const worst = [...members].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity])[0];
    const label = RULE_GROUP_LABEL[rule] ?? members[0].title;
    rows.push({
      key: `group:${rule}`, severity: worst.severity, title: `${label} (${members.length} items)`,
      status: members.every((m) => m.status === members[0].status) ? members[0].status : 'new',
      raisedAtTick: Math.max(...members.map((m) => m.raisedAtTick)), members,
    });
  }
  return rows;
}

function ageLabel(raisedAtTick: number, tick: number): string {
  const secs = Math.max(0, tick - raisedAtTick);
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m`;
  return `${Math.floor(secs / 3600)}h`;
}

/**
 * Replaces the old plain "every open alert, unbounded list" panel: a severity summary strip (also
 * filter tabs), the top 5 rows by severity-then-newest with same-rule alerts grouped into one
 * expandable row, and a "View all N" link into the full Alert Center. Mirrors `AttentionBanner`'s own
 * module-scoping convention: pass no `module` to see every alert for this hazard.
 */
export function AlertsSummaryCard({ module }: { module?: KpiModule }) {
  const hazardMode = useStore((s) => s.hazardMode);
  const openAlert = useStore((s) => s.openAlert);
  const openAlertsOverview = useStore((s) => s.openAlertsOverview);
  const allAlerts = useSimAlerts(hazardMode);
  const tick = useSimTick(hazardMode);
  const [severityFilter, setSeverityFilter] = useState<AlertSeverityValue | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const open = useMemo(
    () => allAlerts.filter((a) => a.status !== 'resolved').filter((a) => !module || a.module === module),
    [allAlerts, module],
  );
  const counts = useMemo(() => {
    const out: Record<AlertSeverityValue, number> = { critical: 0, high: 0, medium: 0, info: 0 };
    for (const a of open) out[a.severity] += 1;
    return out;
  }, [open]);

  const filtered = severityFilter ? open.filter((a) => a.severity === severityFilter) : open;
  const rows = useMemo(
    () => groupAlerts(filtered).sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.raisedAtTick - a.raisedAtTick),
    [filtered],
  );
  const topRows = rows.slice(0, TOP_N);

  function toggleExpand(key: string) {
    setExpanded((s) => { const next = new Set(s); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  }

  return (
    <div className="alerts-summary-card">
      <div className="alerts-summary-strip" role="tablist" aria-label="Filter alerts by severity">
        <button type="button" className={`alerts-summary-chip ${severityFilter === null ? 'is-active' : ''}`} onClick={() => setSeverityFilter(null)}>
          All <span className="alerts-summary-chip-count">{open.length}</span>
        </button>
        {SEVERITIES.map((sev) => (
          <button
            key={sev} type="button" className={`alerts-summary-chip tone-${SEVERITY_TONE[sev]} ${severityFilter === sev ? 'is-active' : ''}`}
            onClick={() => setSeverityFilter((s) => (s === sev ? null : sev))}
          >
            {SEVERITY_LABEL[sev]} <span className="alerts-summary-chip-count">{counts[sev]}</span>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No open alerts" text="Nothing currently needs attention for this scenario." />
      ) : (
        <div className="alerts-summary-rows">
          {topRows.map((row) => {
            const isGroup = row.members.length > 1;
            const isExpanded = expanded.has(row.key);
            return (
              <div key={row.key} className="alerts-summary-row-wrap">
                <button
                  type="button" className="alerts-summary-row"
                  onClick={() => (isGroup ? toggleExpand(row.key) : openAlert(row.members[0].id))}
                >
                  <span className={`alerts-summary-dot tone-${SEVERITY_TONE[row.severity]}`} aria-hidden="true" />
                  <span className="alerts-summary-row-title">{row.title}</span>
                  <span className="alerts-summary-row-place">{row.place ?? (isGroup ? `${row.members.length} locations` : '—')}</span>
                  <span className="alerts-summary-row-age">{ageLabel(row.raisedAtTick, tick)}</span>
                  <StatusChip tone={SEVERITY_TONE[row.severity]}>{row.status}</StatusChip>
                  {isGroup ? (isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : <ChevronRight size={14} />}
                </button>
                {isGroup && isExpanded && (
                  <div className="alerts-summary-group-members">
                    {row.members.map((m) => (
                      <button key={m.id} type="button" className="alerts-summary-row is-member" onClick={() => openAlert(m.id)}>
                        <span className={`alerts-summary-dot tone-${SEVERITY_TONE[m.severity]}`} aria-hidden="true" />
                        <span className="alerts-summary-row-title">{m.title}</span>
                        <span className="alerts-summary-row-place">{m.place ?? '—'}</span>
                        <span className="alerts-summary-row-age">{ageLabel(m.raisedAtTick, tick)}</span>
                        <StatusChip tone={SEVERITY_TONE[m.severity]}>{m.status}</StatusChip>
                        <ChevronRight size={14} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {rows.length > 0 && (
        <button type="button" className="alerts-summary-viewall" onClick={openAlertsOverview}>
          View all {open.length} <ChevronRight size={13} />
        </button>
      )}
    </div>
  );
}
