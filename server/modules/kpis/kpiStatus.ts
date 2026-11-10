// The real implementation is isomorphic (simulation/kpiStatus.ts) so the alert engine
// (simulation/alerts.ts) can call the exact same status function the card/drawer/API use — this file
// stays only so every existing server import path keeps working unchanged.
export { computeKpiStatus, trendDirection, trendPct } from '@simulation';
export type { KpiStatusResult } from '@simulation';
