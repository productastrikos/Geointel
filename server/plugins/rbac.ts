import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Role } from '@shared';

/**
 * Capability matrix. Every write route calls `requireRole(...)` (or
 * `requireCapability(...)`) as a preHandler — this is the single source of
 * truth the UI's role-aware navigation mirrors, but the server never trusts
 * the client: every check here re-runs regardless of what the UI shows.
 */
export const CAPABILITIES = {
  manageUsers: ['admin'] as Role[],
  manageAgencies: ['admin'] as Role[],
  approveAssetRequests: ['admin', 'commander'] as Role[],
  createAssetRequest: ['admin', 'commander', 'agency_officer'] as Role[],
  updateOwnAgencyAssets: ['admin', 'commander', 'agency_officer'] as Role[],
  updateTeamTask: ['admin', 'commander', 'agency_officer'] as Role[],
  sendMessage: ['admin', 'commander', 'agency_officer'] as Role[],
  ackMessage: ['admin', 'commander', 'agency_officer'] as Role[],
  buildPlan: ['admin', 'commander'] as Role[],
  controlSimulation: ['admin', 'commander'] as Role[],
  applyAdvisory: ['admin', 'commander', 'agency_officer'] as Role[],
  manageAlerts: ['admin', 'commander', 'agency_officer'] as Role[],
  createAssistanceRequest: ['admin', 'commander', 'agency_officer'] as Role[],
  approveAssistanceRequest: ['admin', 'commander'] as Role[],
  createExport: ['admin', 'commander', 'agency_officer', 'analyst', 'viewer'] as Role[],
  readOnly: ['admin', 'commander', 'agency_officer', 'analyst', 'viewer'] as Role[],
};

export function requireRole(roles: Role[]) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const user = req.authUser;
    if (!user) {
      reply.code(401).send({ error: 'unauthorized', message: 'Authentication required.' });
      return reply;
    }
    if (!roles.includes(user.role)) {
      reply.code(403).send({ error: 'forbidden', message: `Role '${user.role}' cannot perform this action.` });
      return reply;
    }
  };
}

/** Agency Officers may only act on rows belonging to their own agency. */
export function assertOwnAgencyOrElevated(req: FastifyRequest, rowAgencyId: string | null): boolean {
  const user = req.authUser;
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'commander' || user.role === 'analyst' || user.role === 'viewer') return true;
  if (user.role === 'agency_officer') return rowAgencyId !== null && rowAgencyId === user.agencyId;
  return false;
}
