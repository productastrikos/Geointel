import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Download, X, Info, ArrowRight, Sparkles, Check, ShieldCheck, Clock } from 'lucide-react';
import { useStore, type KpiOpen } from '../../store/uiStore';
import { useKpiInsight, useApplyAdvisory, useKpiAdvisory } from '../../api/queries';
import { fmtOf, fmtSimTime, fmtUnit, fmtTrendPct } from '../../lib/format';
import { TrendChart } from './TrendChart';
import { SourcePopover } from '../ui/SourcePopover';
import { BreakdownChart } from './BreakdownChart';
import { KpiStatusBadge } from './badges';
import { OperationalInsightsTable } from '../tables/OperationalInsightsTable';
import type { Horizon } from '@shared';

const HORIZONS: Horizon[] = ['24H', '7D', '30D', '90D'];

export function KpiDrawer({ k, onClose }: { k: KpiOpen; onClose: () => void }) {
  const hazardMode = useStore((s) => s.hazardMode);
  const openStudio = useStore((s) => s.openStudio);
  const pushToast = useStore((s) => s.pushToast);
  const navigate = useNavigate();
  const applyAdvisory = useApplyAdvisory();

  const [horizon, setHorizon] = useState<Horizon>('24H');
  const [dim, setDim] = useState('All');
  const [showForecast, setShowForecast] = useState(true);
  const [showCompare, setShowCompare] = useState(true);

  const { data, isLoading, isFetching, isError } = useKpiInsight(
    hazardMode, k.id, horizon, dim === 'All' ? undefined : dim, showForecast, showCompare, true,
  );
  const isTable = data?.displayType === 'table';
  const { data: advisory } = useKpiAdvisory(hazardMode, k.id, !!data);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function handleApply() {
    if (!advisory) return;
    applyAdvisory.mutate(
      { scenarioHazard: hazardMode, advisoryId: advisory.id, module: advisory.module, kpiId: k.id },
      { onSuccess: () => pushToast({ tone: 'success', title: 'Recommendation applied', body: 'A real task has been created and logged to the audit trail.' }) },
    );
  }

  function handleDownload() {
    if (!data) return;
    const fmt = fmtOf(data.fmt);
    const provenanceRows = [
      { label: 'Reporting agency', value: data.provenanceBlock.sourceEntity },
      { label: 'Source / dataset', value: data.provenanceBlock.sourceDocument },
      { label: 'Method', value: data.provenanceBlock.provenance === 'derived' ? 'Internal calculation' : 'Internal' },
      { label: 'Reporting area', value: data.provenanceBlock.reportingArea },
      { label: 'Last updated', value: fmtSimTime(data.provenanceBlock.lastUpdatedAt) },
      { label: 'Licence', value: data.provenanceBlock.licence },
      { label: 'Verification status', value: 'Not an official live feed' },
    ];
    const sections = [
      { type: 'kpis' as const, title: 'Headline', data: [
        { label: 'Current', value: fmtUnit(fmt(data.value), data.value, k.unit), sub: data.statusReason },
        { label: 'Target', value: data.target != null ? fmtUnit(fmt(data.target), data.target, k.unit) : '—' },
        { label: 'Status', value: data.status.replace('_', ' ') },
        ...(isTable ? [] : [{ label: 'vs previous period', value: fmtTrendPct(data.vsPreviousPct) }]),
      ] },
      ...(isTable ? [] : [
        { type: 'chart' as const, title: 'Trend & forecast', data: { kind: 'trend', series: data.series } },
        { type: 'chart' as const, title: data.breakdownDimensionLabel, data: { kind: 'breakdown', rows: data.breakdown } },
      ]),
      ...(advisory ? [{ type: 'ai' as const, title: 'Advisory', data: { headline: `${advisory.whatIsHappening} ${advisory.whyItMatters}`, applied: advisory.applied } }] : []),
      { type: 'text' as const, title: 'Definition & data provenance', data: { body: `${data.description} ${data.contextualExplanation}` } },
      { type: 'table' as const, title: 'Data provenance', data: { cols: ['Field', 'Value'], rows: provenanceRows.map((r) => [r.label, r.value]) } },
      ...(isTable ? [] : [{ type: 'table' as const, title: `Breakdown ${data.breakdownDimensionLabel}`, data: { cols: ['District', 'Value'], rows: data.breakdown.map((r) => [r.label, r.value]) } }]),
    ];
    openStudio({
      title: k.label,
      subtitle: `KPI detail · current ${fmtUnit(fmt(data.value), data.value, k.unit)} · ${data.provenanceBlock.sourceEntity}`,
      filters: isTable ? {} : { Horizon: horizon, ...(dim !== 'All' ? { District: dim } : {}) },
      sections,
    });
  }

  const dimOptions = ['All', ...(data?.districts ?? [])];
  const loading = isLoading;

  return createPortal(
    <>
      <div className="app-drawer-catcher" onClick={onClose} />
      <aside className={`app-drawer kpi-drawer ${isFetching && !isLoading ? 'is-refreshing' : ''}`} role="dialog" aria-modal="true" aria-labelledby="kpi-drawer-title" tabIndex={-1}>
        <header className="app-drawer-head">
          <span className={`kpi-icon tone-${k.tone ?? 'accent'} ${k.ai ? 'is-ai' : ''}`}>{k.icon}</span>
          <div className="app-drawer-titles">
            <h2 className="app-drawer-title" id="kpi-drawer-title">{k.label}</h2>
            <div className="app-drawer-sub">{data?.description ?? 'Loading…'}</div>
          </div>
          <button className="app-control-btn btn-sm" disabled={loading || !data} onClick={handleDownload} type="button">
            <Download size={13} /> Download
          </button>
          <button className="icon-btn sm" aria-label="Close" onClick={onClose} type="button"><X size={15} /></button>
        </header>

        {loading ? (
          <div className="app-drawer-center"><span className="app-spinner" /></div>
        ) : isError || !data ? (
          <div className="app-drawer-center" style={{ flexDirection: 'column', gap: 10 }}>
            <Info size={20} />
            <span>Could not load this KPI&rsquo;s detail. Try again shortly.</span>
          </div>
        ) : (
          <div className="app-drawer-body">
            {(() => {
              const fmt = fmtOf(data.fmt);
              return (
                <>
                  {/* Hero */}
                  <div className="kpi-hero">
                    <div>
                      <div className="kpi-hero-value">
                        <span className="kpi-hero-num astk-numeric">{fmt(data.value)}</span>
                        {k.unit && !fmt(data.value).trim().endsWith(k.unit) && <span className="kpi-hero-unit">{k.unit}</span>}
                      </div>
                      {data.target != null && (
                        <div className="kpi-hero-sub">Target: {fmtUnit(fmt(data.target), data.target, k.unit)}</div>
                      )}
                    </div>
                    <div className="kpi-hero-badges">
                      <KpiStatusBadge status={data.status} title={data.statusReason} />
                    </div>
                  </div>
                  <div className="callout callout-info" style={{ marginBottom: 14 }}>
                    <div className="callout-icon"><Info size={16} /></div>
                    <div>
                      <div className="callout-title">{data.statusReason}</div>
                      <div className="callout-body">{data.contextualExplanation}</div>
                    </div>
                  </div>

                  {isTable ? (
                    /* Table KPI: rows & columns, no chart (brief §3) */
                    <section className="kpi-well">
                      <div className="kpi-well-head">
                        <h3 className="kpi-sec-title">Rows</h3>
                        <span style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>Sortable, searchable, drill-down to the map</span>
                      </div>
                      <OperationalInsightsTable hazard={hazardMode} kind={data.insightKind!} title={k.label} compact />
                    </section>
                  ) : (
                    <>
                      {/* Filters */}
                      <div className="kpi-filters">
                        <div className="kpi-filter-row">
                          <div className="app-timeframe-control" role="tablist" aria-label="Horizon">
                            {HORIZONS.map((h) => (
                              <button key={h} role="tab" aria-selected={horizon === h} className={`app-timeframe-btn ${horizon === h ? 'is-active' : ''}`} onClick={() => setHorizon(h)} type="button">{h}</button>
                            ))}
                          </div>
                          <label className={`app-fsel ${dim !== 'All' ? 'is-on' : ''}`}>
                            <span>District</span>
                            <select value={dim} onChange={(e) => setDim(e.target.value)}>
                              {dimOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          </label>
                          {(horizon !== '24H' || dim !== 'All') && (
                            <button className="app-ghost-btn btn-sm" type="button" onClick={() => { setHorizon('24H'); setDim('All'); }}>Reset</button>
                          )}
                        </div>
                        <div className="kpi-filter-row">
                          <button className={`app-tchip is-ai ${showForecast ? 'is-on' : ''}`} aria-pressed={showForecast} onClick={() => setShowForecast((v) => !v)} type="button">
                            <span className="app-tchip-box">{showForecast && <Check size={9} strokeWidth={3} />}</span> Forecast
                          </button>
                          <button className={`app-tchip ${showCompare ? 'is-on' : ''}`} aria-pressed={showCompare} onClick={() => setShowCompare((v) => !v)} type="button">
                            <span className="app-tchip-box">{showCompare && <Check size={9} strokeWidth={3} />}</span> Compare previous
                          </button>
                        </div>
                      </div>

                      {/* Trend */}
                      <section className="kpi-well">
                        <div className="kpi-well-head">
                          <h3 className="kpi-sec-title">
                            Trend &amp; prediction
                            <SourcePopover
                              entity={data.provenanceBlock.sourceEntity} document={data.provenanceBlock.sourceDocument}
                              provenance={data.provenanceBlock.provenance} label={`${k.label} trend`}
                            />
                          </h3>
                          <div className="chart-legend">
                            <span><span className="sw-dot" style={{ background: 'var(--app-series-1)' }} /> Actual</span>
                            {showCompare && <span><span className="sw-line is-dotted" style={{ borderColor: 'var(--app-chart-ref)' }} /> Previous</span>}
                            {showForecast && <span><span className="sw-line is-dashed" style={{ borderColor: 'var(--app-forecast)' }} /> Forecast</span>}
                            {data.target != null && <span><span className="sw-line is-dashed" style={{ borderColor: 'var(--app-success)' }} /> Target</span>}
                          </div>
                        </div>
                        <TrendChart
                          series={data.series} showForecast={showForecast} showCompare={showCompare} fmt={fmt} label={k.label} target={data.target}
                          thresholdWarning={data.thresholdWarning} thresholdCritical={data.thresholdCritical} polarity={data.polarity}
                          stepped={data.fmt === 'count'}
                        />
                      </section>

                      {/* Mini stats */}
                      <div className="kpi-mini-stats">
                        <div className="app-mini-stat">
                          <div className={`v astk-numeric ${showForecast ? 'is-forecast' : 'is-none'}`}>{showForecast ? fmt(data.forecastValue) : '—'}</div>
                          <div className="l">Forecast · {horizon}</div>
                        </div>
                        <div className="app-mini-stat">
                          <div className={`v astk-numeric ${showForecast ? '' : 'is-none'}`}>{showForecast ? `±${data.forecastRangePct.toFixed(1)}%` : '—'}</div>
                          <div className="l">95% range</div>
                        </div>
                        <div className="app-mini-stat">
                          <div className={`v astk-numeric ${Math.abs(data.vsPreviousPct) < 0.05 ? 'is-none' : data.vsPreviousPct >= 0 ? 'is-good' : 'is-bad'}`}>
                            {Math.abs(data.vsPreviousPct) < 0.05 ? '–' : data.vsPreviousPct >= 0 ? '▲' : '▼'} {fmtTrendPct(data.vsPreviousPct)}
                          </div>
                          <div className="l">{data.comparisonPeriodLabel}</div>
                        </div>
                      </div>

                      {/* Breakdown */}
                      <section className="kpi-well">
                        <div className="kpi-well-head">
                          <h3 className="kpi-sec-title">Breakdown</h3>
                          <span style={{ fontSize: 10.5, color: 'var(--app-text-faint)' }}>{data.breakdownDimensionLabel}</span>
                        </div>
                        <BreakdownChart rows={data.breakdown} fmt={fmt} onPick={(label) => setDim(label)} />
                      </section>
                    </>
                  )}

                  {/* Data provenance block (brief §2) */}
                  <section className="kpi-well">
                    <div className="kpi-well-head">
                      <h3 className="kpi-sec-title"><ShieldCheck size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Data provenance</h3>
                    </div>
                    <div className="kv">
                      <dt>Reporting agency</dt><dd>{data.provenanceBlock.sourceEntity}</dd>
                      <dt>Source / dataset</dt><dd>{data.provenanceBlock.sourceDocument}</dd>
                      <dt>Method</dt><dd>{data.provenanceBlock.provenance === 'derived' ? 'Internal calculation from internal inputs' : 'Internal'}</dd>
                      <dt>Reporting area</dt><dd>{data.provenanceBlock.reportingArea}</dd>
                      <dt>Last updated</dt><dd><Clock size={11} style={{ verticalAlign: -1, marginRight: 3 }} />{fmtSimTime(data.provenanceBlock.lastUpdatedAt)}</dd>
                      <dt>Licence</dt><dd>{data.provenanceBlock.licence}</dd>
                      <dt>Verification status</dt><dd>Not an official live feed. Source reference: {data.provenanceBlock.sourceDocument}.</dd>
                      {data.provenanceBlock.derivedFrom && (
                        <><dt>Derived from</dt><dd>{data.provenanceBlock.derivedFrom.join(', ')}</dd></>
                      )}
                      {(data.thresholdWarning != null || data.thresholdCritical != null) && (
                        <><dt>Thresholds</dt><dd>Warning at {data.thresholdWarning != null ? fmtUnit(fmt(data.thresholdWarning), data.thresholdWarning, k.unit) : '—'}, critical at {data.thresholdCritical != null ? fmtUnit(fmt(data.thresholdCritical), data.thresholdCritical, k.unit) : '—'}</dd></>
                      )}
                    </div>
                  </section>

                  {/* AI advisory */}
                  <div className="kpi-advisory">
                    <div className="kpi-advisory-eyebrow">
                      <Sparkles size={12} /> AI ADVISORY
                      <span className="kpi-advisory-engine">{advisory?.label ?? 'Rule-based advisory'}</span>
                    </div>
                    {advisory ? (
                      <>
                        <p className="kpi-advisory-headline">{advisory.whatIsHappening}</p>
                        <p style={{ fontSize: 12, color: 'var(--app-text-muted)', margin: '0 0 10px' }}>{advisory.whyItMatters}</p>
                        <h4 className="kpi-sec-title">Recommended actions</h4>
                        <ul className="kpi-recs">
                          {advisory.actions.map((a, i) => (
                            <li className="kpi-rec" key={i}>
                              <span className="kpi-rec-text">{a.text} <span style={{ color: 'var(--app-text-faint)' }}>— {a.ownerAgency} · ~{a.etaHours}h</span></span>
                            </li>
                          ))}
                          <li className="kpi-rec">
                            <span className="kpi-rec-text"><b>Expected effect:</b> {advisory.expectedEffect} <span className="status-chip status-chip-neutral">{advisory.confidence} confidence</span></span>
                            {advisory.applied ? (
                              <span className="status-chip status-chip-success"><Check size={10} /> Applied{advisory.appliedResultType ? ` — ${advisory.appliedResultType}` : ''}</span>
                            ) : (
                              <button className="app-ai-btn" type="button" disabled={applyAdvisory.isPending} onClick={handleApply}>Apply <ArrowRight size={11} /></button>
                            )}
                          </li>
                        </ul>
                      </>
                    ) : <div className="app-spinner" />}
                  </div>

                  <p className="kpi-definition">
                    <Info size={13} />
                    <span><b>Definition · </b>{data.description} {data.contextualExplanation}</span>
                  </p>
                </>
              );
            })()}
          </div>
        )}

        {!loading && data && (
          <footer className="app-drawer-foot">
            <button
              className="app-primary-btn btn-md"
              type="button"
              onClick={() => { onClose(); navigate(data.drillDownTarget ?? '/situational-awareness'); }}
            >
              Open details <ArrowRight size={13} />
            </button>
          </footer>
        )}
      </aside>
    </>,
    document.body,
  );
}
