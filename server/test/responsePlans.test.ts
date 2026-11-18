import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../db.js';
import { resetResponsePlansForTests } from '../modules/response-plans/routes.js';

async function login(app: FastifyInstance, email: string) {
  const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: 'Demo1234!' } });
  expect(res.statusCode).toBe(200);
  return { authorization: `Bearer ${(res.json() as { accessToken: string }).accessToken}` };
}

const PLAN = {
  scenarioHazard: 'flood', routeId: 'heli', routeLabel: 'Helicopter (IAF)', routeVia: 'Direct · Jorhat airbase',
  etaH: 0.9, trigger: 'River above danger mark', agencies: ['NDRF', 'IAF'],
};

describe('response plan approvals (a Commander must authorise before a plan runs)', () => {
  let app: FastifyInstance;
  beforeAll(async () => { app = await buildApp(); await app.ready(); });
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });
  beforeEach(() => resetResponsePlansForTests());

  it('an agency officer’s plan is pending, not approved', async () => {
    const officer = await login(app, 'officer.ndrf@geointel.demo');
    const res = await app.inject({ method: 'POST', url: '/response-plans', headers: officer, payload: PLAN });
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe('pending');
    expect(res.json().decidedBy).toBeUndefined();
  });

  it('a commander’s own plan is self-authorised immediately', async () => {
    const cmd = await login(app, 'commander@geointel.demo');
    const res = await app.inject({ method: 'POST', url: '/response-plans', headers: cmd, payload: PLAN });
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe('approved');
    expect(res.json().selfAuthorised).toBe(true);
  });

  it('viewer and analyst cannot propose a plan (403)', async () => {
    for (const who of ['viewer@geointel.demo', 'analyst@geointel.demo']) {
      const h = await login(app, who);
      const res = await app.inject({ method: 'POST', url: '/response-plans', headers: h, payload: PLAN });
      expect(res.statusCode).toBe(403);
    }
  });

  it('an officer cannot approve (403); the commander can, and only once', async () => {
    const officer = await login(app, 'officer.ndrf@geointel.demo');
    const cmd = await login(app, 'commander@geointel.demo');
    const created = (await app.inject({ method: 'POST', url: '/response-plans', headers: officer, payload: PLAN })).json();

    const denied = await app.inject({ method: 'POST', url: `/response-plans/${created.id}/decision`, headers: officer, payload: { scenarioHazard: 'flood', decision: 'approve' } });
    expect(denied.statusCode).toBe(403);

    const ok = await app.inject({ method: 'POST', url: `/response-plans/${created.id}/decision`, headers: cmd, payload: { scenarioHazard: 'flood', decision: 'approve' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe('approved');
    expect(ok.json().decidedBy.role).toBe('commander');

    const again = await app.inject({ method: 'POST', url: `/response-plans/${created.id}/decision`, headers: cmd, payload: { scenarioHazard: 'flood', decision: 'reject' } });
    expect(again.statusCode).toBe(409);
  });

  it('a rejection carries the commander’s note', async () => {
    const officer = await login(app, 'officer.iaf@geointel.demo');
    const cmd = await login(app, 'commander@geointel.demo');
    const created = (await app.inject({ method: 'POST', url: '/response-plans', headers: officer, payload: { ...PLAN, scenarioHazard: 'seismic' } })).json();
    const res = await app.inject({ method: 'POST', url: `/response-plans/${created.id}/decision`, headers: cmd, payload: { scenarioHazard: 'seismic', decision: 'reject', note: 'Airbase closed' } });
    expect(res.json().status).toBe('rejected');
    expect(res.json().note).toBe('Airbase closed');
  });

  it('/pending lists every hazard’s waiting plans for approvers only', async () => {
    const officer = await login(app, 'officer.ndrf@geointel.demo');
    const cmd = await login(app, 'commander@geointel.demo');
    await app.inject({ method: 'POST', url: '/response-plans', headers: officer, payload: PLAN });
    await app.inject({ method: 'POST', url: '/response-plans', headers: officer, payload: { ...PLAN, scenarioHazard: 'cyclone' } });
    const pending = await app.inject({ method: 'GET', url: '/response-plans/pending', headers: cmd });
    expect(pending.json().map((p: { hazard: string }) => p.hazard).sort()).toEqual(['cyclone', 'flood']);
    const denied = await app.inject({ method: 'GET', url: '/response-plans/pending', headers: officer });
    expect(denied.statusCode).toBe(403);
  });

  it('/active is readable by any signed-in user and lists waiting plus recently authorised ones', async () => {
    const officer = await login(app, 'officer.ndrf@geointel.demo');
    const cmd = await login(app, 'commander@geointel.demo');
    const viewer = await login(app, 'viewer@geointel.demo');
    const created = (await app.inject({ method: 'POST', url: '/response-plans', headers: officer, payload: PLAN })).json();
    let active = (await app.inject({ method: 'GET', url: '/response-plans/active', headers: viewer })).json();
    expect(active.find((p: { id: string }) => p.id === created.id)?.status).toBe('pending');
    await app.inject({ method: 'POST', url: `/response-plans/${created.id}/decision`, headers: cmd, payload: { scenarioHazard: 'flood', decision: 'approve' } });
    active = (await app.inject({ method: 'GET', url: '/response-plans/active', headers: officer })).json();
    expect(active.find((p: { id: string }) => p.id === created.id)?.status).toBe('approved');
    const anon = await app.inject({ method: 'GET', url: '/response-plans/active' });
    expect(anon.statusCode).toBe(401);
  });
});
