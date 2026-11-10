import { GLOBAL_SOURCES, HAZARD_SOURCES, type SourceSpec } from '../server/seed/sources.js';

/** Checks every `externalUrl` on the Sources screen (brief: "Sources screen links verified ... with
 * an npm run check:links script") actually resolves — a real HTTP check against each government
 * site, never a hand-authored allowlist. A source with no `externalUrl` at all is out of scope here
 * (the UI already renders those as plain "No link on file" text, not a link). */
const TIMEOUT_MS = 8000;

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

async function checkOne(target: Target): Promise<{ target: Target; ok: boolean; detail: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let res = await fetch(target.url, { method: 'HEAD', redirect: 'follow', signal: controller.signal });
    // Some government sites don't implement HEAD correctly — a real GET is the honest fallback.
    if (!res.ok) res = await fetch(target.url, { method: 'GET', redirect: 'follow', signal: controller.signal });
    return { target, ok: res.ok, detail: `HTTP ${res.status}` };
  } catch (err) {
    return { target, ok: false, detail: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const targets = collectTargets();
  console.log(`Checking ${targets.length} external source link(s)...\n`);
  const results = await Promise.all(targets.map(checkOne));
  let failures = 0;
  for (const r of results) {
    const status = r.ok ? 'OK  ' : 'FAIL';
    if (!r.ok) failures++;
    console.log(`[${status}] ${r.target.name} — ${r.target.url} (${r.detail})`);
  }
  console.log(`\n${results.length - failures}/${results.length} link(s) resolved.`);
  if (failures > 0) {
    console.error(`${failures} link(s) failed — update or remove them in server/seed/sources.ts, or mark them unverified.`);
    process.exit(1);
  }
}

main();
