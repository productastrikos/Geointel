import { describe, it, expect } from 'vitest';
import { fmtPct, fmtCount, fmtFull, fmtUnit, fmtTrendPct, fmtOf, fmtSimTime } from './format';

/** A value that already carries its own unit suffix (fmtPct always bakes in "%") must never have that
 * same unit appended again — the "98.0% %" / "Target 77.0% %" bug. */
describe('fmtUnit never doubles a unit the formatted value already carries', () => {
  it('a pct-formatted value with unit "%" is returned unchanged, not suffixed again', () => {
    expect(fmtUnit(fmtPct(98), 98, '%')).toBe('98.0%');
    expect(fmtUnit(fmtPct(77), 77, '%')).toBe('77.0%');
    expect(fmtUnit(fmtPct(0), 0, '%')).toBe('0.0%');
  });

  it('a count-formatted value still gets its real unit appended once (not suppressed)', () => {
    expect(fmtUnit(fmtCount(3400), 3400, 'people')).toBe('3.4k people');
    expect(fmtUnit(fmtFull(1), 1, 'people')).toBe('1 person'); // singularises, still appended exactly once
    expect(fmtUnit(fmtFull(250), 250, 'villages')).toBe('250 villages');
  });

  it('no fmt/unit combination ever produces a doubled unit token, across every formatter this app uses', () => {
    const cases: Array<{ fmt: 'pct' | 'count' | 'full'; unit: string; value: number }> = [
      { fmt: 'pct', unit: '%', value: 98 }, { fmt: 'pct', unit: '%', value: 113.4 },
      { fmt: 'count', unit: 'people', value: 38200 }, { fmt: 'full', unit: 'people', value: 1 },
      { fmt: 'count', unit: 'villages', value: 4 }, { fmt: 'count', unit: 'families', value: 8566 },
    ];
    for (const c of cases) {
      const formatted = fmtUnit(fmtOf(c.fmt)(c.value), c.value, c.unit);
      const unitOccurrences = formatted.split(c.unit).length - 1;
      expect(unitOccurrences, `"${formatted}" repeats unit "${c.unit}"`).toBeLessThanOrEqual(1);
      expect(formatted).not.toMatch(/%\s*%/);
    }
  });
});

describe('fmtTrendPct', () => {
  it('reads as "No change" only below the 0.05 magnitude floor, a real sign+percentage otherwise', () => {
    expect(fmtTrendPct(0.01)).toBe('No change');
    expect(fmtTrendPct(0.1)).toBe('+0.1%');
    expect(fmtTrendPct(-0.1)).toBe('-0.1%');
  });
});

describe('fmtSimTime', () => {
  const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

  it('renders "D+0 HHMM IST" for a timestamp on the scenario\'s first day', () => {
    const iso = new Date(SIM_EPOCH_MS + 5.5 * 3600 * 1000).toISOString(); // 05:30 UTC = 11:00 IST
    expect(fmtSimTime(iso)).toBe('D+0 1100 IST');
  });

  it('advances the exercise-day count exactly every 24h, independent of the viewer\'s own timezone', () => {
    const iso = new Date(SIM_EPOCH_MS + 86_400_000 + 2 * 3600 * 1000).toISOString(); // +1 day, 02:00 UTC = 07:30 IST
    expect(fmtSimTime(iso)).toBe('D+1 0730 IST');
  });

  /** The bug this guards: `day` used to be floored from raw UTC elapsed ms while `hh:mm` came from a
   * separate IST `Intl` conversion — two different reference frames that disagree for ~5.5h around
   * every UTC day boundary, so a strictly later instant could print an earlier-looking "D+N HH:MM"
   * (confirmed on flood: Impact's displayed time printed before Warning's own). */
  it('never prints an earlier D+N/HH:MM for a later instant, across a UTC day boundary', () => {
    const toMinutes = (label: string) => {
      const m = /^D\+(\d+) (\d{2})(\d{2}) IST$/.exec(label);
      if (!m) throw new Error(`unexpected format: ${label}`);
      return Number(m[1]) * 1440 + Number(m[2]) * 60 + Number(m[3]);
    };
    let prev = -Infinity;
    // Sweep every 5 minutes across 3 full days — crosses the UTC day boundary (and the ~5.5h IST-vs-UTC
    // skew window around it) many times over.
    for (let ms = SIM_EPOCH_MS; ms < SIM_EPOCH_MS + 3 * 86_400_000; ms += 5 * 60_000) {
      const minutes = toMinutes(fmtSimTime(new Date(ms).toISOString()));
      expect(minutes, `at ms=${ms}`).toBeGreaterThanOrEqual(prev);
      prev = minutes;
    }
  });
});
