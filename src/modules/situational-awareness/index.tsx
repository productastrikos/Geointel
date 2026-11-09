import { useState } from 'react';
import { Polyline, Polygon, Circle, CircleMarker, Tooltip } from 'react-leaflet';
import { Users, UserCheck, Skull, MapPinned, Building2, MapPin, HeartHandshake, Search, AlertTriangle, AlertOctagon, Info, ShieldAlert, BellRing, Waves, Anchor, Droplets, HardHat, Activity, Zap } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel, EmptyState } from '../../components/ui/Primitives';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OverviewAdvisoryPanel } from '../../components/advisory/OverviewAdvisoryPanel';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { MapPanel, LegendRow, LayerToggle } from '../../components/map/MapPanel';
import { MovingMarker } from '../../components/map/MovingMarker';
import { useScenario } from '../../api/queries';
import { useLivePositions } from '../../hooks/useLiveUpdates';
import { hazardLabels } from '../../lib/hazardLabels';
import { useStore } from '../../store/uiStore';
import { useSimAlerts, useSimIncidents, useSimAssistanceRequests } from '../../store/simulationStore';
import { useMapTokens, statusColor } from '../../components/map/useMapTokens';

const MOVING_TONE: Record<string, keyof ReturnType<typeof useMapTokens>> = { team: 'accent', vehicle: 'warning', boat: 'info', helicopter: 'danger' };

const KPI_ICON: Record<string, any> = {
  total_affected_population: Users, confirmed_casualties: Skull, displaced_population: UserCheck,
  critical_zones: MapPinned, infrastructure_damage: Building2, unassessed_locations: MapPin,
  humanitarian_needs: HeartHandshake, missing_persons: Search,
  vulnerable_people_at_risk: ShieldAlert, early_warning_reach: BellRing,
  evacuated_before_landfall: Waves, fishermen_accounted_for: Anchor,
  river_level_vs_danger_mark: Droplets, inundated_area: Droplets,
  structures_assessed: HardHat, aftershock_count: Activity, aftershock_max_magnitude: Zap,
};

const ALERT_ICON: Record<string, any> = { critical: AlertOctagon, high: AlertOctagon, medium: AlertTriangle, info: Info };
const ALERT_CALLOUT_TONE: Record<string, string> = { critical: 'danger', high: 'warning', medium: 'warning', info: 'info' };

export default function SituationalAwareness() {
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const livePositions = useLivePositions(hazardMode);
  const liveAlerts = useSimAlerts(hazardMode);
  const liveIncidents = useSimIncidents(hazardMode);
  const liveAssistanceRequests = useSimAssistanceRequests(hazardMode);
  const openAlert = useStore((s) => s.openAlert);
  const openIncident = useStore((s) => s.openIncident);
  const timelineHour = useStore((s) => s.timelineHour);
  const setTimelineHour = useStore((s) => s.setTimelineHour);

  const [layers, setLayers] = useState({ footprint: true, sensors: true, settlements: true, roads: true, infra: true, moving: true, incidents: true });

  const visibleTimeline = scenario.timeline.filter((e) => e.hour <= timelineHour);
  const visibleIncidents = scenario.incidents;

  return (
    <div className="page">
      <PageHeader
        title="Situational Awareness Command Center"
        subtitle={<>{scenario.title} · {hazardLabels[hazardMode]} scenario · {scenario.region}</>}
      />

      <AttentionBanner />
      <OverviewAdvisoryPanel />

      <KpiRow kpis={scenario.kpis} icons={KPI_ICON} defaultIcon={Users} />

      <Panel title="Situational map" flush actions={
        <>
          <LayerToggle checked={layers.footprint} onChange={(v) => setLayers((l) => ({ ...l, footprint: v }))} label="Hazard footprint" />
          <LayerToggle checked={layers.sensors} onChange={(v) => setLayers((l) => ({ ...l, sensors: v }))} label="Sensors" />
          <LayerToggle checked={layers.settlements} onChange={(v) => setLayers((l) => ({ ...l, settlements: v }))} label="Villages & shelters" />
          <LayerToggle checked={layers.roads} onChange={(v) => setLayers((l) => ({ ...l, roads: v }))} label="Roads" />
          <LayerToggle checked={layers.infra} onChange={(v) => setLayers((l) => ({ ...l, infra: v }))} label="Infrastructure" />
          <LayerToggle checked={layers.moving} onChange={(v) => setLayers((l) => ({ ...l, moving: v }))} label="Teams & vehicles" />
          <LayerToggle checked={layers.incidents} onChange={(v) => setLayers((l) => ({ ...l, incidents: v }))} label="Incidents & requests" />
        </>
      }>
        <MapPanel
          center={scenario.center}
          zoom={scenario.zoom}
          height={540}
          titleText={scenario.region}
          legend={
            <>
              <LegendRow color={mt.danger} label="Blocked / critical" />
              <LegendRow color={mt.warning} label="Damaged / watch" />
              <LegendRow color={mt.success} label="Open / live" />
              <LegendRow color={mt.faint} label="Offline" />
              <LegendRow color={mt.accent} label="Teams / vehicles" shape="dot" />
            </>
          }
        >
          {layers.footprint && scenario.footprint.track && (
            <Polyline positions={scenario.footprint.track as any} pathOptions={{ color: mt.danger, weight: 3, dashArray: '6 6' }} />
          )}
          {layers.footprint && scenario.footprint.cone && (
            <Polygon positions={scenario.footprint.cone as any} pathOptions={{ color: mt.danger, weight: 1, fillOpacity: 0.08 }} />
          )}
          {layers.footprint && scenario.footprint.extent?.map((poly, i) => (
            <Polygon key={i} positions={poly as any} pathOptions={{ color: mt.info, weight: 1, fillOpacity: 0.18 }} />
          ))}
          {layers.footprint && scenario.footprint.zones?.map((z, i) => (
            <Circle key={i} center={z.center as any} radius={z.radiusKm * 1000} pathOptions={{ color: mt.warning, weight: 1.5, fillOpacity: 0.1, dashArray: '4 4' }}>
              <Tooltip>{z.label}</Tooltip>
            </Circle>
          ))}

          {layers.sensors && scenario.sensors.map((s) => {
            const c = s.status === 'live' ? mt.success : mt.faint;
            return (
              <CircleMarker key={s.id} center={s.pos as any} radius={5} pathOptions={{ color: c, fillColor: c, fillOpacity: 0.85, weight: 1 }}>
                <Tooltip>{s.name} — {s.status}{s.reading ? ` · ${s.reading}` : ''}</Tooltip>
              </CircleMarker>
            );
          })}

          {layers.settlements && scenario.settlements.map((s) => {
            const color = s.kind === 'hospital' ? mt.danger : s.kind === 'shelter' || s.kind === 'school-shelter' ? mt.success : mt.accent;
            return (
              <CircleMarker key={s.id} center={s.pos as any} radius={s.kind === 'town' ? 7 : 4} pathOptions={{ color, fillColor: color, fillOpacity: 0.8, weight: 1 }}>
                <Tooltip>{s.name} {s.occupancy !== undefined ? `· ${s.occupancy}% occupied` : s.population ? `· pop. ${s.population.toLocaleString('en-IN')}` : ''}</Tooltip>
              </CircleMarker>
            );
          })}

          {layers.roads && scenario.roads.map((r) => (
            <Polyline key={r.id} positions={r.path as any} pathOptions={{ color: statusColor(mt, r.status), weight: r.kind === 'bridge' ? 5 : 3, dashArray: r.status === 'blocked' ? '2 6' : undefined }}>
              <Tooltip>{r.name} — {r.status}</Tooltip>
            </Polyline>
          ))}

          {layers.infra && scenario.infraPoints.map((p) => (
            <CircleMarker key={p.id} center={p.pos as any} radius={6} pathOptions={{ color: statusColor(mt, p.status), fillColor: statusColor(mt, p.status), fillOpacity: 0.9, weight: 2 }}>
              <Tooltip>{p.name} ({p.kind}) — {p.status}</Tooltip>
            </CircleMarker>
          ))}

          {layers.moving && scenario.movingAssets.map((m) => <MovingMarker key={m.id} path={m.path} name={m.name} color={mt[MOVING_TONE[m.kind] ?? 'accent']} livePos={livePositions[m.id]} />)}
          {layers.incidents && liveIncidents.map((inc) => {
            const color = inc.status === 'closed' ? mt.faint : inc.severity === 'critical' ? mt.danger : inc.severity === 'high' ? mt.warning : mt.info;
            const activeRequests = liveAssistanceRequests.filter((r) => r.incidentId === inc.id && r.status !== 'rejected' && r.status !== 'unavailable');
            return (
              <CircleMarker
                key={inc.id} center={inc.location.pos as any} radius={inc.status === 'closed' ? 6 : 9}
                pathOptions={{ color, fillColor: color, fillOpacity: inc.status === 'closed' ? 0.4 : 0.85, weight: 2 }}
                eventHandlers={{ click: () => openIncident(inc.id) }}
              >
                <Tooltip>{inc.id} · {inc.typeLabel} · {inc.status}{activeRequests.length > 0 ? ` · ${activeRequests.length} active request${activeRequests.length > 1 ? 's' : ''}` : ''}</Tooltip>
              </CircleMarker>
            );
          })}
        </MapPanel>
      </Panel>

      <div className="split-wide">
        <Panel title="Alerts" eyebrow="Rule-generated, live — click one for the full drill-down" flush>
          <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {liveAlerts.filter((a) => a.status !== 'resolved').length === 0 ? (
              <EmptyState title="No open alerts" text="Nothing currently needs attention for this scenario." />
            ) : liveAlerts.filter((a) => a.status !== 'resolved').map((a) => {
              const Icon = ALERT_ICON[a.severity] ?? Info;
              return (
                <button
                  key={a.id} type="button" className={`callout callout-${ALERT_CALLOUT_TONE[a.severity]}`}
                  style={{ marginBottom: 0, textAlign: 'left', cursor: 'pointer', width: '100%', font: 'inherit', color: 'inherit' }}
                  onClick={() => openAlert(a.id)}
                >
                  <div className="callout-icon"><Icon size={16} /></div>
                  <div>
                    <div className="callout-title">{a.title}</div>
                    <div className="callout-body">{a.summary} <span style={{ color: 'var(--app-text-faint)' }}>{a.id}</span></div>
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel title="Incident feed" eyebrow="Field reports" flush>
          <ul className="list-plain">
            {visibleIncidents.map((i) => (
              <li key={i.id} style={{ padding: '10px 14px' }}>
                <div style={{ fontSize: 12, fontWeight: 700 }}>{i.location}</div>
                <div style={{ fontSize: 11.5, color: 'var(--app-text-muted)' }}>{i.text}</div>
                <div style={{ fontSize: 10, color: 'var(--app-text-faint)', marginTop: 2 }}>{new Date(i.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Timeline" eyebrow="Replay the situation on the map">
        <input
          type="range"
          min={-24}
          max={72}
          value={timelineHour}
          onChange={(e) => setTimelineHour(Number(e.target.value))}
          style={{ width: '100%' }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--app-text-faint)', marginTop: 4 }}>
          <span>T-24h</span><span style={{ fontWeight: 700, color: 'var(--app-accent)' }}>T{timelineHour >= 0 ? '+' : ''}{timelineHour}h</span><span>T+72h</span>
        </div>
        <ul className="timeline" style={{ padding: '14px 0 0', maxHeight: 260 }}>
          {visibleTimeline.slice().reverse().map((e, i) => (
            <li key={i}>
              <span className="tl-dot" />
              <div>
                <div className="tl-text">{e.text}</div>
                <div className="tl-meta">T{e.hour >= 0 ? '+' : ''}{e.hour}h</div>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
