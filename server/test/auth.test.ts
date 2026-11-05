import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../db.js';

describe('auth + RBAC', () => {
  let app: FastifyInstance;

  beforeAll(async () => { app = await buildApp(); await app.ready(); });
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  async function login(email: string, password = 'Demo1234!') {
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    expect(res.statusCode).toBe(200);
    return res.json() as { accessToken: string; refreshToken: string; user: { role: string } };
  }

  it('rejects an unknown email', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'nobody@geointel.demo', password: 'Demo1234!' } });
    expect(res.statusCode).toBe(401);
  });

  it('rejects a wrong password', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin', password: 'wrong-password' } });
    expect(res.statusCode).toBe(401);
  });

  it('never returns a password hash in the login response', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin', password: 'Astrikos2026' } });
    const body = res.body;
    expect(body).not.toMatch(/passwordHash/i);
    expect(body).not.toMatch(/\$2[aby]\$/); // bcrypt hash prefix
  });

  it('logs in each demo role and /auth/me reflects it', async () => {
    const roles: [string, string, string][] = [
      ['admin', 'Astrikos2026', 'admin'],
      ['commander@geointel.demo', 'Demo1234!', 'commander'],
      ['officer.ndrf@geointel.demo', 'Demo1234!', 'agency_officer'],
      ['analyst@geointel.demo', 'Demo1234!', 'analyst'],
      ['viewer@geointel.demo', 'Demo1234!', 'viewer'],
    ];
    for (const [email, password, role] of roles) {
      const { accessToken, user } = await login(email, password);
      expect(user.role).toBe(role);
      const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${accessToken}` } });
      expect(me.statusCode).toBe(200);
      expect(me.json().role).toBe(role);
    }
  });

  it('rejects requests with no token', async () => {
    const res = await app.inject({ method: 'GET', url: '/scenarios/flood' });
    expect(res.statusCode).toBe(401);
  });

  it('rejects requests with a malformed token', async () => {
    const res = await app.inject({ method: 'GET', url: '/scenarios/flood', headers: { authorization: 'Bearer not-a-real-token' } });
    expect(res.statusCode).toBe(401);
  });

  it('allows any authenticated role to read a scenario (read-only access)', async () => {
    const { accessToken } = await login('viewer@geointel.demo');
    const res = await app.inject({ method: 'GET', url: '/scenarios/flood', headers: { authorization: `Bearer ${accessToken}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json().region).toContain('Arunachal Pradesh');
  });

  it('denies a viewer from approving an asset request (403), server-side regardless of UI', async () => {
    const { accessToken } = await login('viewer@geointel.demo');
    const res = await app.inject({
      method: 'POST', url: '/assets/requests/00000000-0000-0000-0000-000000000000/decision',
      headers: { authorization: `Bearer ${accessToken}` }, payload: { decision: 'Approved' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('denies an analyst from building a plan (403) — analysts are read-only + exports', async () => {
    const { accessToken } = await login('analyst@geointel.demo');
    const res = await app.inject({
      method: 'POST', url: '/operations/plans',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { scenarioHazard: 'flood', need: 'Pumps', targetLat: 28, targetLng: 95 },
    });
    expect(res.statusCode).toBe(403);
  });

  it('allows a commander to build a plan (200)', async () => {
    const { accessToken } = await login('commander@geointel.demo');
    const res = await app.inject({
      method: 'POST', url: '/operations/plans',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { scenarioHazard: 'flood', need: 'Pumps', targetLat: 28, targetLng: 95 },
    });
    expect(res.statusCode).toBe(200);
  });

  it('denies a non-admin from listing users (403)', async () => {
    const { accessToken } = await login('commander@geointel.demo');
    const res = await app.inject({ method: 'GET', url: '/admin/users', headers: { authorization: `Bearer ${accessToken}` } });
    expect(res.statusCode).toBe(403);
  });

  it('allows an admin to list users (200)', async () => {
    const { accessToken } = await login('admin', 'Astrikos2026');
    const res = await app.inject({ method: 'GET', url: '/admin/users', headers: { authorization: `Bearer ${accessToken}` } });
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json())).toBe(true);
  });

  it('refresh token rotation: issues a new pair and revokes the old refresh token', async () => {
    const { refreshToken } = await login('viewer@geointel.demo');
    const r1 = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken } });
    expect(r1.statusCode).toBe(200);
    const reused = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken } });
    expect(reused.statusCode).toBe(401);
  });
});
