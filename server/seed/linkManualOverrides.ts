import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export interface LinkManualOverride {
  verifiedBy: 'manual';
  verifiedAt: string;
  note?: string;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const OVERRIDES_FILE = join(__dirname, 'linkManualOverrides.json');

/**
 * Optional, hand-maintained file (see README "Sources link checking") for a link a human has actually
 * opened and confirmed themselves — typically one `npm run check:links` can't reach from this network
 * (a TLS quirk, geo-blocking, a slow server) but is known to be correct. Keyed by the exact
 * `externalUrl` string in `server/seed/sources.ts`.
 *
 * This file is read-only from the automated checker's point of view: `scripts/check-links.ts` only
 * ever writes `linkCheckStatus.json` and never touches this one, so a failed automated re-check can
 * never silently erase a human's manual confirmation — see `resolveLinkStatus()` in
 * `linkCheckStatus.ts`, which always lets a manual override win.
 */
export function readLinkManualOverrides(): Record<string, LinkManualOverride> {
  try {
    const raw = readFileSync(OVERRIDES_FILE, 'utf-8');
    return JSON.parse(raw) as Record<string, LinkManualOverride>;
  } catch {
    return {};
  }
}
