import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiJson } from '../../api/client';
import { CircleMarker, Polyline, Tooltip } from 'react-leaflet';
import type { HazardMode, LatLng } from '@shared';
import { useSimFeed, useSimTick, useSimState } from '../../store/simulationStore';
import { useHazardTiles, type ReplayEvent } from '../../api/queries';
import { fmtSimTimeFromTick } from '../../lib/format';
import { RAIN_SIMPLE_STEPS } from '@simulation';
import type { ScenarioData } from '@shared';

type Mt = { danger: string; warning: string; accent: string };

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
export function MapLiveEffects({ hazard, scenario, mt }: { hazard: HazardMode; scenario: ScenarioData; mt: Mt }) {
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
    if (e.kind !== 'rainfall.threshold_crossed') continue;
    const road = scenario.roads.find((r) => r.id === e.data?.roadId);
    const pos = road ? midpoint(road.path as any) : null;
    const key = `${e.tick}`;
    if (pos && !slides.current.has(key)) slides.current.set(key, { pos, message: String(e.data?.message ?? '') });
  }

  const tremors = feed.filter((e) => e.kind === 'tremor').slice(-4);
  const epicentre: LatLng = (scenario.footprint?.zones?.[0]?.center as LatLng | undefined) ?? scenario.center;

  return (
    <>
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

      {[...slides.current.entries()].map(([key, s]) => (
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
export function MapLiveHud({ hazard, scenario, incidentCount, criticalCount, openAlerts }: {
  hazard: HazardMode; scenario: ScenarioData; incidentCount: number; criticalCount: number; openAlerts: number;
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
      <span className="map-hud-chip"><b>{incidentCount}</b> incidents{criticalCount > 0 ? <em> · {criticalCount} critical</em> : null}</span>
      <span className="map-hud-chip"><b>{blocked}</b> roads blocked</span>
      <span className="map-hud-chip"><b>{openAlerts}</b> open alerts</span>
    </div>
  );
}
