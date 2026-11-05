import type { FastifyInstance } from 'fastify';
import { userCreateSchema, type Role } from '@shared';
import { prisma } from '../../db.js';
import { authenticate, hashPassword } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';

const roleDbToWire: Record<string, Role> = {
  ADMIN: 'admin', COMMANDER: 'commander', AGENCY_OFFICER: 'agency_officer', ANALYST: 'analyst', VIEWER: 'viewer',
};
const roleWireToDb: Record<Role, string> = {
  admin: 'ADMIN', commander: 'COMMANDER', agency_officer: 'AGENCY_OFFICER', analyst: 'ANALYST', viewer: 'VIEWER',
};

export async function adminRoutes(app: FastifyInstance) {
  app.get('/users', { preHandler: [authenticate, requireRole(CAPABILITIES.manageUsers)] }, async (_req, reply) => {
    const users = await prisma.user.findMany({ include: { role: true, agency: true }, orderBy: { createdAt: 'asc' } });
    reply.send(users.map((u) => ({
      id: u.id, email: u.email, name: u.name, role: roleDbToWire[u.role.key], agencyId: u.agencyId,
      agencyName: u.agency?.name ?? null, active: u.active, lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    })));
  });

  app.post('/users', { preHandler: [authenticate, requireRole(CAPABILITIES.manageUsers)] }, async (req, reply) => {
    const body = userCreateSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid user.' });
      return;
    }
    const role = await prisma.role.findUnique({ where: { key: roleWireToDb[body.data.role] as never } });
    if (!role) {
      reply.code(400).send({ error: 'validation_error', message: 'Unknown role.' });
      return;
    }
    const passwordHash = await hashPassword(body.data.password);
    const user = await prisma.user.create({
      data: { email: body.data.email, passwordHash, name: body.data.name, roleId: role.id, agencyId: body.data.agencyId ?? null },
    });
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'user.create', entityType: 'User', entityId: user.id } });
    reply.code(201).send({ id: user.id, email: user.email, name: user.name, role: body.data.role });
  });

  app.get('/agencies', { preHandler: authenticate }, async (_req, reply) => {
    const agencies = await prisma.agency.findMany({ orderBy: { name: 'asc' } });
    reply.send(agencies);
  });

  app.post('/agencies', { preHandler: [authenticate, requireRole(CAPABILITIES.manageAgencies)] }, async (req, reply) => {
    const body = req.body as { name?: string; kind?: string };
    if (!body.name || !body.kind) {
      reply.code(400).send({ error: 'validation_error', message: 'name and kind are required.' });
      return;
    }
    const agency = await prisma.agency.create({ data: { name: body.name, kind: body.kind } });
    reply.code(201).send(agency);
  });
}
