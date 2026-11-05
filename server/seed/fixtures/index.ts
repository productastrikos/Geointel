import type { HazardMode, ScenarioData } from '@shared';
import { cyclone } from './cyclone.js';
import { flood } from './flood.js';
import { landslide } from './landslide.js';
import { seismic } from './seismic.js';

// 'kpis' is omitted: KPIs now come entirely from the catalog in seed/kpiCatalog.ts + seed/kpiValues.ts,
// not from these hand-authored fixtures (which predate the full KPI contract).
export const fixtures: Record<HazardMode, Omit<ScenarioData, 'kpis'>> = { cyclone, flood, landslide, seismic };
