import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../db.js';
import { ensureEngine } from '../simulation/engine.js';
import { advanceTick, deriveOperationalInsights, liveResponseTimeByDistrict, liveSuppliesDeliveredVsPlanned } from '@simulation';
import type { HazardMode } from '@shared';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const CHECKPOINT_TICKS = [300, 1000, 3000, 6000];

/**
 * Guards against Stage 1's reported bug: Pending deliveries, Blocked routes and Resource shortages
 * sat empty for most of a run (no continuous convoy/road-disruption/stock-shortage flow once the
 * initial scripted activity resolved), and the After-Action charts were static seed JSON that never
 * changed as the scenario advanced.
 */
describe('operational tables and after-action charts stay alive across a long run', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  for (const hazard of HAZARDS) {
    it(`${hazard}: Pending deliveries, Blocked routes and Resource shortages each have at least one row at ticks 300/1000/3000/6000`, async () => {
      const engine = await ensureEngine(hazard);
      expect(engine).toBeTruthy();
      if (!engine) return;

      let prevTick = 0;
      for (const targetTick of CHECKPOINT_TICKS) {
        for (let i = prevTick; i < targetTick; i++) engine.state = advanceTick(engine.state).state;
        prevTick = targetTick;

        const insights = deriveOperationalInsights(engine.state);
        expect(insights.pending_delivery.length, `${hazard} @ tick ${targetTick}: pending_delivery`).toBeGreaterThan(0);
        expect(insights.blocked_route.length, `${hazard} @ tick ${targetTick}: blocked_route`).toBeGreaterThan(0);
        expect(insights.resource_shortage.length, `${hazard} @ tick ${targetTick}: resource_shortage`).toBeGreaterThan(0);
      }
    }, 60_000);

    it(`${hazard}: after-action chart data genuinely differs between two ticks 300 apart`, async () => {
      const engine = await ensureEngine(hazard);
      expect(engine).toBeTruthy();
      if (!engine) return;

      for (let i = 0; i < 1000; i++) engine.state = advanceTick(engine.state).state;
      const supplyAt1000 = liveSuppliesDeliveredVsPlanned(engine.state);
      const responseAt1000 = liveResponseTimeByDistrict(engine.state);

      for (let i = 0; i < 300; i++) engine.state = advanceTick(engine.state).state;
      const supplyAt1300 = liveSuppliesDeliveredVsPlanned(engine.state);
      const responseAt1300 = liveResponseTimeByDistrict(engine.state);

      const supplyChanged = JSON.stringify(supplyAt1000) !== JSON.stringify(supplyAt1300);
      const responseChanged = JSON.stringify(responseAt1000) !== JSON.stringify(responseAt1300);
      expect(supplyChanged || responseChanged, `${hazard}: neither chart series changed between tick 1000 and 1300`).toBe(true);
    }, 60_000);
  }
});
