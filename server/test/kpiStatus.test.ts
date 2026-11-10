import { describe, it, expect } from 'vitest';
import { computeKpiStatus, trendDirection, trendPct } from '../modules/kpis/kpiStatus.js';

describe('kpiStatus.computeKpiStatus', () => {
  it('higher_better: on_track above warning, watch at/below warning, critical at/below critical', () => {
    expect(computeKpiStatus('X', 100, undefined, 'higher_better', 100, 70, 50).status).toBe('on_track');
    expect(computeKpiStatus('X', 70, undefined, 'higher_better', 100, 70, 50).status).toBe('watch');
    expect(computeKpiStatus('X', 50, undefined, 'higher_better', 100, 70, 50).status).toBe('critical');
  });

  it('lower_better: on_track at/below warning, watch above warning (and at/below critical), critical above critical — matches the card\'s own threshold-band boundaries exactly', () => {
    expect(computeKpiStatus('X', 10, undefined, 'lower_better', 10, 20, 30).status).toBe('on_track');
    expect(computeKpiStatus('X', 20, undefined, 'lower_better', 10, 20, 30).status).toBe('on_track');
    expect(computeKpiStatus('X', 21, undefined, 'lower_better', 10, 20, 30).status).toBe('watch');
    expect(computeKpiStatus('X', 30, undefined, 'lower_better', 10, 20, 30).status).toBe('watch');
    expect(computeKpiStatus('X', 31, undefined, 'lower_better', 10, 20, 30).status).toBe('critical');
  });

  it('neutral polarity is always on_track (no threshold judgement)', () => {
    expect(computeKpiStatus('X', 999999, undefined, 'neutral', null, null, null).status).toBe('on_track');
  });

  it('target_band: on_track near target, watch/critical as deviation grows', () => {
    expect(computeKpiStatus('X', 100, undefined, 'target_band', 100, 110, 120).status).toBe('on_track');
    expect(computeKpiStatus('X', 112, undefined, 'target_band', 100, 110, 120).status).toBe('watch');
    expect(computeKpiStatus('X', 125, undefined, 'target_band', 100, 110, 120).status).toBe('critical');
  });

  it('reason text names the KPI, value, unit and the threshold that was crossed', () => {
    const r = computeKpiStatus('Average Response Time', 74, 'min', 'lower_better', 50, 60, 80);
    expect(r.status).toBe('watch');
    expect(r.reason).toContain('74');
    expect(r.reason).toContain('60');
    expect(r.reason.toLowerCase()).toContain('average response time');
  });
});

describe('kpiStatus.trendDirection / trendPct', () => {
  it('flags up/down/flat correctly', () => {
    expect(trendDirection(110, 100)).toBe('up');
    expect(trendDirection(90, 100)).toBe('down');
    expect(trendDirection(100.1, 100)).toBe('flat');
  });

  it('computes percentage change relative to the previous value', () => {
    expect(trendPct(110, 100)).toBe(10);
    expect(trendPct(90, 100)).toBe(-10);
    expect(trendPct(5, 0)).toBe(100);
  });
});
