import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { LinkFailureReason } from '@shared';
import type { LinkManualOverride } from './linkManualOverrides.js';

export interface LinkCheckResult {
  ok: boolean;
  httpStatus?: number;
  reason?: LinkFailureReason;
  detail: string;
  checkedAt: string;
}

export interface ResolvedLinkStatus {
  linkOk?: boolean;
  linkCheckedAt?: string;
  linkFailureReason?: LinkFailureReason;
  linkVerifiedManually?: boolean;
  linkManualVerifiedAt?: string;
  linkManualNote?: string;
}

/**
 * Combines the automated check (`linkCheckStatus.json`) with a manual override
 * (`linkManualOverrides.json`) for one URL — a manual override always wins, regardless of what the
 * automated check last said, so a human's confirmation is never overridden by a network-restricted
 * automated re-check. Pure function (no I/O) so it's directly testable without touching either file.
 */
export function resolveLinkStatus(auto: LinkCheckResult | undefined, manual: LinkManualOverride | undefined): ResolvedLinkStatus {
  if (manual) {
    return {
      linkOk: true,
      linkVerifiedManually: true,
      linkManualVerifiedAt: manual.verifiedAt,
      linkManualNote: manual.note,
    };
  }
  return {
    linkOk: auto?.ok,
    linkCheckedAt: auto?.checkedAt,
    linkFailureReason: auto?.reason,
  };
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATUS_FILE = join(__dirname, 'linkCheckStatus.json');

/** Reads the last `npm run check:links` run (`scripts/check-links.ts`) written to
 * `linkCheckStatus.json` next to this file, keyed by URL — read fresh on every call (this file is
 * small and only re-written by a manual/CI link-check run, never per-request) so a re-check during a
 * long-running server session is picked up without a restart. Missing/unparsable file (never run yet,
 * or corrupted) is treated as "nothing checked", not an error — every source just shows unconfirmed. */
export function readLinkCheckStatus(): Record<string, LinkCheckResult> {
  try {
    const raw = readFileSync(STATUS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as { results?: Record<string, LinkCheckResult> };
    return parsed.results ?? {};
  } catch {
    return {};
  }
}
