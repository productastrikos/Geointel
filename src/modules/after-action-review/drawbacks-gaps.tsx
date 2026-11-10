import { useState } from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { AlertOctagon } from 'lucide-react';
import { Panel } from '../../components/ui/Primitives';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { MapPanel, LegendRow } from '../../components/map/MapPanel';
import { useScenario } from '../../api/queries';
import { useStore } from '../../store/uiStore';
import { useMapTokens } from '../../components/map/useMapTokens';
import { getMapRegion } from '../../lib/mapRegions';

const SEV_TONE: Record<string, 'danger' | 'warning' | 'info' | 'neutral'> = { critical: 'danger', high: 'warning', medium: 'info', low: 'neutral' };

export default function Drawbacks() {
  const scenario = useScenario();
  const theme = useStore((s) => s.theme);
  const hazardMode = useStore((s) => s.hazardMode);
  const mt = useMapTokens(theme);
  const SEV_COLOR: Record<string, string> = { critical: mt.danger, high: mt.warning, medium: mt.info, low: mt.faint };
  const [selected, setSelected] = useState(scenario.gaps[0]?.id ?? null);
  const active = scenario.gaps.find((g) => g.id === selected);

  return (
    <>
    <div className="split-wide">
      <Panel title="Gaps" eyebrow="What went wrong or was slow" flush>
        <ul className="list-plain">
          {scenario.gaps.map((g) => (
            <li key={g.id}>
              <button className={`row-btn ${selected === g.id ? 'is-active' : ''}`} onClick={() => setSelected(g.id)} type="button">
                <span className="kpi-icon" style={{ background: 'var(--app-danger-bg)', color: 'var(--app-danger)' }}><AlertOctagon size={14} /></span>
                <div className="grow">
                  <div className="t">{g.title}</div>
                  <div className="m">{g.location} · impact: {g.impact}</div>
                  <div className="m">Root cause: {g.rootCause}</div>
                </div>
                <span className={`status-chip status-chip-${SEV_TONE[g.severity]}`}>{g.severity}</span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Location" flush>
        <MapPanel
          center={active ? active.pos : scenario.center}
          zoom={scenario.zoom + 1}
          bounds={getMapRegion(hazardMode).bounds}
          minZoom={getMapRegion(hazardMode).minZoom}
          height={420}
          titleText={active?.location}
          legend={<>
            <LegendRow color={mt.danger} label="Critical" />
            <LegendRow color={mt.warning} label="High" />
            <LegendRow color={mt.info} label="Medium" />
          </>}
        >
          {scenario.gaps.map((g) => (
            <CircleMarker
              key={g.id}
              center={g.pos as any}
              radius={g.id === selected ? 10 : 6}
              pathOptions={{ color: SEV_COLOR[g.severity], fillColor: SEV_COLOR[g.severity], fillOpacity: g.id === selected ? 1 : 0.7, weight: g.id === selected ? 3 : 1 }}
              eventHandlers={{ click: () => setSelected(g.id) }}
            >
              <Tooltip>{g.title}</Tooltip>
            </CircleMarker>
          ))}
        </MapPanel>
        {active && (
          <div className="panel-pad">
            <div className="kv">
              <dt>Impact</dt><dd>{active.impact}</dd>
              <dt>Root cause</dt><dd>{active.rootCause}</dd>
              <dt>Severity</dt><dd><span className={`status-chip status-chip-${SEV_TONE[active.severity]}`}>{active.severity}</span></dd>
            </div>
          </div>
        )}
      </Panel>
    </div>
    <Panel title="Operational insights" eyebrow="Unresolved incidents">
      <OperationalInsightsTable hazard={hazardMode} kind="unresolved_incident" title="Unresolved Incidents" />
    </Panel>
    </>
  );
}
