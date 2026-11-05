import type { KpiTileDef } from '@shared';

/**
 * These five counts move out of the headline grid into their own
 * "Operational counts" row — they're scale indicators (how much is
 * deployed/logged), not health signals, so they read better grouped
 * together than mixed in with status-bearing KPIs.
 */
export const OPERATIONAL_COUNT_KEYS = new Set([
  'teams_deployed',
  'personnel_deployed',
  'total_available_resources',
  'relief_missions',
  'total_missions_conducted',
]);

export interface KpiTiers<T extends { id: string }> {
  headline: T[];
  operational: T[];
  more: T[];
}

/** Splits a module's KPI list into headline / operational-counts / more-indicators, preserving catalog order within each group. */
export function partitionKpis<T extends { id: string }>(kpis: T[], headlineCount = 7): KpiTiers<T> {
  const operational: T[] = [];
  const rest: T[] = [];
  for (const k of kpis) {
    (OPERATIONAL_COUNT_KEYS.has(k.id) ? operational : rest).push(k);
  }
  return { headline: rest.slice(0, headlineCount), operational, more: rest.slice(headlineCount) };
}

export type { KpiTileDef };
