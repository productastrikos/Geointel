import { useState } from 'react';
import { ExternalLink, ShieldAlert, Copy, Check } from 'lucide-react';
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

  return (
    <div className="page">
      <PageHeader
        title="Sources"
        subtitle="What you are looking at: every reporting agency or system this scenario references, what each one provides, and its data provenance"
      />

      <Panel title="Reference sources" eyebrow="Links are clickable only once npm run check:links has confirmed them from this network" flush>
        <div className="table-wrap">
          <table className="app-table">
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
