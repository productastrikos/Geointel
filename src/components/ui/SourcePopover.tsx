import { useEffect, useRef, useState } from 'react';
import { Info, ExternalLink } from 'lucide-react';
import type { ProvenanceType } from '@shared';
import { useStore } from '../../store/uiStore';
import { useSources } from '../../api/queries';

const FIXED_LICENCE = 'Exercise dataset — for training use only. No external licence applies.';

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Honest, plain-language stand-in for "update frequency" (brief Phase 6) — this platform has no
 * per-source cadence field, so rather than invent one, each provenance category states in plain words
 * how that category behaves, using the exact "Scenario estimate using <dataset>" phrasing the Phase 1
 * wording rule carves out as allowed for internal/engine-derived values. */
function frequencyLine(name: string, provenance: ProvenanceType): string {
  if (provenance === 'simulated' || provenance === 'derived') return `Scenario estimate using ${name}`;
  if (provenance === 'live') return 'Continuous feed';
  if (provenance === 'manual') return 'Updated manually by the reporting agency';
  return 'Updated periodically by the reporting agency';
}

function Shell({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  // A real <button> here would be invalid HTML whenever this is nested inside the KPI card's own
  // <button> wrapper (and some browsers auto-close an inner button's click-handled popover anyway) —
  // a role="button" span gets the same semantics/keyboard access without that nesting problem.
  return (
    <div ref={ref} className="source-popover-anchor">
      <span
        role="button"
        tabIndex={0}
        className="icon-btn sm source-info-btn"
        aria-label={`About: ${label}`}
        title={`About: ${label}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            setOpen((o) => !o);
          }
        }}
      >
        <Info size={12} />
      </span>
      {open && (
        <div className="app-popover source-popover" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      )}
    </div>
  );
}

function SourceRow({ name, provides, provenance, externalUrl }: { name: string; provides: string; provenance: ProvenanceType; externalUrl?: string }) {
  return (
    <div className="source-popover-item">
      <div className="source-popover-name">{name}</div>
      <div className="source-popover-row"><span>Provides</span><span>{provides}</span></div>
      <div className="source-popover-row"><span>Update pattern</span><span>{frequencyLine(name, provenance)}</span></div>
      <div className="source-popover-row"><span>Licence</span><span>{FIXED_LICENCE}</span></div>
      {externalUrl && (
        <a href={externalUrl} target="_blank" rel="noreferrer" className="source-popover-link">
          {hostnameOf(externalUrl)} <ExternalLink size={10} />
        </a>
      )}
    </div>
  );
}

/**
 * ⓘ popover shown on every map layer, KPI tile, chart and screen header (brief Phase 6) — always
 * reads the SAME source list the Sources page itself renders (`useSources`), so the two screens can
 * never disagree about what a dataset is, who publishes it, or its licence.
 *
 * Two forms, depending on what the caller actually has:
 * - `sourceNames`: match against the real Sources-page catalog by name (map layers, screen headers).
 * - `entity`/`document`/`provenance`: a KPI tile or chart's own already-fixed provenance fields —
 *   literally the same fields the KPI drawer shows, so agreement is automatic (same data, not a
 *   separate copy of it).
 */
export function SourcePopover(
  props:
    | { sourceNames: string[]; label?: string }
    | { entity: string; document: string; provenance: ProvenanceType; label?: string },
) {
  const hazardMode = useStore((s) => s.hazardMode);
  const { data } = useSources(hazardMode);

  if ('entity' in props) {
    return (
      <Shell label={props.label ?? props.entity}>
        <SourceRow name={props.entity} provides={props.document} provenance={props.provenance} />
      </Shell>
    );
  }

  const matched = props.sourceNames.map((n) => (data ?? []).find((s) => s.name === n));
  return (
    <Shell label={props.label ?? props.sourceNames.join(', ')}>
      {matched.map((s, i) =>
        s ? (
          <SourceRow key={s.id} name={s.name} provides={s.provides} provenance={s.provenance as ProvenanceType} externalUrl={s.externalUrl} />
        ) : (
          <div className="source-popover-item" key={props.sourceNames[i]}>
            <div className="source-popover-name">{props.sourceNames[i]}</div>
            <div className="source-popover-row"><span>Not yet catalogued on the Sources page</span></div>
          </div>
        ),
      )}
    </Shell>
  );
}
