import { useEffect, useMemo, useState } from 'react';
import { Marker, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Pause, Play } from 'lucide-react';
import type { HazardMode, LatLng, ScenarioData } from '@shared';
import { useSimIncidents, useSimNdrfPositions } from '../../store/simulationStore';
import { HeatLayer, type HeatPoint } from './HeatLayer';
import { PathFlow } from './PathFlow';
import { mapIcon } from './mapIcons';

const GREEN = '#16a34a';
const BLUE = '#2563eb';

/** One simulated hour is 400/72 ticks; the clock and the timeline both count days from that. */
export const TICKS_PER_DAY = (400 / 72) * 24;

const dist = (a: LatLng, b: LatLng) => Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * Math.cos((a[0] * Math.PI) / 180));
const SEVERITY_RANK: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 };

/** The point `frac` (0..1) of the way along a path by length — used to park each route chip clear of the
 * district names, which sit near the middle of their areas. */
function pointAlong(path: LatLng[], frac: number): LatLng {
  const seg = path.slice(1).map((p, i) => dist(path[i], p));
  let target = seg.reduce((a, b) => a + b, 0) * Math.min(0.95, frac);
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i] || i === seg.length - 1) {
      const f = seg[i] > 0 ? Math.min(1, target / seg[i]) : 0;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f];
    }
    target -= seg[i];
  }
  return path[0];
}

const chipIcons = new Map<number, L.DivIcon>();
function routeChip(n: number): L.DivIcon {
  let icon = chipIcons.get(n);
  if (!icon) {
    icon = L.divIcon({ className: 'place-icon', html: `<div class="evac-chip">Route ${n}</div>`, iconSize: [0, 0], iconAnchor: [0, 0] });
    chipIcons.set(n, icon);
  }
  return icon;
}

// ── Evacuation routes ────────────────────────────────────────────────────────────────────────────

interface EvacRoute { id: string; label: string; path: LatLng[] }

/** Up to three routes leading away from the hazard zone: each follows a real road that is still passable,
 * oriented so it runs away from the hazard, and ends at the nearest lower-risk district. Labelled with
 * both names — "Evacuation Route 1 — NH 13 → Tezpur". Falls back to a direct line when there is no road. */
function evacRoutes(scenario: ScenarioData): EvacRoute[] {
  const hazard = ((scenario.footprint?.zones?.[0]?.center as LatLng | undefined) ?? scenario.center) as LatLng;
  const districts = scenario.districts ?? [];
  const lowest = Math.min(...districts.map((d) => SEVERITY_RANK[d.severity] ?? 0));
  const safe = districts.filter((d) => (SEVERITY_RANK[d.severity] ?? 0) <= Math.max(lowest, 1) && dist(d.center, hazard) > 3);
  const candidates = safe.length > 0 ? safe : districts.filter((d) => dist(d.center, hazard) > 3);
  if (candidates.length === 0) return [];

  const used = new Set<string>();
  const pickDistrict = (from: LatLng) => {
    const free = candidates.filter((d) => !used.has(d.name));
    const pool = free.length > 0 ? free : candidates;
    const best = [...pool].sort((a, b) => dist(a.center, from) - dist(b.center, from))[0];
    used.add(best.name);
    return best;
  };

  const roads = scenario.roads.filter((r) => r.status !== 'blocked' && r.path.length >= 2).slice(0, 3);
  const routes: EvacRoute[] = [];
  roads.forEach((r, i) => {
    const raw = r.path as LatLng[];
    const path = dist(raw[0], hazard) <= dist(raw[raw.length - 1], hazard) ? raw : [...raw].reverse();
    const to = pickDistrict(path[path.length - 1]);
    routes.push({ id: r.id, label: `Evacuation Route ${i + 1} — ${r.name} → ${to.name}`, path: [...path, to.center as LatLng] });
  });
  if (routes.length === 0) {
    for (let i = 0; i < Math.min(2, candidates.length); i++) {
      const to = pickDistrict(hazard);
      routes.push({ id: `direct-${i}`, label: `Evacuation Route ${i + 1} — direct → ${to.name}`, path: [hazard, to.center as LatLng] });
    }
  }
  return routes;
}

/** Thick green dashed routes with chevrons flowing away from the hazard and an evacuation-point icon at
 * the start of each. Purely derived from the scenario's own roads and districts. */
export function EvacuationRoutes({ scenario }: { scenario: ScenarioData }) {
  const routes = useMemo(() => evacRoutes(scenario), [scenario]);
  return (
    <>
      {routes.map((r) => (
        <Polyline key={r.id} positions={r.path as any} pathOptions={{ color: GREEN, weight: 6, opacity: 0.9, dashArray: '12 9', className: 'evac-line' }}>
          <Tooltip sticky className="evac-label">{r.label}</Tooltip>
        </Polyline>
      ))}
      {routes.map((r, i) => (
        <Marker key={`chip-${r.id}`} position={pointAlong(r.path, 0.25 + i * 0.08) as any} icon={routeChip(i + 1)} interactive={false} keyboard={false} />
      ))}
      {routes.map((r) => <PathFlow key={`flow-${r.id}`} path={r.path} kind="chevron" color="#bbf7d0" count={4} periodSec={11} size={18} />)}
      {routes.map((r) => (
        <Marker key={`pt-${r.id}`} position={r.path[0] as any} icon={mapIcon('evac', { size: 20 })} interactive={false} />
      ))}
    </>
  );
}

// ── NDRF team movement ───────────────────────────────────────────────────────────────────────────

/** Average road speed used to estimate a team's ETA from its distance to the incident. */
const TEAM_SPEED_KMH = 40;

/** A dotted line from each active NDRF team to its incident — blue while in transit (with a dot travelling
 * along it), green once on scene. A team uses its explicit assignment when the engine has one; otherwise an
 * En-route / On-site team is shown heading to the nearest open incident (the engine only records an explicit
 * assignment for approved assistance requests). Hover: "NDRF Team 4 · ETA 45 min". */
export function NdrfMovementLines({ hazard, scenario }: { hazard: HazardMode; scenario: ScenarioData }) {
  const incidents = useSimIncidents(hazard).filter((i) => i.status !== 'closed');
  const live = useSimNdrfPositions(hazard);
  const rows = scenario.ndrfTeams
    .filter((t) => t.status === 'En-route' || t.status === 'On-site' || t.assignedIncidentId)
    .map((t) => {
      const from = (live[t.id] ?? t.pos) as LatLng;
      const inc = incidents.find((i) => i.id === t.assignedIncidentId)
        ?? [...incidents].sort((x, y) => dist(x.location.pos as LatLng, from) - dist(y.location.pos as LatLng, from))[0];
      if (!inc) return null;
      const to = inc.location.pos as LatLng;
      const onScene = t.status === 'On-site';
      const km = dist(from, to);
      const etaMin = Math.max(1, Math.round(t.etaHours !== undefined && !live[t.id] ? t.etaHours * 60 : (km / TEAM_SPEED_KMH) * 60));
      return { t, from, to, onScene, label: `${t.battalion} · ${onScene ? 'On scene' : `ETA ${etaMin} min`}` };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  return (
    <>
      {rows.map((r) => (
        <Polyline key={`ndrf-line-${r.t.id}`} positions={[r.from, r.to] as any}
          pathOptions={{ color: r.onScene ? GREEN : BLUE, weight: 4, opacity: 1, dashArray: '2 8', lineCap: 'round' }}>
          <Tooltip sticky>{r.label}</Tooltip>
        </Polyline>
      ))}
      {rows.filter((r) => !r.onScene).map((r) => (
        <PathFlow key={`ndrf-dot-${r.t.id}`} path={[r.from, r.to]} kind="dot" color={BLUE} count={1} periodSec={6} size={11} />
      ))}
    </>
  );
}

// ── Population impact heat layer ─────────────────────────────────────────────────────────────────

/** Weight bands match the legend: 100–500 light orange, 500–2000 orange, 2000+ red. */
const popWeight = (n: number) => (n >= 2000 ? 1 : n >= 500 ? 0.6 : n >= 100 ? 0.3 : 0.12);

export function PopulationHeat({ scenario }: { scenario: ScenarioData }) {
  const points: HeatPoint[] = useMemo(
    () => scenario.settlements
      .filter((s) => (s.kind === 'village' || s.kind === 'town') && (s.population ?? 0) > 0)
      .map((s) => ({ pos: s.pos as LatLng, weight: popWeight(s.population ?? 0) })),
    [scenario],
  );
  return <HeatLayer points={points} theme="light" variant="population" />;
}

// ── Timeline scrubber ────────────────────────────────────────────────────────────────────────────

/** Replays when incidents appeared. Stops are D+0 … D+(n-1) and "Now" (the right end, always the live
 * state). Only incident/impact markers follow it — base layers never change. */
export function MapTimeline({ tick, index, onIndex, playing, onPlaying }: {
  tick: number; index: number | null; onIndex: (i: number | null) => void; playing: boolean; onPlaying: (p: boolean) => void;
}) {
  const nowDay = Math.max(0, Math.floor(tick / TICKS_PER_DAY));
  const stops = nowDay + 1; // D+0 … D+(nowDay-1), then Now
  const value = index === null ? nowDay : Math.min(index, nowDay);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const next = (index ?? -1) + 1;
      if (next >= nowDay) { onIndex(null); onPlaying(false); } else onIndex(next);
    }, 1000); // one day per second
    return () => clearInterval(id);
  }, [playing, index, nowDay, onIndex, onPlaying]);

  const label = (i: number) => (i >= nowDay ? 'Now' : `D+${i}`);
  return (
    <div className="mscrub-bar" role="group" aria-label="Incident timeline">
      <button type="button" className="mscrub-play" aria-label={playing ? 'Pause timeline' : 'Play timeline'}
        onClick={() => { if (playing) onPlaying(false); else { onIndex(0); onPlaying(true); } }} disabled={nowDay === 0}>
        {playing ? <Pause size={13} /> : <Play size={13} />}
      </button>
      <div className="mscrub-track">
        <input type="range" min={0} max={nowDay} step={1} value={value} disabled={nowDay === 0}
          aria-label="Timeline position" onChange={(e) => { onPlaying(false); const v = Number(e.target.value); onIndex(v >= nowDay ? null : v); }} />
        <div className="mscrub-ticks">
          {Array.from({ length: stops }, (_, i) => <span key={i} className={i === value ? 'on' : ''}>{label(i)}</span>)}
        </div>
      </div>
    </div>
  );
}

// ── Place names ──────────────────────────────────────────────────────────────────────────────────

const labelIcons = new Map<string, L.DivIcon>();
function placeIcon(name: string, cls: 'district' | 'town' | 'village'): L.DivIcon {
  const key = `${cls}:${name}`;
  let icon = labelIcons.get(key);
  if (!icon) {
    icon = L.divIcon({ className: 'place-icon', html: `<div class="place-label place-${cls}">${name.replace(/[<>&]/g, '')}</div>`, iconSize: [0, 0], iconAnchor: [0, 0] });
    labelIcons.set(key, icon);
  }
  return icon;
}

/** Bold, high-contrast names for districts, towns and (once zoomed in) villages — drawn from the
 * scenario's own data, with a halo so they read on satellite, terrain and street maps alike. */
export function PlaceLabels({ scenario }: { scenario: ScenarioData }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const towns = scenario.settlements.filter((s) => s.kind === 'town');
  const villages = scenario.settlements.filter((s) => s.kind === 'village');
  return (
    <>
      {zoom < 12 && (scenario.districts ?? []).map((d) => (
        <Marker key={`pl-d-${d.name}`} position={d.center as any} icon={placeIcon(d.name, 'district')} interactive={false} keyboard={false} zIndexOffset={-200} />
      ))}
      {towns.map((t) => (
        <Marker key={`pl-t-${t.id}`} position={t.pos as any} icon={placeIcon(t.name, 'town')} interactive={false} keyboard={false} zIndexOffset={-100} />
      ))}
      {zoom >= 11 && villages.map((v) => (
        <Marker key={`pl-v-${v.id}`} position={v.pos as any} icon={placeIcon(v.name, 'village')} interactive={false} keyboard={false} zIndexOffset={-100} />
      ))}
    </>
  );
}
