import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { GLOBAL_SOURCES, HAZARD_SOURCES, type SourceSpec } from '../server/seed/sources.js';

/** Checks every `externalUrl` on the Sources screen (brief: "Sources screen links verified ... with
 * an npm run check:links script") actually resolves — a real HTTP check against each government
 * site, never a hand-authored allowlist. A source with no `externalUrl` at all is out of scope here
 * (the UI already renders those as plain "No link on file" text, not a link).
 *
 * Results are written to `server/seed/linkCheckStatus.json`, keyed by URL, with the date checked —
 * the Sources screen (`src/modules/sources/index.tsx`, via the `/sources` route) reads this same file
 * so only a link whose last check actually succeeded is ever rendered as clickable.
 *
 * This script never reads or writes `server/seed/linkManualOverrides.json` (a human's own manual
 * confirmation of a link this checker can't reach) — the two files are deliberately separate so a
 * failed automated re-check can never overwrite or erase a manual override.
 */
const TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3; // first try + two retries
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

export type LinkFailureReason = 'blocked' | 'dns' | 'timeout' | 'tls' | 'http_error' | 'network';

export interface LinkCheckResult {
  ok: boolean;
  httpStatus?: number;
  reason?: LinkFailureReason;
  detail: string;
  checkedAt: string;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATUS_FILE = join(__dirname, '..', 'server', 'seed', 'linkCheckStatus.json');

interface Target {
  name: string;
  url: string;
}

function collectTargets(): Target[] {
  const all: SourceSpec[] = [...GLOBAL_SOURCES, ...Object.values(HAZARD_SOURCES).flat()];
  const seen = new Set<string>();
  const targets: Target[] = [];
  for (const s of all) {
    if (!s.externalUrl || seen.has(s.externalUrl)) continue;
    seen.add(s.externalUrl);
    targets.push({ name: s.name, url: s.externalUrl });
  }
  return targets;
}

/** Classifies *why* a single attempt failed, so a dead link can be told apart from one that's merely
 * network-restricted (401/403), slow (timeout), misspelled (DNS), or has a certificate problem (TLS) —
 * each needs a different fix, and lumping them together as one generic "FAIL" hides that. */
function classify(err: unknown): { reason: LinkFailureReason; detail: string } {
  if (err instanceof Error) {
    if (err.name === 'AbortError') return { reason: 'timeout', detail: `No response within ${TIMEOUT_MS / 1000}s` };
    const cause = (err as Error & { cause?: { code?: string } }).cause;
    const code = cause?.code ?? (err as Error & { code?: string }).code;
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return { reason: 'dns', detail: `DNS lookup failed (${code})` };
    if (typeof code === 'string' && /CERT|SSL|TLS/i.test(code)) return { reason: 'tls', detail: `TLS/certificate error (${code})` };
    if (typeof code === 'string') return { reason: 'network', detail: `${err.message} (${code})` };
    return { reason: 'network', detail: err.message };
  }
  return { reason: 'network', detail: String(err) };
}

async function attempt(url: string, method: 'HEAD' | 'GET'): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { method, redirect: 'follow', signal: controller.signal, headers: { 'User-Agent': USER_AGENT } });
  } finally {
    clearTimeout(timer);
  }
}

async function checkOne(target: Target): Promise<{ target: Target; result: LinkCheckResult }> {
  let lastFailure: { reason: LinkFailureReason; detail: string; httpStatus?: number } | null = null;

  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    try {
      // Some government sites don't implement HEAD correctly — a real GET is the honest fallback,
      // tried within the same attempt rather than burning a whole retry on a method that was never
      // going to work.
      let res = await attempt(target.url, 'HEAD');
      if (!res.ok) res = await attempt(target.url, 'GET');
      if (res.ok) return { target, result: { ok: true, httpStatus: res.status, detail: `HTTP ${res.status}`, checkedAt: new Date().toISOString() } };
      lastFailure = {
        reason: res.status === 401 || res.status === 403 ? 'blocked' : 'http_error',
        detail: `HTTP ${res.status}`,
        httpStatus: res.status,
      };
    } catch (err) {
      lastFailure = classify(err);
    }
  }

  return {
    target,
    result: { ok: false, httpStatus: lastFailure?.httpStatus, reason: lastFailure?.reason, detail: lastFailure?.detail ?? 'unknown error', checkedAt: new Date().toISOString() },
  };
}

async function main() {
  const targets = collectTargets();
  console.log(`Checking ${targets.length} external source link(s) (up to ${MAX_ATTEMPTS} attempts each, ${TIMEOUT_MS / 1000}s timeout)...\n`);
  const results = await Promise.all(targets.map(checkOne));

  const statusByUrl: Record<string, LinkCheckResult> = {};
  let failures = 0;
  for (const { target, result } of results) {
    statusByUrl[target.url] = result;
    const label = result.ok ? 'OK  ' : `FAIL (${result.reason})`;
    if (!result.ok) failures++;
    console.log(`[${label}] ${target.name} — ${target.url} (${result.detail})`);
  }

  writeFileSync(STATUS_FILE, JSON.stringify({ checkedAt: new Date().toISOString(), results: statusByUrl }, null, 2) + '\n');
  console.log(`\n${results.length - failures}/${results.length} link(s) resolved. Results saved to server/seed/linkCheckStatus.json.`);
  if (failures > 0) {
    console.error(`${failures} link(s) failed — see the reason column above (blocked/dns/timeout/tls/http_error/network) to tell a dead link from a merely-restricted one.`);
    process.exit(1);
  }
}

main();
