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
export type WsEventType = 'snapshot' | 'tick' | 'task.updated' | 'message.new' | 'alert.updated' | 'incident.updated' | 'assistance.updated' | 'scenario.reset';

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

export async function wsRoutes(app: FastifyInstance) {
  app.get('/', { websocket: true }, (socket, req) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.hazard);
    const token = query.token;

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
    if (!hazard.success) {
      socket.close(4400, 'invalid hazard');
      return;
    }

    subscribe(hazard.data, socket);

    // Full snapshot on connect (and the client re-requests one after a reconnect by re-opening the
    // socket) — imported lazily to avoid a static import cycle with simulation/engine.ts, which itself
    // imports `broadcast` from this file.
    import('../simulation/engine.js').then(({ getEngine, tickPayload }) => {
      const engine = getEngine(hazard.data);
      if (!engine) {
        socket.send(JSON.stringify({ type: 'connected', hazard: hazard.data, at: new Date().toISOString() }));
        return;
      }
      socket.send(JSON.stringify({ type: 'snapshot', hazard: hazard.data, payload: tickPayload(engine), at: new Date().toISOString() }));
    });
  });
}
