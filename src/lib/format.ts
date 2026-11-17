export function fmtCount(v: number): string {
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 1_000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return Math.round(v).toLocaleString('en-IN');
}

export function fmtFull(v: number): string {
  return Math.round(v).toLocaleString('en-IN');
}

export function fmtPct(v: number): string {
  return `${v.toFixed(1)}%`;
}

/** A signed trend percentage, e.g. "+2.3%" / "-1.1%" — but "No change" whenever the magnitude rounds
 * to 0.0 at one decimal place, so a KPI that has genuinely stopped moving never shows the misleading
 * "-0.0%" (a real sign bit surviving on a value that reads as zero). */
export function fmtTrendPct(v: number): string {
  if (Math.abs(v) < 0.05) return 'No change';
  return `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(1)}%`;
}

const IRREGULAR_SINGULAR: Record<string, string> = { people: 'person' };
const INVARIANT_UNITS = new Set(['%', 'Mw', 'sq km', 'items short', 'families/day', 'personnel']);

/** Singularizes a KPI's unit word when the value rounds to exactly 1 ("1 person", "1 village") — never for invariant/compound units like "%" or "Mw". */
export function pluralizeUnit(unit: string, value: number): string {
  if (INVARIANT_UNITS.has(unit)) return unit;
  if (Math.round(value) !== 1) return unit;
  return IRREGULAR_SINGULAR[unit] ?? (unit.endsWith('s') ? unit.slice(0, -1) : unit);
}

/** Combines an already-formatted value with its unit, one space apart, singular/plural-correct ("3.4k
 * people", "1 person") — except when `formattedValue` already carries that unit itself (e.g. `fmtPct`
 * always bakes in its own "%"), in which case appending it again would double it ("98.0% %"). */
export function fmtUnit(formattedValue: string, rawValue: number, unit?: string): string {
  if (!unit) return formattedValue;
  const label = pluralizeUnit(unit, rawValue);
  if (formattedValue.trim().endsWith(label)) return formattedValue;
  return `${formattedValue} ${label}`;
}

export function fmtOf(fmt: string) {
  switch (fmt) {
    case 'pct':
      return fmtPct;
    case 'full':
      return fmtFull;
    default:
      return fmtCount;
  }
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function fmtDateTime(iso: string): string {
  return `${fmtDate(iso)} · ${fmtTime(iso)}`;
}

/** The KPI contract requires every "last updated" timestamp shown in IST (brief §1), regardless of the viewer's own timezone. */
export function fmtDateTimeIST(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
  return `${date} · ${time} IST`;
}

/** Matches the one ISO-8601 shape every simulated timestamp on this app is written in
 * (`simulation/rules.ts`'s `istAt`) — used to tell "this field holds a real timestamp" apart from
 * an ordinary text field before formatting it, rather than guessing from the column name. */
const ISO_LIKE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?[+-]\d{2}:\d{2}$/;

export function isIsoLike(v: unknown): v is string {
  return typeof v === 'string' && ISO_LIKE.test(v);
}

/** Jan 1 2026, 00:00 IST — the simulation's own epoch (`simulation/rules.ts`'s `SIM_EPOCH_MS`,
 * duplicated here per this codebase's convention of a tiny shared constant over a cross-package
 * import), used only to turn a sim timestamp into a "Day N" count for display. */
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
const IST_OFFSET_MS = 5.5 * 3_600_000;

/** Splits elapsed ms (since `SIM_EPOCH_MS`, a UTC instant) into a day count and clock digits that
 * are BOTH computed in the same IST-shifted frame — the bug this replaces computed `day` by flooring
 * the raw UTC ms while computing `hh:mm` via a `timeZone: 'Asia/Kolkata'` conversion, two different
 * reference frames that disagree for ~5.5h around every UTC day boundary: IST has already wrapped to
 * the next day's 00:xx-05:xx while the UTC-floored day count hasn't incremented yet, so a strictly
 * later tick could print an earlier-looking "D+N HH:MM" (confirmed on flood: Impact's elapsed time
 * printed before Warning's). Flooring `istElapsed` for both `day` and the intra-day remainder keeps
 * the two parts consistent, so the printed value is monotonic in elapsed time for every hazard. */
function simDayAndClock(ms: number): { day: number; hhmm: string } {
  const istElapsed = ms - SIM_EPOCH_MS + IST_OFFSET_MS;
  const day = Math.max(0, Math.floor(istElapsed / 86_400_000));
  const msIntoDay = ((istElapsed % 86_400_000) + 86_400_000) % 86_400_000;
  const hh = String(Math.floor(msIntoDay / 3_600_000)).padStart(2, '0');
  const mm = String(Math.floor((msIntoDay % 3_600_000) / 60_000)).padStart(2, '0');
  return { day, hhmm: `${hh}${mm}` };
}

/** The operational-clock display for any timestamp this app produces — "D+1 0532 IST", the
 * standard exercise-day-relative, 24-hour, IST convention — never a raw ISO string (what an
 * operational-insight table cell or drawer field used to show verbatim for every "Requested at" /
 * "Dispatched at" / "Started at" style field), and never the viewer's own local timezone. */
export function fmtSimTime(iso: string): string {
  const { day, hhmm } = simDayAndClock(new Date(iso).getTime());
  return `D+${day} ${hhmm} IST`;
}

/** Same display convention as `fmtSimTime`, but for a record that only carries a raw tick (no `at`
 * ISO string) — e.g. `EmergencyCallRecord`. Uses the same TICKS_PER_SIMULATED_HOUR scale as the
 * header's `displaySimClock` so emergency-call timestamps read "D+15 1230 IST" when the header shows
 * "D+18" (a few days ago), not "D+0" (the wall-clock epoch). The old 1-tick=1-second formula from
 * `istAt` was deliberately NOT used here because it caused call logs to always read D+0 regardless of
 * how far into the scenario the demo had progressed. */
const TICKS_PER_SIMULATED_HOUR_FMT = 400 / 72;
export function fmtSimTimeFromTick(tick: number): string {
  const elapsedMs = (tick / TICKS_PER_SIMULATED_HOUR_FMT) * 3_600_000;
  const istElapsed = elapsedMs + IST_OFFSET_MS;
  const day = Math.max(0, Math.floor(istElapsed / 86_400_000));
  const msIntoDay = ((istElapsed % 86_400_000) + 86_400_000) % 86_400_000;
  const hh = String(Math.floor(msIntoDay / 3_600_000)).padStart(2, '0');
  const mm = String(Math.floor((msIntoDay % 3_600_000) / 60_000)).padStart(2, '0');
  return `D+${day} ${hh}${mm} IST`;
}

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function todayISODate(): string {
  return new Date().toISOString().slice(0, 10);
}
