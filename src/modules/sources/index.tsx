import { ExternalLink, ShieldAlert } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel } from '../../components/ui/Primitives';
import { ProvenanceChip } from '../../components/kpi/badges';
import { useSources } from '../../api/queries';
import { useStore } from '../../store/uiStore';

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

export default function Sources() {
  const hazardMode = useStore((s) => s.hazardMode);
  const { data } = useSources(hazardMode);

  return (
    <div className="page">
      <PageHeader
        title="Sources"
        subtitle="Every reporting agency or system referenced by a KPI or table in this scenario, what it provides, and its data provenance"
      />

      <Panel title="Reference sources" eyebrow="External links are [VERIFY] until a human confirms them" flush>
        <div className="table-wrap">
          <table className="app-table">
            <thead><tr><th>Source</th><th>Provides</th><th>Provenance</th><th>Link</th></tr></thead>
            <tbody>
              {(data ?? []).map((s) => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 700 }}>{s.name}</td>
                  <td>{s.provides}</td>
                  <td><ProvenanceChip provenance={s.provenance} /></td>
                  <td>
                    {s.externalUrl ? (
                      <a href={s.externalUrl} target="_blank" rel="noreferrer" className="app-ghost-btn btn-sm" style={{ display: 'inline-flex' }}>
                        {!s.verified && <ShieldAlert size={11} style={{ marginRight: 4, color: 'var(--app-warning)' }} />}
                        {hostnameOf(s.externalUrl)}{!s.verified && ' [VERIFY]'} <ExternalLink size={11} />
                      </a>
                    ) : (
                      <span style={{ color: 'var(--app-text-faint)', fontSize: 11 }}>No link on file [VERIFY]</span>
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
