/**
 * The app's data layer: an in-process, in-memory store (see `memdb/client.ts`). There is no database,
 * no Docker and no migrations — `initDb()` fills the store from the seed fixtures at start-up, and
 * everything is rebuilt from those fixtures on every restart.
 */
import { createMemoryClient } from './memdb/client.js';

export type KpiModuleKey = 'SITUATIONAL_AWARENESS' | 'RESOURCES' | 'NDRF' | 'OPERATIONS' | 'AFTER_ACTION';

export const db = createMemoryClient();

let ready: Promise<void> | null = null;

/** Seeds the in-memory store once per process (idempotent; safe to await from many places). */
export function initDb(): Promise<void> {
  // Dynamic import: the seed module itself imports `db` from this file.
  ready ??= import('./seed/run.js').then((m) => m.seedDatabase());
  return ready;
}
