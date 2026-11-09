import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../db.js';
import { ensureEngine } from '../simulation/engine.js';
import { deriveKpis } from '@simulation';

async function login(app: FastifyInstance, email: string, password = 'Demo1234!') {
  const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
  expect(res.statusCode).toBe(200);
  return res.json() as { accessToken: string };
}

describe('assistance requests API (brief: role enforcement, same-tick consistency)', () => {
  let app: FastifyInstance;

  beforeAll(async () => { app = await buildApp(); await app.ready(); });
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  async function firstOpenIncidentId(hazard: string): Promise<string> {
    const engine = await ensureEngine(hazard as never);
    const incident = engine?.state.incidents.find((i) => i.status === 'open') ?? engine?.state.incidents[0];
    if (!incident) throw new Error(`no incident present for ${hazard} — fixture/boot phase changed?`);
    return incident.id;
  }

  it('denies a viewer from raising an assistance request (403)', async () => {
    const { accessToken } = await login(app, 'viewer@geointel.demo');
    const incidentId = await firstOpenIncidentId('landslide');
    const res = await app.inject({
      method: 'POST', url: '/assistance', headers: { authorization: `Bearer ${accessToken}` },
      payload: { scenarioHazard: 'landslide', incidentId, assistanceType: 'specialist_rescue', reason: 'test', priority: 'high', requestingAgency: 'NDRF' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('denies an analyst from raising an assistance request (403) — read-only + exports', async () => {
    const { accessToken } = await login(app, 'analyst@geointel.demo');
    const res = await app.inject({
      method: 'POST', url: '/assistance', headers: { authorization: `Bearer ${accessToken}` },
      payload: { scenarioHazard: 'landslide', incidentId: 'x', assistanceType: 'specialist_rescue', reason: 'test', priority: 'high', requestingAgency: 'NDRF' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('allows an agency officer to raise an assistance request (201)', async () => {
    const { accessToken } = await login(app, 'officer.ndrf@geointel.demo');
    const incidentId = await firstOpenIncidentId('landslide');
    const res = await app.inject({
      method: 'POST', url: '/assistance', headers: { authorization: `Bearer ${accessToken}` },
      payload: { scenarioHazard: 'landslide', incidentId, assistanceType: 'specialist_rescue', reason: 'test', priority: 'high', requestingAgency: 'NDRF' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe('requested');
  });

  it('denies an agency officer from approving an assistance request (403) — approval is Commander+', async () => {
    const officer = await login(app, 'officer.ndrf@geointel.demo');
    const incidentId = await firstOpenIncidentId('landslide');
    const created = await app.inject({
      method: 'POST', url: '/assistance', headers: { authorization: `Bearer ${officer.accessToken}` },
      payload: { scenarioHazard: 'landslide', incidentId, assistanceType: 'specialist_rescue', reason: 'test', priority: 'high', requestingAgency: 'NDRF' },
    });
    const requestId = created.json().id as string;
    const res = await app.inject({
      method: 'POST', url: `/assistance/${requestId}/approve`, headers: { authorization: `Bearer ${officer.accessToken}` },
      payload: { scenarioHazard: 'landslide' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('allows a commander to approve an assistance request (200), moving it off requested', async () => {
    const officer = await login(app, 'officer.ndrf@geointel.demo');
    const commander = await login(app, 'commander@geointel.demo');
    const incidentId = await firstOpenIncidentId('landslide');
    const created = await app.inject({
      method: 'POST', url: '/assistance', headers: { authorization: `Bearer ${officer.accessToken}` },
      payload: { scenarioHazard: 'landslide', incidentId, assistanceType: 'specialist_rescue', reason: 'test', priority: 'high', requestingAgency: 'NDRF' },
    });
    const requestId = created.json().id as string;
    const res = await app.inject({
      method: 'POST', url: `/assistance/${requestId}/approve`, headers: { authorization: `Bearer ${commander.accessToken}` },
      payload: { scenarioHazard: 'landslide' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).not.toBe('requested');
  });

  it('rejects requests with no token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/assistance?scenarioHazard=landslide' });
    expect(res.statusCode).toBe(401);
  });

  it('after approval, GET /assistance and the live engine state agree on the request, same tick', async () => {
    const officer = await login(app, 'officer.ndrf@geointel.demo');
    const commander = await login(app, 'commander@geointel.demo');
    const incidentId = await firstOpenIncidentId('flood');
    const created = await app.inject({
      method: 'POST', url: '/assistance', headers: { authorization: `Bearer ${officer.accessToken}` },
      payload: { scenarioHazard: 'flood', incidentId, assistanceType: 'boat_rescue', reason: 'test', priority: 'high', requestingAgency: 'NDRF' },
    });
    const requestId = created.json().id as string;
    await app.inject({
      method: 'POST', url: `/assistance/${requestId}/approve`, headers: { authorization: `Bearer ${commander.accessToken}` },
      payload: { scenarioHazard: 'flood' },
    });

    const engine = await ensureEngine('flood');
    const liveRequest = engine!.state.assistanceRequests.find((r) => r.id === requestId)!;
    const listRes = await app.inject({
      method: 'GET', url: `/assistance?scenarioHazard=flood&incidentId=${incidentId}`, headers: { authorization: `Bearer ${officer.accessToken}` },
    });
    const rows = listRes.json() as { id: string; status: string }[];
    const row = rows.find((r) => r.id === requestId);
    expect(row).toBeDefined();
    expect(row!.status).toBe(liveRequest.status);

    // deriveKpis is the single source of truth every card/table reads — confirm it's still computable
    // (i.e. the mutation didn't leave the engine state in a shape KPI derivation can't handle) on the
    // exact same live state the API just read from.
    expect(() => deriveKpis(engine!.state)).not.toThrow();
  });

  it('Demo Mode: a commander can toggle it, and it is reflected on the control response', async () => {
    const { accessToken } = await login(app, 'commander@geointel.demo');
    await firstOpenIncidentId('seismic'); // ensures the seismic engine exists before /control touches it
    const on = await app.inject({
      method: 'POST', url: '/simulation/control', headers: { authorization: `Bearer ${accessToken}` },
      payload: { scenarioHazard: 'seismic', action: 'demoMode', on: true },
    });
    expect(on.statusCode).toBe(200);
    expect(on.json().demoMode).toBe(true);

    const off = await app.inject({
      method: 'POST', url: '/simulation/control', headers: { authorization: `Bearer ${accessToken}` },
      payload: { scenarioHazard: 'seismic', action: 'demoMode', on: false },
    });
    expect(off.json().demoMode).toBe(false);
  });

  it('"Show rejected-request path": a Commander can stage a scripted Rejected request plus its alternative on an incident (201), and an analyst is denied (403)', async () => {
    const commander = await login(app, 'commander@geointel.demo');
    const analyst = await login(app, 'analyst@geointel.demo');
    const incidentId = await firstOpenIncidentId('landslide');

    const denied = await app.inject({
      method: 'POST', url: '/assistance/demo/rejected-path', headers: { authorization: `Bearer ${analyst.accessToken}` },
      payload: { scenarioHazard: 'landslide', incidentId },
    });
    expect(denied.statusCode).toBe(403);

    const res = await app.inject({
      method: 'POST', url: '/assistance/demo/rejected-path', headers: { authorization: `Bearer ${commander.accessToken}` },
      payload: { scenarioHazard: 'landslide', incidentId },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { rejected: { id: string; status: string }; alternative?: { id: string; supersedesRequestId?: string } };
    expect(body.rejected.status).toBe('rejected');
    expect(body.alternative).toBeDefined();
    expect(body.alternative!.supersedesRequestId).toBe(body.rejected.id);
  });
});
