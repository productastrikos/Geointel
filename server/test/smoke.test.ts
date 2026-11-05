import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../db.js';

const EXPECTED_REGION: Record<string, string> = {
  cyclone: 'Gujarat', flood: 'Arunachal Pradesh', landslide: 'Arunachal Pradesh', seismic: 'Arunachal Pradesh',
};

/**
 * End-to-end smoke test (acceptance check from the brief): log in, switch
 * through all four hazard modes, and confirm the scenario + map-layers
 * endpoints return the right geography for each. Runs via Fastify's inject()
 * against the real seeded database rather than a browser — same request/
 * response path a browser would hit, without needing a running Chromium.
 */
describe('e2e smoke: login, switch hazard modes, check map layers', () => {
  let app: FastifyInstance;
  let accessToken: string;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin', password: 'Astrikos2026' } });
    expect(login.statusCode).toBe(200);
    accessToken = login.json().accessToken;
  });
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  for (const hazard of ['cyclone', 'flood', 'landslide', 'seismic'] as const) {
    it(`${hazard}: scenario + map-layers both load with the right region`, async () => {
      const scenario = await app.inject({ method: 'GET', url: `/scenarios/${hazard}`, headers: { authorization: `Bearer ${accessToken}` } });
      expect(scenario.statusCode).toBe(200);
      const scenarioBody = scenario.json();
      expect(scenarioBody.region).toContain(EXPECTED_REGION[hazard]);
      expect(scenarioBody.kpis.length).toBeGreaterThan(0);
      expect(scenarioBody.districts.length).toBeGreaterThan(0);

      const layers = await app.inject({ method: 'GET', url: `/scenarios/${hazard}/map-layers`, headers: { authorization: `Bearer ${accessToken}` } });
      expect(layers.statusCode).toBe(200);
      const layersBody = layers.json();
      expect(layersBody.type).toBe('FeatureCollection');
      expect(layersBody.features.length).toBeGreaterThan(0);
      for (const f of layersBody.features) {
        expect(f.geometry.type === 'Point' || f.geometry.type === 'LineString').toBe(true);
      }
    });
  }

  it('cyclone and the three Arunachal scenarios never share a region string', async () => {
    const results = await Promise.all(
      (['cyclone', 'flood', 'landslide', 'seismic'] as const).map((h) =>
        app.inject({ method: 'GET', url: `/scenarios/${h}`, headers: { authorization: `Bearer ${accessToken}` } }).then((r) => r.json().region),
      ),
    );
    expect(results[0]).toContain('Gujarat');
    expect(results.slice(1).every((r: string) => r.includes('Arunachal Pradesh'))).toBe(true);
  });
});
