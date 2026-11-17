import { useState } from 'react';
import { ExternalLink, ShieldAlert, Copy, Check } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel } from '../../components/ui/Primitives';
import { ProvenanceChip } from '../../components/kpi/badges';
import { useSources } from '../../api/queries';
import { useStore } from '../../store/uiStore';
import type { HazardMode } from '@shared';

/** On-screen field → source mapping per hazard */
const FIELD_SOURCE_MAP: Record<HazardMode, Array<{ field: string; source: string; provenance: 'live' | 'simulated' }>> = {
  flood: [
    { field: 'River Level vs Danger Mark', source: 'CWC river gauge network', provenance: 'simulated' },
    { field: 'Inundated area (km²)', source: 'NRSC / ISRO flood extent mapping', provenance: 'simulated' },
    { field: 'People affected / evacuated', source: 'DDMA district reports', provenance: 'simulated' },
    { field: 'Shelter occupancy', source: 'State relief camp registers (DDMA)', provenance: 'simulated' },
    { field: 'Emergency calls', source: 'State Emergency Operations Centre (SEOC)', provenance: 'simulated' },
    { field: 'NDRF teams deployed', source: 'NDRF HQ deployment tracker', provenance: 'simulated' },
    { field: 'Relief supplies cover', source: 'State Warehousing Corporation / IDRN', provenance: 'simulated' },
  ],
  cyclone: [
    { field: 'Track & landfall estimate', source: 'India Meteorological Department (IMD)', provenance: 'simulated' },
    { field: 'Wind speed / surge', source: 'IMD Cyclone Warning Division', provenance: 'simulated' },
    { field: 'Evacuated before landfall', source: 'State Revenue Dept / DDMA', provenance: 'simulated' },
    { field: 'Shelter occupancy', source: 'State relief camp registers (DDMA)', provenance: 'simulated' },
    { field: 'Emergency calls', source: 'State Emergency Operations Centre (SEOC)', provenance: 'simulated' },
    { field: 'Fishermen accounted for', source: 'Fisheries Dept / Coast Guard', provenance: 'simulated' },
    { field: 'Relief supplies cover', source: 'State Warehousing Corporation / IDRN', provenance: 'simulated' },
  ],
  landslide: [
    { field: 'Rainfall vs threshold', source: 'APSAC / SILAAS rainfall monitoring', provenance: 'simulated' },
    { field: 'Roads blocked / bridges', source: 'PWD / BRO road status', provenance: 'simulated' },
    { field: 'Villages cut off', source: 'DDMA district reports', provenance: 'simulated' },
    { field: 'Shelter occupancy', source: 'State relief camp registers (DDMA)', provenance: 'simulated' },
    { field: 'Emergency calls', source: 'State Emergency Operations Centre (SEOC)', provenance: 'simulated' },
    { field: 'Airlift sorties', source: 'Air Force / NDRF aviation log', provenance: 'simulated' },
    { field: 'Relief supplies cover', source: 'State Warehousing Corporation / IDRN', provenance: 'simulated' },
  ],
  seismic: [
    { field: 'Earthquake magnitude (Mw)', source: 'National Centre for Seismology (NCS)', provenance: 'simulated' },
    { field: 'Aftershock count', source: 'NCS seismic network', provenance: 'simulated' },
    { field: 'Red-tagged structures', source: 'Urban Local Bodies / District Engineers', provenance: 'simulated' },
    { field: 'Shelter occupancy', source: 'State relief camp registers (DDMA)', provenance: 'simulated' },
    { field: 'Emergency calls', source: 'State Emergency Operations Centre (SEOC)', provenance: 'simulated' },
    { field: 'Response capacity', source: 'NDRF / SDRF deployment tracker', provenance: 'simulated' },
    { field: 'Relief supplies cover', source: 'State Warehousing Corporation / IDRN', provenance: 'simulated' },
  ],
};

/** The link's own visible label is the plain hostname (e.g. "ndrf.gov.in"), not a generic "Open" —
 * a delegate should see exactly which domain they're about to leave to without hovering or clicking.
 * Falls back to the raw URL if it's somehow not parseable. */
function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="icon-btn sm"
      aria-label="Copy link"
      title="Copy link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard access can be denied (e.g. no HTTPS context, no permission) — the address is
          // already shown as plain text right next to this button, so there's nothing else to do.
        }
      }}
    >
      {copied ? <Check size={11} /> : <Copy size={11} />}
    </button>
  );
}

export default function Sources() {
  const hazardMode = useStore((s) => s.hazardMode);
  const { data } = useSources(hazardMode);
  const fieldMap = FIELD_SOURCE_MAP[hazardMode];

  return (
    <div className="page">
      <PageHeader
        title="Sources"
        subtitle="Every field shown on-screen: what it comes from, and whether it is simulated or a live feed"
      />

      {/* Per-hazard field → source mapping */}
      <Panel title={`On-screen fields — ${hazardMode.charAt(0).toUpperCase() + hazardMode.slice(1)} scenario`} eyebrow="Every indicator shown on the SA page and where its number comes from">
        <div className="table-wrap">
          <table className="app-table sources-field-table">
            <colgroup>
              <col style={{ width: '34%' }} />
              <col style={{ width: '46%' }} />
              <col style={{ width: '20%' }} />
            </colgroup>
            <thead><tr><th>Field shown on screen</th><th>Source / data file</th><th>Provenance</th></tr></thead>
            <tbody>
              {fieldMap.map((row) => (
                <tr key={row.field}>
                  <td style={{ fontWeight: 500 }}>{row.field}</td>
                  <td style={{ fontSize: 12, color: 'var(--app-text-muted)' }}>{row.source}</td>
                  <td><ProvenanceChip provenance={row.provenance} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Reference sources" eyebrow="Agencies and systems — links confirmed once npm run check:links has run from this network" flush>
        <div className="table-wrap">
          <table className="app-table sources-agency-table">
            <colgroup>
              <col style={{ width: '22%' }} />
              <col style={{ width: '30%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '20%' }} />
            </colgroup>
            <thead><tr><th>Source</th><th>Provides</th><th>Method</th><th>Licence</th><th>Link</th></tr></thead>
            <tbody>
              {(data ?? []).map((s) => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 700 }}>{s.name}</td>
                  <td>{s.provides}</td>
                  <td><ProvenanceChip provenance={s.provenance} /></td>
                  <td style={{ color: 'var(--app-text-faint)', fontSize: 11, maxWidth: 220 }}>{s.licence}</td>
                  <td>
                    {!s.externalUrl ? (
                      <span style={{ color: 'var(--app-text-faint)', fontSize: 11 }}>No link on file — source to be confirmed</span>
                    ) : s.linkOk ? (
                      // Only a link the automated check reached, or a human has manually confirmed, is
                      // ever rendered as clickable — never send someone to a page that's known to error.
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <a href={s.externalUrl} target="_blank" rel="noreferrer" className="app-ghost-btn btn-sm" style={{ display: 'inline-flex' }}>
                          {!s.verified && <ShieldAlert size={11} style={{ marginRight: 4, color: 'var(--app-warning)' }} />}
                          {hostnameOf(s.externalUrl)} <ExternalLink size={11} />
                        </a>
                        {!s.verified && (
                          <span style={{ color: 'var(--app-text-faint)', fontSize: 10 }}>Source: to be confirmed</span>
                        )}
                        {s.linkVerifiedManually && (
                          <span style={{ color: 'var(--app-text-faint)', fontSize: 10 }} title={s.linkManualNote}>
                            Checked manually on {new Date(s.linkManualVerifiedAt ?? '').toLocaleDateString('en-IN')}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 11.5 }} title={s.linkFailureReason ? `Last check: ${s.linkFailureReason}` : 'Never checked from this network'}>
                          {hostnameOf(s.externalUrl)}
                        </span>
                        <CopyButton text={s.externalUrl} />
                        <span style={{ color: 'var(--app-text-faint)', fontSize: 10 }}>Not confirmed from this network</span>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
