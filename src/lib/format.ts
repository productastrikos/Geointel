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

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function todayISODate(): string {
  return new Date().toISOString().slice(0, 10);
}
