import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiJson } from '../../api/client';
import { Circle, CircleMarker, Marker, Polyline, Tooltip } from 'react-leaflet';
import { mapIcon } from './mapIcons';
import type { HazardMode, LatLng } from '@shared';
import { useSimFeed, useSimTick, useSimState, useSimIncidents } from '../../store/simulationStore';
import { useHazardTiles, type ReplayEvent } from '../../api/queries';
import { fmtSimTimeFromTick } from '../../lib/format';
import { RAIN_SIMPLE_STEPS } from '@simulation';
import type { ScenarioData } from '@shared';

type Mt = { danger: string; warning: string; accent: string; info: string };

const RAIN_BLUE = '#3b82f6';

/** Event badges stacked at the top of the map (the rain badge's own style, one per active event). Landslide's
 * hazard badge IS its rainfall reading, so it doesn't get a second "heavy rain" badge. All values come from
 * the live hazard header tile — the same source as the status bar and the rest of the page. */
export function MapRainFx({ hazard }: { hazard: HazardMode }) {
  const header = useHazardTiles(hazard).data?.header;
  const rain = header?.rain;
  const badge = header?.badge;
  const heavyRain = !!rain && rain.ratio >= 0.5;
  if (!badge && !heavyRain) return null;
  return (
    <>
      <div className="map-badges" role="status">
        {badge && <div className={`map-rain-badge tone-${badge.tone}${badge.blink ? ' over' : ''}`}>{badge.text}</div>}
        {heavyRain && hazard !== 'landslide' && (
          <div className={`map-rain-badge${rain!.ratio >= 1 ? ' over' : ''}`}>
            Heavy rain · {rain!.mm72} / {rain!.limitMm} mm ({Math.round(rain!.ratio * 100)}%){rain!.ratio >= 1 ? ' — limit crossed' : ''}
          </div>
        )}
      </div>
    </>
  );
}

const midpoint = (path: readonly (readonly number[])[]): LatLng | null => {
  if (!path || path.length === 0) return null;
  const p = path[Math.floor(path.length / 2)];
  return [p[0], p[1]];
};

/**
 * Live map effects, all driven by the same simulation tick as everything else (no extra API calls):
 *  - a soft red glow under every blocked road (the road itself is animated via CSS);
 *  - a ripple at the epicentre / the affected district each time a tremor is logged (seismic);
 *  - a pulsing "slope failure" marker where the rainfall limit was crossed, with the 3 simple steps.
 * Rendered inside `<MapPanel>` so it sits on the Leaflet map.
 */
export function MapLiveEffects({ hazard, scenario, mt, maxTick = Infinity }: { hazard: HazardMode; scenario: ScenarioData; mt: Mt; maxTick?: number }) {
  const feed = useSimFeed(hazard);
  // Crossings that happened before this page opened (the live feed only holds the last 60 events) come
  // from the event log, fetched once; new ones arrive through the feed.
  const { data: past } = useQuery({
    queryKey: ['mapSlides', hazard],
    queryFn: async () => (await apiJson<{ events: ReplayEvent[] }>('/after-action/replay?scenarioHazard=' + hazard)).events.filter((e) => e.kind === 'rainfall.threshold_crossed'),
    staleTime: 60_000,
    enabled: hazard === 'landslide' || hazard === 'seismic',
  });
  // Slope failures persist on the map even after their feed row scrolls away.
  const slides = useRef(new Map<string, { pos: LatLng; message: string }>());
  for (const e of [...(past ?? []), ...feed]) {
    if (e.kind !== 'rainfall.threshold_crossed' || e.tick > maxTick) continue;
    const road = scenario.roads.find((r) => r.id === e.data?.roadId);
    const pos = road ? midpoint(road.path as any) : null;
    const key = `${e.tick}`;
    if (pos && !slides.current.has(key)) slides.current.set(key, { pos, message: String(e.data?.message ?? '') });
  }

  const incidents = useSimIncidents(hazard).filter((i) => i.reportedAtTick <= maxTick);
  const rain = useHazardTiles(hazard).data?.header.rain;
  const tremors = feed.filter((e) => e.kind === 'tremor').slice(-4);
  const aftershocks = feed.filter((e) => e.kind === 'aftershock').slice(-2);
  const epicentre: LatLng = (scenario.footprint?.zones?.[0]?.center as LatLng | undefined) ?? scenario.center;

  const damagedInfra = scenario.infraPoints.filter((p) => p.status !== 'open');

  return (
    <>
      {/* Heavy rain: a blue rain cell over the area, labelled with the reading against the limit. */}
      {rain && rain.ratio >= 0.5 && (
        <Circle center={scenario.center as any} radius={16000} interactive={false}
          pathOptions={{ color: RAIN_BLUE, fillColor: RAIN_BLUE, weight: 1.5, dashArray: '6 6', className: 'map-rain-cell' }} />
      )}

      {/* Everything that has gone wrong blinks: incidents, cut-off villages, damaged ports/airstrips. */}
      {incidents.map((inc) => {
        const c = inc.severity === 'critical' ? mt.danger : inc.severity === 'high' ? mt.warning : mt.info;
        return <CircleMarker key={`blink-inc-${inc.id}`} center={inc.location.pos as any} radius={22} interactive={false}
          pathOptions={{ color: c, fillColor: c, weight: 2, className: inc.severity === 'critical' ? 'map-blink-fast' : 'map-blink' }} />;
      })}
      {scenario.cutoffVillages.map((v) => (
        <CircleMarker key={`blink-cut-${v.id}`} center={v.pos as any} radius={15} interactive={false}
          pathOptions={{ color: mt.warning, fillColor: mt.warning, weight: 2, className: 'map-blink' }} />
      ))}
      {scenario.cutoffVillages.map((v) => (
        <Marker key={`icon-cut-${v.id}`} position={v.pos as any} icon={mapIcon('cutoff', { size: 20 })}>
          <Tooltip>{v.name} — cut off · {v.people.toLocaleString('en-IN')} people</Tooltip>
        </Marker>
      ))}
      {scenario.roads.filter((r) => r.status === 'blocked' && r.path.length > 0).map((r) => (
        <Marker key={`icon-road-${r.id}`} position={r.path[Math.floor(r.path.length / 2)] as any} icon={mapIcon('blockedRoad', { size: 20 })}>
          <Tooltip>{r.name} — blocked</Tooltip>
        </Marker>
      ))}
      {damagedInfra.map((p) => (
        <Marker key={`icon-infra-${p.id}`} position={p.pos as any} icon={mapIcon('warning', { size: 20 })}>
          <Tooltip>{p.name} ({p.kind}) — {p.status}</Tooltip>
        </Marker>
      ))}
      {damagedInfra.map((p) => (
        <CircleMarker key={`blink-infra-${p.id}`} center={p.pos as any} radius={14} interactive={false}
          pathOptions={{ color: p.status === 'blocked' ? mt.danger : mt.warning, fillColor: p.status === 'blocked' ? mt.danger : mt.warning, weight: 2, className: 'map-blink' }} />
      ))}

      {/* Earthquake: the epicentre beacon blinks; each aftershock sends a bigger ripple. */}
      {hazard === 'seismic' && (
        <CircleMarker center={epicentre as any} radius={18} interactive={false}
          pathOptions={{ color: mt.danger, fillColor: mt.danger, weight: 2, className: 'map-blink-fast' }} />
      )}
      {aftershocks.map((e) => (
        <CircleMarker key={`after-${e.tick}`} center={epicentre as any} radius={30 + Number(e.data?.magnitude ?? 3) * 8} interactive={false}
          pathOptions={{ color: mt.danger, weight: 3, fillOpacity: 0.08, className: 'map-ripple' }} />
      ))}

      {scenario.roads.filter((r) => r.status === 'blocked').map((r) => (
        <Polyline key={`glow-${r.id}`} positions={r.path as any} interactive={false} pathOptions={{ color: mt.danger, weight: 12, opacity: 0.22, className: 'road-glow' }} />
      ))}

      {hazard === 'seismic' && tremors.map((e) => {
        const district = scenario.districts?.find((d) => d.name === e.data?.district);
        const mag = Number(e.data?.magnitude ?? 3);
        const felt = mag >= 3.8;
        return (
          // The key includes the tick, so a new tremor mounts a fresh ring and the CSS animation replays.
          <CircleMarker key={`tremor-${e.tick}`} center={(district?.center ?? epicentre) as any} radius={10 + mag * 4} interactive={false}
            pathOptions={{ color: felt ? mt.danger : mt.warning, weight: 2, fillOpacity: 0.06, className: 'map-ripple' }} />
        );
      })}

      {[...slides.current.entries()].filter(([key]) => Number(key) <= maxTick).map(([key, s]) => (
        <CircleMarker key={`slide-${key}`} center={s.pos as any} radius={11}
          pathOptions={{ color: '#92400e', fillColor: mt.warning, fillOpacity: 0.9, weight: 3, className: 'map-slide-pulse' }}>
          <Tooltip>
            <strong>Slope failure</strong> — rainfall limit crossed
            <br /><span style={{ opacity: 0.75 }}>{RAIN_SIMPLE_STEPS}</span>
          </Tooltip>
        </CircleMarker>
      ))}
    </>
  );
}

const STATUS_DOT: Record<string, string> = { green: 'var(--app-success)', amber: 'var(--app-warning)', red: 'var(--app-danger)' };

/**
 * A live status bar along the bottom of the map: LIVE badge + simulation clock, the hazard's own header
 * readings (river, wind, tremors…) and the counts a duty officer glances at (incidents, blocked roads,
 * open alerts). Reads the same store/tile data as every other panel, so it always agrees with them.
 */
export function MapLiveHud({ hazard, scenario, incidentCount, criticalCount, openAlerts, affected, sheltered }: {
  hazard: HazardMode; scenario: ScenarioData; incidentCount: number; criticalCount: number; openAlerts: number; affected: number; sheltered: number;
}) {
  const tick = useSimTick(hazard);
  const connected = useSimState(hazard).connected;
  const header = useHazardTiles(hazard).data?.header;
  const blocked = scenario.roads.filter((r) => r.status === 'blocked').length;
  const fields = (header?.fields ?? []).filter((f) => !/magnitude|depth|epicentre|expected landfall|category/i.test(f.label)).slice(0, 2);

  return (
    <div className="map-hud" role="status" aria-label="Live map status">
      <span className={`map-hud-live${connected ? '' : ' off'}`}><i />{connected ? 'LIVE' : 'OFFLINE'}</span>
      <span className="map-hud-clock">{fmtSimTimeFromTick(tick)}</span>
      {header && <i className="map-hud-dot" title={header.label} style={{ background: STATUS_DOT[header.status] ?? 'var(--app-text-faint)' }} />}
      {fields.map((f) => (
        <span key={f.label} className="map-hud-chip"><b>{f.label}</b> {f.value}</span>
      ))}
      <span className="map-hud-sep" />
      <span className="map-hud-chip">Est. affected: <b>{Math.round(affected).toLocaleString('en-IN')}</b></span>
      <span className="map-hud-chip">Sheltered: <b>{Math.round(sheltered).toLocaleString('en-IN')}</b> / {Math.round(affected).toLocaleString('en-IN')} ({affected > 0 ? Math.min(100, Math.round((sheltered / affected) * 100)) : 0}%)</span>
      <span className="map-hud-chip"><b>{incidentCount}</b> incidents{criticalCount > 0 ? <em> · {criticalCount} critical</em> : null}</span>
      <span className="map-hud-chip"><b>{blocked}</b> roads blocked</span>
      <span className="map-hud-chip"><b>{openAlerts}</b> open alerts</span>
    </div>
  );
}
