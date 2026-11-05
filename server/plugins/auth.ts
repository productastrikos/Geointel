import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../config.js';
import type { Role } from '@shared';

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 11);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export interface AccessTokenClaims {
  sub: string;
  role: Role;
  agencyId: string | null;
}

export function signAccessToken(claims: AccessTokenClaims): string {
  return jwt.sign(claims, env.jwtAccessSecret, { expiresIn: env.jwtAccessTtl as jwt.SignOptions['expiresIn'] });
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  return jwt.verify(token, env.jwtAccessSecret) as AccessTokenClaims;
}

export function signRefreshToken(userId: string): string {
  // jti: JWTs are deterministic given identical claims + secret, and `iat` only
  // has 1-second resolution — without a random component, two logins for the
  // same user inside the same second would produce byte-identical tokens and
  // collide on the tokenHash unique constraint. The jti guarantees uniqueness.
  return jwt.sign({ sub: userId, kind: 'refresh', jti: crypto.randomUUID() }, env.jwtRefreshSecret, {
    expiresIn: env.jwtRefreshTtl as jwt.SignOptions['expiresIn'],
  });
}

export function verifyRefreshToken(token: string): { sub: string } {
  return jwt.verify(token, env.jwtRefreshSecret) as { sub: string };
}

/** We never store raw refresh tokens — only a hash, so a DB leak can't be replayed. */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Populates req.authUser from the Bearer access token. Register as a preHandler. */
export async function authenticate(req: FastifyRequest, reply: FastifyReply) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    reply.code(401).send({ error: 'unauthorized', message: 'Missing bearer token.' });
    return reply;
  }
  try {
    const claims = verifyAccessToken(header.slice('Bearer '.length));
    req.authUser = { id: claims.sub, role: claims.role, agencyId: claims.agencyId };
  } catch {
    reply.code(401).send({ error: 'unauthorized', message: 'Invalid or expired token.' });
    return reply;
  }
}

/** Like authenticate(), but does not fail the request if no/invalid token is present. */
export async function authenticateOptional(req: FastifyRequest) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return;
  try {
    const claims = verifyAccessToken(header.slice('Bearer '.length));
    req.authUser = { id: claims.sub, role: claims.role, agencyId: claims.agencyId };
  } catch {
    // leave req.authUser unset
  }
}
