import type { FastifyInstance } from 'fastify';
import { loginSchema, refreshSchema, type Role } from '@shared';
import { prisma } from '../../db.js';
import { verifyPassword, signAccessToken, signRefreshToken, verifyRefreshToken, hashToken, authenticate } from '../../plugins/auth.js';

const roleDbToWire: Record<string, Role> = {
  ADMIN: 'admin', COMMANDER: 'commander', AGENCY_OFFICER: 'agency_officer', ANALYST: 'analyst', VIEWER: 'viewer',
};

export async function authRoutes(app: FastifyInstance) {
  app.post('/login', async (req, reply) => {
    const body = loginSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid request.' });
      return;
    }
    const { email, password } = body.data;

    const user = await prisma.user.findUnique({ where: { email }, include: { role: true, agency: true } });
    if (!user || !user.active || !(await verifyPassword(password, user.passwordHash))) {
      reply.code(401).send({ error: 'invalid_credentials', message: 'Email or password is incorrect.' });
      return;
    }

    const role = roleDbToWire[user.role.key];
    const accessToken = signAccessToken({ sub: user.id, role, agencyId: user.agencyId });
    const refreshToken = signRefreshToken(user.id);
    await prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000) },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await prisma.auditLog.create({ data: { userId: user.id, action: 'login', entityType: 'User', entityId: user.id } });

    reply.send({
      accessToken,
      refreshToken,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      user: { id: user.id, email: user.email, name: user.name, role, agencyId: user.agencyId, agencyName: user.agency?.name ?? null },
    });
  });

  app.post('/refresh', async (req, reply) => {
    const body = refreshSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: 'Missing refresh token.' });
      return;
    }
    const { refreshToken } = body.data;
    try {
      const claims = verifyRefreshToken(refreshToken);
      const tokenHash = hashToken(refreshToken);
      const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
      if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
        reply.code(401).send({ error: 'invalid_token', message: 'Refresh token is invalid or expired.' });
        return;
      }
      const user = await prisma.user.findUnique({ where: { id: claims.sub }, include: { role: true } });
      if (!user || !user.active) {
        reply.code(401).send({ error: 'invalid_token', message: 'User not found or inactive.' });
        return;
      }
      // Rotate: revoke the used refresh token, issue a new pair.
      await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
      const role = roleDbToWire[user.role.key];
      const newAccess = signAccessToken({ sub: user.id, role, agencyId: user.agencyId });
      const newRefresh = signRefreshToken(user.id);
      await prisma.refreshToken.create({
        data: { userId: user.id, tokenHash: hashToken(newRefresh), expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000) },
      });
      reply.send({ accessToken: newAccess, refreshToken: newRefresh, expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString() });
    } catch {
      reply.code(401).send({ error: 'invalid_token', message: 'Refresh token is invalid or expired.' });
    }
  });

  app.post('/logout', { preHandler: authenticate }, async (req, reply) => {
    const body = refreshSchema.safeParse(req.body);
    if (body.success) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(body.data.refreshToken), userId: req.authUser!.id },
        data: { revokedAt: new Date() },
      });
    }
    reply.send({ ok: true });
  });

  app.get('/me', { preHandler: authenticate }, async (req, reply) => {
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, include: { role: true, agency: true } });
    if (!user) {
      reply.code(404).send({ error: 'not_found', message: 'User not found.' });
      return;
    }
    reply.send({
      id: user.id, email: user.email, name: user.name, role: roleDbToWire[user.role.key],
      agencyId: user.agencyId, agencyName: user.agency?.name ?? null,
    });
  });
}
