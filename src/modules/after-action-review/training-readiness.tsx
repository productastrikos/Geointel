import { Calendar } from 'lucide-react';
import { Panel } from '../../components/ui/Primitives';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { useScenario } from '../../api/queries';
import { useStore } from '../../store/uiStore';

const RAG_BG: Record<string, string> = { normal: 'var(--app-success-bg)', warning: 'var(--app-warning-bg)', critical: 'var(--app-danger-bg)' };
const RAG_FG: Record<string, string> = { normal: 'var(--app-success)', warning: 'var(--app-warning)', critical: 'var(--app-danger)' };

export default function Training() {
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const districts = [...new Set(scenario.readiness.map((r) => r.district))];
  const agencies = [...new Set(scenario.readiness.map((r) => r.agency))];

  return (
    <>
      <Panel title="Operational insights" eyebrow="Outstanding recommendations">
        <OperationalInsightsTable hazard={hazardMode} kind="outstanding_recommendation" title="Outstanding Recommendations" />
      </Panel>

      <Panel title="Recommendations" eyebrow="Each drawback linked to a fix" flush>
        <ul className="list-plain">
          {scenario.training.map((t) => {
            const gap = scenario.gaps.find((g) => g.id === t.gapId);
            return (
              <li key={t.gapId} style={{ padding: '12px 16px' }}>
                <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--app-text-faint)', marginBottom: 3 }}>{t.kind} · from: {gap?.title}</div>
                <div style={{ fontSize: 13 }}>{t.recommendation}</div>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel title="Readiness scorecard" eyebrow="By district and agency" flush>
        <div className="table-wrap">
          <table className="app-table compact">
            <thead>
              <tr>
                <th>District</th>
                {agencies.map((a) => <th key={a}>{a}</th>)}
              </tr>
            </thead>
            <tbody>
              {districts.map((d) => (
                <tr key={d}>
                  <td style={{ fontWeight: 700 }}>{d}</td>
                  {agencies.map((a) => {
                    const cell = scenario.readiness.find((r) => r.district === d && r.agency === a);
                    return (
                      <td key={a}>
                        <span style={{ background: RAG_BG[cell?.rag ?? 'normal'], color: RAG_FG[cell?.rag ?? 'normal'], padding: '2px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>
                          {cell?.rag ?? '—'}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid-2">
        <Panel title="Proposed training calendar">
          <ul className="list-plain">
            {scenario.trainingCalendar.map((c) => (
              <li key={c.month} style={{ padding: '9px 2px', display: 'flex', gap: 10 }}>
                <span className="status-chip status-chip-accent" style={{ minWidth: 40, justifyContent: 'center' }}><Calendar size={10} /> {c.month}</span>
                <span style={{ fontSize: 12.5 }}>{c.activity}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="What we'll do differently next time">
          <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: 1.5 }}>
            {scenario.differentlyNextTime.map((d, i) => <li key={i}>{d}</li>)}
          </ol>
        </Panel>
      </div>
    </>
  );
}
