import 'fastify';
import type { Role } from '@shared';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: {
      id: string;
      role: Role;
      agencyId: string | null;
    };
  }
}
