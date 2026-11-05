import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileStack, X, ChevronUp, ChevronDown, Download, Eye, Pencil } from 'lucide-react';
import { useStore, type DocSection } from '../../store/uiStore';
import { fmtDate } from '../../lib/format';
import { buildSheets } from './sheets';
import { downloadExport } from '../../api/queries';
import { PaperTrendChart, PaperBreakdownChart } from './PaperChart';
import type { DocSectionSpec, ExportFormat } from '@shared';

type Format = 'PDF' | 'Excel' | 'CSV' | 'PNG';
const FORMAT_WIRE: Record<Format, ExportFormat> = { PDF: 'PDF', Excel: 'EXCEL', CSV: 'CSV', PNG: 'PNG' };

export function DocumentStudio() {
  const spec = useStore((s) => s.studioOpen)!;
  const closeStudio = useStore((s) => s.closeStudio);
  const pushToast = useStore((s) => s.pushToast);

  const [sections, setSections] = useState<DocSection[]>(() => spec.sections.map((s) => ({ ...s, include: s.include ?? true })));
  const [title, setTitle] = useState(spec.title);
  const [subtitle, setSubtitle] = useState(spec.subtitle ?? '');
  const [notes, setNotes] = useState('');
  const [format, setFormat] = useState<Format>('PDF');
  const [view, setView] = useState<'Pages' | 'Sheets'>('Pages');
  const [activeSheet, setActiveSheet] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const pageRefs = useRef<HTMLDivElement[]>([]);

  const allSections: DocSection[] = useMemo(() => {
    const included = sections.filter((s) => s.include !== false);
    return notes ? [...included, { type: 'text', title: 'Analyst notes', data: { body: notes } }] : included;
  }, [sections, notes]);

  const kpiSections = allSections.filter((s) => s.type === 'kpis');
  const otherSections = allSections.filter((s) => s.type !== 'kpis');
  const pages: DocSection[][] = [kpiSections, ...otherSections.map((s) => [s])].filter((p) => p.length > 0);
  if (pages.length === 0) pages.push([]);

  const sheets = useMemo(() => buildSheets(allSections), [allSections]);

  function move(idx: number, dir: -1 | 1) {
    setSections((arr) => {
      const next = [...arr];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return arr;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  }
  function toggle(idx: number) {
    setSections((arr) => arr.map((s, i) => (i === idx ? { ...s, include: s.include === false ? true : false } : s)));
  }

  async function handleDownload() {
    setBusy(true);
    try {
      const docSections: DocSectionSpec[] = allSections.map((s) => ({
        type: s.type, title: s.title, include: true, data: s.data,
      }));
      await downloadExport(
        { title, subtitle, sections: docSections },
        FORMAT_WIRE[format],
      );
      pushToast({ tone: 'success', title: `${format} downloaded`, body: `${title} · ${fmtDate(new Date().toISOString())} · generated on the server` });
      setDone(true);
    } catch (e) {
      pushToast({ tone: 'danger', title: 'Export failed', body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  function renderSection(sec: DocSection) {
    if (sec.type === 'kpis') {
      return (
        <div className="doc-sec" key={sec.title}>
          <h3 className="doc-h2">{sec.title}</h3>
          <div className="doc-kpis">
            {(sec.data as { label: string; value: string; sub?: string }[]).map((d) => (
              <div className="doc-kpi" key={d.label}>
                <div className="v">{d.value}</div>
                <div className="l">{d.label}</div>
                {d.sub && <div className="s">{d.sub}</div>}
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (sec.type === 'chart' && sec.data?.kind === 'trend') {
      return (
        <div className="doc-sec" key={sec.title}>
          <h3 className="doc-h2">{sec.title}</h3>
          <PaperTrendChart series={sec.data.series} />
        </div>
      );
    }
    if (sec.type === 'chart' && sec.data?.kind === 'breakdown') {
      return (
        <div className="doc-sec" key={sec.title}>
          <h3 className="doc-h2">{sec.title}</h3>
          <PaperBreakdownChart rows={sec.data.rows} />
        </div>
      );
    }
    if (sec.type === 'ai') {
      const a = sec.data as { headline: string; applied?: boolean };
      return (
        <div className="doc-sec" key={sec.title}>
          <h3 className="doc-h2">{sec.title}</h3>
          <div className="doc-ai">
            <p>{a.headline}{a.applied ? ' (Applied)' : ''}</p>
          </div>
        </div>
      );
    }
    if (sec.type === 'table') {
      const d = sec.data as { cols: string[]; rows: (string | number)[][] };
      return (
        <div className="doc-sec" key={sec.title}>
          <h3 className="doc-h2">{sec.title}</h3>
          <table className="doc-table">
            <thead><tr>{d.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {d.rows.slice(0, 30).map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} className={typeof c === 'number' ? 'num' : ''}>{typeof c === 'number' ? c.toLocaleString('en-IN') : c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    if (sec.type === 'text') {
      return (
        <div className="doc-sec" key={sec.title}>
          <h3 className="doc-h2">{sec.title}</h3>
          <p className="doc-p">{(sec.data as { body: string }).body}</p>
        </div>
      );
    }
    return null;
  }

  return createPortal(
    <>
      <div className="app-studio-catcher" />
      <div className="app-studio" role="dialog" aria-modal="true" aria-label="Document studio">
        <div className="studio-bar">
          <span className="kpi-icon tone-accent"><FileStack size={16} /></span>
          <div>
            <div className="studio-title">Document studio</div>
            <div className="studio-sub">Branded to the Astrikos letter guide · {pages.length} page{pages.length !== 1 ? 's' : ''} · {sheets.length} data sheet{sheets.length !== 1 ? 's' : ''}</div>
          </div>
          <div className="studio-steps">
            <span className="on"><Eye size={12} /> 1 · View</span>
            <span className="sep" />
            <span className="on"><Pencil size={12} /> 2 · Edit</span>
            <span className="sep" />
            <span className={done ? 'on' : ''}><Download size={12} /> 3 · Download</span>
          </div>
          <span style={{ flex: 1 }} />
          <button className="icon-btn sm" aria-label="Close" onClick={closeStudio} type="button"><X size={15} /></button>
        </div>

        <div className="studio-body">
          <div className="studio-preview">
            <div className="studio-toolbar">
              <div className="app-timeframe-control" role="tablist">
                <button className={`app-timeframe-btn ${view === 'Pages' ? 'is-active' : ''}`} onClick={() => setView('Pages')} type="button">Pages</button>
                <button className={`app-timeframe-btn ${view === 'Sheets' ? 'is-active' : ''}`} onClick={() => setView('Sheets')} type="button">Sheets</button>
              </div>
              <span className="studio-hint"><Pencil size={11} /> Click the title or subtitle to edit</span>
            </div>

            {view === 'Pages' ? (
              pages.map((pageSections, pi) => (
                <div
                  className="doc-page"
                  key={pi}
                  ref={(el) => { if (el) pageRefs.current[pi] = el; }}
                  style={{ marginBottom: 20 }}
                >
                  <div className="doc-pattern" />
                  <div className="doc-head">
                    <div>
                      <div className="doc-brand">ASTRIKOS</div>
                      <div className="doc-brand-sub">GEOINTEL</div>
                    </div>
                  </div>
                  <div className="doc-rule" />
                  <div className="doc-main">
                    {pi === 0 && (
                      <div className="doc-titleblock">
                        <div className="doc-eyebrow">ASTRIKOS GEOINTEL</div>
                        <h2 className="doc-title" contentEditable suppressContentEditableWarning onBlur={(e) => setTitle(e.currentTarget.textContent || title)}>{title}</h2>
                        <div className="doc-subtitle" contentEditable suppressContentEditableWarning onBlur={(e) => setSubtitle(e.currentTarget.textContent || subtitle)}>{subtitle}</div>
                        <div className="doc-meta">
                          <div><span>Date</span>{fmtDate(new Date().toISOString())}</div>
                          <div><span>Prepared for</span>Civil Administration</div>
                          <div><span>Prepared by</span>ASTRIKOS GEOINTEL</div>
                          <div><span>Classification</span>Internal — simulated</div>
                        </div>
                        {spec.filters && Object.keys(spec.filters).length > 0 && (
                          <div className="doc-filters">
                            {Object.entries(spec.filters).map(([k, v]) => <span key={k}><b>{k}:</b> {v}</span>)}
                          </div>
                        )}
                      </div>
                    )}
                    {pageSections.map(renderSection)}
                  </div>
                  <div className="doc-foot">
                    <span>ASTRIKOS GEOINTEL · {title}</span>
                    <span>Page {pi + 1} of {pages.length}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="sheet-grid-wrap">
                <table className="sheet-grid">
                  <thead><tr>{(sheets[activeSheet]?.cols ?? []).map((c) => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>
                    {(sheets[activeSheet]?.rows ?? []).map((r, i) => (
                      <tr key={i}>{r.map((c, j) => <td key={j}>{String(c)}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
                <div className="sheet-tabs">
                  {sheets.map((s, i) => (
                    <button key={s.name + i} className={`sheet-tab ${i === activeSheet ? 'on' : ''}`} onClick={() => setActiveSheet(i)} type="button">{s.name}</button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="studio-side">
            <div className="studio-section-label">Document</div>
            <label className="app-field">
              <span className="app-label">Title</span>
              <input className="app-input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="app-field">
              <span className="app-label">Subtitle</span>
              <input className="app-input" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
            </label>

            <div className="studio-section-label">Sections</div>
            {sections.map((s, i) => (
              <div className="studio-sec-row" key={s.title + i}>
                <input type="checkbox" checked={s.include !== false} onChange={() => toggle(i)} />
                <span className="studio-sec-name">{s.title}{s.sheetOnly ? ' · sheet only' : ''}</span>
                <button className="studio-sec-mini" onClick={() => move(i, -1)} aria-label="Move up" type="button"><ChevronUp size={13} /></button>
                <button className="studio-sec-mini" onClick={() => move(i, 1)} aria-label="Move down" type="button"><ChevronDown size={13} /></button>
              </div>
            ))}

            <label className="app-field">
              <span className="app-label">Analyst notes</span>
              <textarea className="app-textarea" placeholder="Add a note — it becomes an extra section on the document" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>

            <div className="studio-section-label">Format</div>
            <div className="app-timeframe-control" role="tablist" style={{ width: '100%' }}>
              {(['PDF', 'Excel', 'CSV', 'PNG'] as Format[]).map((f) => (
                <button key={f} className={`app-timeframe-btn ${format === f ? 'is-active' : ''}`} style={{ flex: 1 }} onClick={() => { setFormat(f); if (f === 'CSV' || f === 'Excel') setView('Sheets'); else setView('Pages'); }} type="button">{f}</button>
              ))}
            </div>
            <p className="app-help">
              {format === 'PDF' && 'Branded A4 document, exactly as previewed.'}
              {format === 'Excel' && 'One branded sheet per table, chart and summary.'}
              {format === 'CSV' && 'The sheet currently shown, UTF-8 with BOM.'}
              {format === 'PNG' && 'Each page exported as an image at 2× resolution.'}
            </p>
            <button className="app-primary-btn btn-lg" style={{ width: '100%' }} onClick={handleDownload} disabled={busy} type="button">
              {busy ? <span className="app-spinner" /> : <Download size={15} />} {busy ? 'Preparing…' : `Download ${format}`}
            </button>
            {done && <p className="app-help" style={{ color: 'var(--app-success)' }}>✓ Logged to audit trail</p>}
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
