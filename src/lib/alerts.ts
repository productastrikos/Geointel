import type { AlertRecord } from '@shared';

/** The bell/banner definition of "needs attention right now": Critical or High severity, and not yet
 * acknowledged (still status 'new') — Medium/Info never count, and once someone's actually looked at
 * it (acknowledged/assigned/resolved) it stops demanding attention even if still open. */
export function isUrgentUnacknowledged(a: AlertRecord): boolean {
  return a.status === 'new' && (a.severity === 'critical' || a.severity === 'high');
}
