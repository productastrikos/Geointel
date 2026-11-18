import type { WebSocket } from 'ws';
import type { FastifyInstance } from 'fastify';
import type { HazardMode } from '@shared';
import { hazardModeSchema } from '@shared';
import { verifyAccessToken } from './auth.js';

/**
 * `sensor.reading` / `asset.position` / `incident.new` (simClock.ts's old scope) are retired — the
 * simulation engine's single `tick` message now covers all of that, plus everything else it tracks.
 * `task.updated` (NDRF) and `message.new` (Operations) stay: discrete user-triggered mutations, not
 * part of the continuous simulation, so they're broadcast immediately from their own routes as before.
 */
export type WsEventType = 'snapshot' | 'tick' | 'task.updated' | 'message.new' | 'alert.updated' | 'incident.updated' | 'assistance.updated' | 'plan.updated' | 'scenario.reset';

export interface WsEvent<T = unknown> {
  type: WsEventType;
  hazard: HazardMode;
  payload: T;
  at: string;
}

const subscribers = new Map<HazardMode, Set<WebSocket>>();

export function subscribe(hazard: HazardMode, socket: WebSocket) {
  if (!subscribers.has(hazard)) subscribers.set(hazard, new Set());
  subscribers.get(hazard)!.add(socket);
  socket.on('close', () => unsubscribe(hazard, socket));
}

export function unsubscribe(hazard: HazardMode, socket: WebSocket) {
  subscribers.get(hazard)?.delete(socket);
}

export function broadcast<T>(hazard: HazardMode, type: WsEventType, payload: T) {
  const event: WsEvent<T> = { type, hazard, payload, at: new Date().toISOString() };
  const json = JSON.stringify(event);
  const sockets = subscribers.get(hazard);
  if (!sockets) return;
  for (const s of sockets) {
    if (s.readyState === s.OPEN) s.send(json);
  }
}

export function subscriberCount(hazard: HazardMode): number {
  return subscribers.get(hazard)?.size ?? 0;
}

/** How long an opened socket has to send its `auth` frame before it's dropped — long enough for a
 * slow client, short enough that an unauthenticated connection never lingers. */
const AUTH_TIMEOUT_MS = 10_000;

export async function wsRoutes(app: FastifyInstance) {
  app.get('/', { websocket: true }, (socket, req) => {
    const query = req.query as Record<string, string>;
    const hazardParse = hazardModeSchema.safeParse(query.hazard);
    if (!hazardParse.success) {
      socket.close(4400, 'invalid hazard');
      return;
    }
    const hazard: HazardMode = hazardParse.data;

    // The access token travels as this socket's first message, never as a `?token=` URL query param
    // (brief §10) — a token in the URL ends up readable in server/proxy access logs and the browser's
    // own history/devtools in a way the app's request-logger redaction (see app.ts) never covers.
    let authed = false;
    const authTimer = setTimeout(() => { if (!authed) socket.close(4401, 'auth timeout'); }, AUTH_TIMEOUT_MS);

    function onFirstMessage(raw: Buffer | string) {
      socket.off('message', onFirstMessage);
      clearTimeout(authTimer);
      let token: string | undefined;
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth') token = msg.token;
      } catch { /* malformed first frame — treated as missing token below */ }

      if (!token) {
        socket.close(4401, 'missing token');
        return;
      }
      try {
        verifyAccessToken(token);
      } catch {
        socket.close(4401, 'invalid token');
        return;
      }
      authed = true;
      subscribe(hazard, socket);

      // Full snapshot once authed (and the client re-requests one after a reconnect by re-opening the
      // socket) — imported lazily to avoid a static import cycle with simulation/engine.ts, which
      // itself imports `broadcast` from this file.
      import('../simulation/engine.js').then(({ getEngine, tickPayload }) => {
        const engine = getEngine(hazard);
        if (!engine) {
          socket.send(JSON.stringify({ type: 'connected', hazard, at: new Date().toISOString() }));
          return;
        }
        socket.send(JSON.stringify({ type: 'snapshot', hazard, payload: tickPayload(engine), at: new Date().toISOString() }));
      });
    }
    socket.on('message', onFirstMessage);
  });
}
