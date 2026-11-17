import { useEffect, useRef, useState, useMemo } from 'react';
import { Polyline, Polygon, Circle, CircleMarker, Marker, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { CoreTileRow } from '../../components/kpi/CoreTileRow';
import { TrendChart } from '../../components/kpi/TrendChart';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { AlertsSummaryCard } from '../../components/alerts/AlertsSummaryCard';
import { MapPanel, LegendRow, LayerToggle, QuickZoomBar, type MapBasemap } from '../../components/map/MapPanel';
import { MoversLayer, AssetLayerPanel } from '../../components/map/MoversLayer';
import { SelectedAssetCard } from '../../components/map/SelectedAssetCard';
import { CctvFeedPanel } from '../../components/map/CctvFeedPanel';
import { EventFocusCard } from '../../components/map/EventFocusCard';
import { ResponseCycleBar, type ResponseCycleStage } from '../../components/map/ResponseCycleBar';
import {
  useScenario, useKpiInsight, useAdvisories, useHazardTiles, useResponseCycleCounts,
  type ReplayEvent,
} from '../../api/queries';
import { hazardLabels } from '../../lib/hazardLabels';
import { getMapRegion } from '../../lib/mapRegions';
import { locateEvent } from '../../lib/eventLocation';
import { useStore } from '../../store/uiStore';
import { useSimIncidents, useSimAssistanceRequests, useSimMovers, useSimAt, useSimTick, useSimAlerts } from '../../store/simulationStore';
import { useMapTokens, statusColor } from '../../components/map/useMapTokens';
import { fmtSimTime, fmtSimTimeFromTick } from '../../lib/format';
import { fetchDemographicShares, applyDemographicShares, shareForDistrict, type DemographicShare } from '../../lib/demographics';
import type { HazardMode, MovingAsset } from '@shared';

// ---------------------------------------------------------------------------
// Hazard-specific config objects — all hazard differences live here, not in
// conditional branches scattered through the component.
// ---------------------------------------------------------------------------

const FOOTPRINT_LABEL: Record<HazardMode, string> = {
  flood: 'Flood-affected area', cyclone: 'Cyclone-affected coastal area',
  landslide: 'Landslide zones', seismic: 'Earthquake epicentre & shake zones',
};
const SENSOR_LABEL: Record<HazardMode, string> = {
  flood: 'River & rain sensors', cyclone: 'Wind & tide sensors',
  landslide: 'Rainfall & slope sensors', seismic: 'Seismographs',
};
const VILLAGES_LABEL: Record<HazardMode, string> = {
  flood: 'Affected villages & towns', cyclone: 'Affected settlements & fishing communities',
  landslide: 'Affected villages & towns', seismic: 'Affected localities',
};
const ROADS_LABEL: Record<HazardMode, string> = {
  flood: 'Blocked roads & bridges', cyclone: 'Road accessibility & infrastructure damage',
  landslide: 'Blocked roads & bridges', seismic: 'Roads & bridges',
};
const FOOTPRINT_SOURCES: Record<HazardMode, string[]> = {
  flood: ['Central Water Commission (CWC)', 'NRSC / ISRO flood monitoring'],
  cyclone: ['India Meteorological Department (IMD)', 'NRSC / ISRO'],
  landslide: ['Arunachal Pradesh State Centre on Climate Change (APSAC) / SILAAS', 'Bhuvan Landslide Portal'],
  seismic: ['National Centre for Seismology (NCS)'],
};
const SENSOR_SOURCES: Record<HazardMode, string[]> = {
  flood: ['Central Water Commission (CWC)'],
  cyclone: ['India Meteorological Department (IMD)'],
  landslide: ['Arunachal Pradesh State Centre on Climate Change (APSAC) / SILAAS'],
  seismic: ['National Centre for Seismology (NCS)'],
};
const BASEMAP_BY_HAZARD: Record<HazardMode, MapBasemap> = {
  flood: 'terrain', cyclone: 'satellite', landslide: 'terrain', seismic: 'satellite',
};
const QUICK_ZOOM_BY_HAZARD: Record<HazardMode, { label: string; pos: [number, number]; zoom: number }[]> = {
  flood: [{ label: 'Pasighat', pos: [28.07, 95.33], zoom: 12 }],
  cyclone: [{ label: 'Dwarka', pos: [22.24, 68.97], zoom: 12 }, { label: 'Porbandar', pos: [21.64, 69.6], zoom: 12 }],
  landslide: [{ label: 'Tawang', pos: [27.59, 91.86], zoom: 12 }, { label: 'NH 13', pos: [27.5, 92.11], zoom: 12 }],
  seismic: [{ label: 'Itanagar–Naharlagun', pos: [27.1, 93.68], zoom: 12 }],
};

// Primary hazard indicator KPI per hazard (shown as a trend chart above the map).
const PRIMARY_KPI: Record<HazardMode, { key: string; caption: string; dangerLabel: string }> = {
  flood: {
    key: 'river_level_vs_danger_mark',
    caption: 'River level as a % of the danger mark. Above 100% means flooding is active.',
    dangerLabel: 'Danger mark',
  },
  cyclone: {
    key: 'evacuated_before_landfall',
    caption: '% of the at-risk coastal population evacuated before landfall. The target is 80%+ before the cyclone arrives.',
    dangerLabel: 'Min. safe threshold',
  },
  landslide: {
    key: 'vulnerable_people_at_risk',
    caption: 'People in active landslide or road-block risk zones. Falls as households are moved to safe areas.',
    dangerLabel: 'Unsafe above',
  },
  seismic: {
    key: 'aftershock_count',
    caption: 'Aftershocks since the main shock. High rates mean teams cannot safely enter red-tagged structures.',
    dangerLabel: 'Unsafe above',
  },
};

const MOVING_TONE: Record<string, keyof ReturnType<typeof useMapTokens>> = {
  team: 'accent', vehicle: 'warning', boat: 'info', helicopter: 'danger',
};

const cctvIconCache = new Map<string, L.DivIcon>();
function cctvIcon(online: boolean): L.DivIcon {
  const key = online ? 'on' : 'off';
  let icon = cctvIconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: 'map-cctv-marker-icon',
      html: `<div class="map-cctv-marker-glyph ${online ? 'is-online' : 'is-offline'}">📷</div>`,
      iconSize: [24, 24], iconAnchor: [12, 12],
    });
    cctvIconCache.set(key, icon);
  }
  return icon;
}

// ---------------------------------------------------------------------------
// CollapsibleSection — a closed-by-default panel with a count badge.
// ---------------------------------------------------------------------------
function CollapsibleSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="collapsible-section">
      <button type="button" className="collapsible-section-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="collapsible-section-title">{title}</span>
        <span className="collapsible-section-count">{count}</span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {open && <div className="collapsible-section-body">{children}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PrimaryIndicatorPanel — one trend line, danger-mark reference line, plain caption.
// ---------------------------------------------------------------------------
function PrimaryIndicatorPanel({ hazard }: { hazard: HazardMode }) {
  const cfg = PRIMARY_KPI[hazard];
  const { data } = useKpiInsight(hazard, cfg.key, '24H', undefined, false, false, true);
  if (!data || data.series.length === 0) return null;

  const fmt = (v: number) => data.unit === '%' ? `${Math.round(v)}%` : String(Math.round(v));
  const dangerMark = data.thresholdCritical ?? undefined;
  // Cap the Y axis so the chart doesn't balloon when outliers exist.
  // For % KPIs cap at 1.4× the danger mark (or 150% for flood). For count KPIs, 1.4× of max series value.
  const maxActual = Math.max(...data.series.map((p) => p.actual ?? 0).filter(Number.isFinite));
  const yMax = data.unit === '%'
    ? Math.max(dangerMark ?? 100, maxActual) * 1.4
    : dangerMark != null ? Math.max(dangerMark * 1.4, maxActual * 1.1) : undefined;

  return (
    <div className="primary-indicator-panel">
      <div className="primary-indicator-head">
        <span className="primary-indicator-label">{data.label}</span>
      </div>
      <TrendChart
        series={data.series}
        showForecast={false}
        showCompare={false}
        fmt={fmt}
        label={data.label}
        dangerMark={dangerMark}
        dangerMarkLabel={cfg.dangerLabel}
        height={160}
        yMax={yMax}
        polarity={data.polarity ?? undefined}
      />
      <p className="primary-indicator-caption">{cfg.caption}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// OutlookCard — placeholder (G4 will flesh this out per hazard)
// ---------------------------------------------------------------------------
function OutlookCard({ hazard }: { hazard: HazardMode }) {
  const OUTLOOK_TEXT: Record<HazardMode, string> = {
    flood: 'Rainfall forecast and expected river levels for the next 24–48 h. Pre-position boats and evacuation teams in low-lying areas.',
    cyclone: 'Cyclone track, expected landfall window and surge height for the next 24–48 h. Evacuate named talukas and secure port assets.',
    landslide: 'Expected rainfall vs landslide threshold for road segments at risk. Hold traffic and move vulnerable households.',
    seismic: 'Expected aftershock rate and largest likely aftershock based on Omori decay. Hold search teams out of red-tagged buildings.',
  };
  return (
    <div className="outlook-card">
      <div className="outlook-head">
        <span className="outlook-label">Outlook: next 24–48 h</span>
        <span className="outlook-confidence">Estimate</span>
      </div>
      <p className="outlook-body">{OUTLOOK_TEXT[hazard]}</p>
      <p className="outlook-method">Based on standard planning figures. Drop a dataset file into data/raw/{hazard}/ to enable data-driven outlook (see data/README.md).</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AdvisoriesSummary — 3-4 items for the collapsed advisories section
// ---------------------------------------------------------------------------
function AdvisoriesSummary({ hazard }: { hazard: HazardMode }) {
  const { data } = useAdvisories(hazard);
  if (!data) return <p className="kpi-note">Loading advisories…</p>;
  if (data.topGaps.length === 0) return <p className="kpi-note">No active advisories for this scenario.</p>;
  return (
    <ul className="collapsible-adv-list">
      {data.topGaps.slice(0, 4).map((g) => (
        <li key={g.id} className="collapsible-adv-item">
          <span className={`status-chip status-chip-${g.severity === 'critical' ? 'danger' : g.severity === 'high' ? 'warning' : 'info'}`}>{g.severity}</span>
          <span className="collapsible-adv-title">{g.title}</span>
          <span className="collapsible-adv-loc">{g.location}</span>
        </li>
      ))}
      {data.topGaps.length > 4 && (
        <li className="kpi-note" style={{ padding: '6px 0' }}>+{data.topGaps.length - 4} more — see After-Action &rsaquo; Report</li>
      )}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function SituationalAwareness() {
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const liveIncidents = useSimIncidents(hazardMode);
  const liveAssistanceRequests = useSimAssistanceRequests(hazardMode);
  const openIncident = useStore((s) => s.openIncident);
  const openAreaBrief = useStore((s) => s.openAreaBrief);
  const openTile = useStore((s) => s.openTile);
  const openAlertsOverview = useStore((s) => s.openAlertsOverview);
  const region = getMapRegion(hazardMode);
  const hazardTiles = useHazardTiles(hazardMode);
  const liveAlerts = useSimAlerts(hazardMode);
  const openAlertCount = useMemo(
    () => liveAlerts.filter((a) => a.status !== 'resolved').length,
    [liveAlerts],
  );

  const DEFAULT_LAYERS = {
    footprint: true, incidents: true, villages: true,
    sensors: false, shelters: true, roads: true, infra: false, cctv: false, demographics: false,
    emergencyCalls: false,
  };
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  const [demographicShares, setDemographicShares] = useState<Map<string, DemographicShare> | null>(null);
  useEffect(() => { fetchDemographicShares().then(setDemographicShares); }, []);
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  const [visibleMoverKinds, setVisibleMoverKinds] = useState<Set<MovingAsset['kind']>>(
    () => new Set<MovingAsset['kind']>(['helicopter', 'boat', 'vehicle', 'team']),
  );
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [followingId, setFollowingId] = useState<string | null>(null);
  const liveMovers = useSimMovers(hazardMode);
  const movers = liveMovers.length > 0 ? liveMovers : scenario.movingAssets;
  const selectedAsset = movers.find((m) => m.id === selectedAssetId) ?? null;
  const followedAsset = movers.find((m) => m.id === followingId);
  const selectedAssetRecord = selectedAsset ? scenario.assets.find((a) => a.moverId === selectedAsset.id) : undefined;
  const selectedAssetRequest = selectedAsset ? liveAssistanceRequests.find((r) => r.moverId === selectedAsset.id) : undefined;
  const liveAt = useSimAt(hazardMode);
  const tick = useSimTick(hazardMode);
  const prevTickRef = useRef(tick);
  useEffect(() => {
    if (tick < prevTickRef.current - 5) setLayers(DEFAULT_LAYERS);
    prevTickRef.current = tick;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  function toggleMoverKind(kind: MovingAsset['kind'], on: boolean) {
    setVisibleMoverKinds((prev) => {
      const next = new Set(prev);
      if (on) next.add(kind); else next.delete(kind);
      return next;
    });
  }

  const [focusedEvent, setFocusedEvent] = useState<ReplayEvent | null>(null);
  useEffect(() => { setFocusedEvent(null); setSelectedCameraId(null); }, [hazardMode]);
  const mapTarget = focusedEvent ? locateEvent(focusedEvent, scenario) : null;

  const allTiles = [...(hazardTiles?.data?.tiles ?? [])];
  const infraTile = allTiles.find((t) => ['infrastructure_lifelines', 'medical_capacity'].includes(t.id));
  const openMapTile = (tile?: { drillDownKind: string; label: string }) => {
    if (tile) openTile({ kind: tile.drillDownKind, label: tile.label });
  };

  const emergencyCalls = scenario.emergencyCalls ?? [];
  const { data: responseCycle } = useResponseCycleCounts(hazardMode);
  const [cycleStage, setCycleStage] = useState<ResponseCycleStage | null>(null);
  const stageIncidentIds = (() => {
    if (!cycleStage) return null;
    const byIncident = new Map<string, string>();
    for (const r of liveAssistanceRequests) if (!byIncident.has(r.incidentId)) byIncident.set(r.incidentId, r.status);
    if (cycleStage === 'survey' || cycleStage === 'locate') {
      return new Set(liveIncidents.filter((i) => i.status === 'open' && !byIncident.has(i.id)).map((i) => i.id));
    }
    const statusMatch: Record<string, (s: string) => boolean> = {
      decide: (s) => s === 'requested',
      dispatch: (s) => s === 'approved' || s === 'mobilising',
      shelter: (s) => s === 'deployed',
      sustain: (s) => s === 'deployed',
      review: (s) => s === 'completed',
    };
    const match = statusMatch[cycleStage];
    return new Set([...byIncident.entries()].filter(([, s]) => match(s)).map(([id]) => id));
  })();
  const fitTargets = [...liveIncidents.map((i) => i.location.pos), ...scenario.movingAssets.flatMap((m) => m.path)];

  // Advisory count for the collapsed section header
  const { data: advisories } = useAdvisories(hazardMode);
  const advisoryCount = advisories?.topGaps.length ?? 0;

  return (
    <div className="page">
      <PageHeader
        title="Situational Awareness"
        subtitle={<>{hazardLabels[hazardMode]} · {scenario.region}</>}
        actions={<SourcePopover sourceNames={['NDRF', 'District Disaster Management Authority (DDMA)', 'NDMA SACHET']} label="Situational Awareness" />}
      />

      {/* 1. Attention Required */}
      <AttentionBanner />

      {/* 2. Primary Indicator vs danger mark */}
      <PrimaryIndicatorPanel hazard={hazardMode} />

      {/* 3. The map */}
      <div className="astk-panel is-flush">
        <div className="panel-head" style={{ flexWrap: 'wrap', gap: 6 }}>
          <div>
            <div className="astk-eyebrow">Situational map</div>
            <h3 className="panel-title" style={{ marginBottom: 0 }}>Live situation · {hazardLabels[hazardMode]}</h3>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <LayerToggle checked={layers.footprint} onChange={(v) => setLayers((l) => ({ ...l, footprint: v }))} label={FOOTPRINT_LABEL[hazardMode]} sourceNames={FOOTPRINT_SOURCES[hazardMode]} />
            <LayerToggle checked={layers.incidents} onChange={(v) => setLayers((l) => ({ ...l, incidents: v }))} label="Incidents & requests" sourceNames={['NDRF', 'District Disaster Management Authority (DDMA)']} />
            <LayerToggle checked={layers.villages} onChange={(v) => setLayers((l) => ({ ...l, villages: v }))} label={VILLAGES_LABEL[hazardMode]} sourceNames={['District Disaster Management Authority (DDMA)']} />
            <LayerToggle checked={layers.shelters} onChange={(v) => setLayers((l) => ({ ...l, shelters: v }))} label="Hospitals & evacuation centres" sourceNames={['District Disaster Management Authority (DDMA)', 'State Health Department']} />
            <LayerToggle checked={layers.sensors} onChange={(v) => setLayers((l) => ({ ...l, sensors: v }))} label={SENSOR_LABEL[hazardMode]} sourceNames={SENSOR_SOURCES[hazardMode]} />
            <LayerToggle checked={layers.roads} onChange={(v) => setLayers((l) => ({ ...l, roads: v }))} label={ROADS_LABEL[hazardMode]} sourceNames={['PWD / Border Roads Organisation (BRO)']} />
            <LayerToggle checked={layers.cctv} onChange={(v) => setLayers((l) => ({ ...l, cctv: v }))} label={`CCTV cameras (${scenario.sensors.filter((s) => s.kind === 'cctv').length})`} sourceNames={['CCTV camera network']} />
            <LayerToggle checked={layers.emergencyCalls} onChange={(v) => setLayers((l) => ({ ...l, emergencyCalls: v }))} label={`Emergency calls (${emergencyCalls.length})`} sourceNames={['NDMA SACHET']} />
          </div>
        </div>
        <MapPanel
          center={mapTarget ? mapTarget.pos : scenario.center}
          zoom={mapTarget ? 13 : scenario.zoom}
          bounds={region.bounds}
          minZoom={region.minZoom}
          fitTargets={fitTargets}
          height={520}
          titleText={scenario.region}
          defaultBasemap={BASEMAP_BY_HAZARD[hazardMode]}
          overlay={(
            <>
              {selectedAsset && (
                <SelectedAssetCard
                  asset={selectedAsset}
                  assetRecord={selectedAssetRecord}
                  linkedRequest={selectedAssetRequest}
                  lastUpdateAt={fmtSimTime(liveAt)}
                  following={followingId === selectedAsset.id}
                  onToggleFollow={() => setFollowingId((f) => (f === selectedAsset.id ? null : selectedAsset.id))}
                  onClose={() => { setSelectedAssetId(null); setFollowingId(null); }}
                  scenario={scenario}
                />
              )}
              {selectedCameraId && (() => {
                const camera = scenario.sensors.find((s) => s.id === selectedCameraId);
                return camera ? (
                  <CctvFeedPanel hazard={hazardMode} camera={camera} lastFrameAt={fmtSimTime(liveAt)} onClose={() => setSelectedCameraId(null)} />
                ) : null;
              })()}
              {mapTarget && <EventFocusCard target={mapTarget} onReturnToLive={() => setFocusedEvent(null)} />}
            </>
          )}
          legend={
            <>
              <LegendRow color={mt.danger} label="Blocked / critical" />
              <LegendRow color={mt.warning} label="Damaged / watch" />
              <LegendRow color={mt.success} label="Open / live" />
              <LegendRow color={mt.faint} label="Offline" />
              <LegendRow color={mt.success} label="Route open" shape="line" />
              <LegendRow color={mt.danger} label="Route blocked" shape="dashed" />
              <LegendRow color={mt.accent} label="Mover trail" shape="dashed" />
              <LegendRow color={mt.accent} label="Teams / vehicles" shape="dot" />
            </>
          }
        >
          <QuickZoomBar resetTo={{ center: scenario.center, zoom: scenario.zoom }} buttons={QUICK_ZOOM_BY_HAZARD[hazardMode]} />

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

          {layers.sensors && scenario.sensors.filter((s) => s.kind !== 'cctv').map((s) => {
            const c = s.status === 'live' ? mt.success : mt.faint;
            return (
              <CircleMarker key={s.id} center={s.pos as any} radius={5} pathOptions={{ color: c, fillColor: c, fillOpacity: 0.85, weight: 1 }}>
                <Tooltip>{s.name} — {s.status}{s.reading ? ` · ${s.reading}` : ''}</Tooltip>
              </CircleMarker>
            );
          })}

          {layers.cctv && scenario.sensors.filter((s) => s.kind === 'cctv').map((s) => (
            <Marker key={s.id} position={s.pos as any} icon={cctvIcon(s.status === 'live')} eventHandlers={{ click: () => setSelectedCameraId(s.id) }}>
              <Tooltip>{s.name} — {s.status === 'live' ? 'Online' : 'Offline'} · click for feed</Tooltip>
            </Marker>
          ))}

          {scenario.settlements.filter((s) => s.kind === 'village' || s.kind === 'town').map((s) => (
            layers.villages && (
              <CircleMarker key={s.id} center={s.pos as any} radius={s.kind === 'town' ? 7 : 4} pathOptions={{ color: mt.accent, fillColor: mt.accent, fillOpacity: 0.8, weight: 1 }} eventHandlers={{ click: () => openAreaBrief('village', s.id) }}>
                <Tooltip>{s.name} {s.population ? `· pop. ${s.population.toLocaleString('en-IN')}` : ''} · click for brief</Tooltip>
              </CircleMarker>
            )
          ))}

          {scenario.settlements.filter((s) => s.kind === 'hospital' || s.kind === 'shelter' || s.kind === 'school-shelter').map((s) => (
            layers.shelters && (
              <CircleMarker key={s.id} center={s.pos as any} radius={5} pathOptions={{ color: s.kind === 'hospital' ? mt.danger : mt.success, fillColor: s.kind === 'hospital' ? mt.danger : mt.success, fillOpacity: 0.85, weight: 1 }} eventHandlers={{ click: () => openAreaBrief(s.kind === 'hospital' ? 'hospital' : 'camp', s.id) }}>
                <Tooltip>{s.name} {s.occupancy !== undefined ? `· ${s.occupancy}% occupied` : ''} · click for brief</Tooltip>
              </CircleMarker>
            )
          ))}

          {layers.roads && scenario.roads.map((r) => (
            <Polyline key={r.id} positions={r.path as any} pathOptions={{ color: statusColor(mt, r.status), weight: r.kind === 'bridge' ? 5 : 3, dashArray: r.status === 'blocked' ? '2 6' : undefined }} eventHandlers={{ click: () => openAreaBrief('road', r.id) }}>
              <Tooltip>{r.name} — {r.status} · click for brief</Tooltip>
            </Polyline>
          ))}

          {layers.infra && scenario.infraPoints.map((p) => (
            <CircleMarker key={p.id} center={p.pos as any} radius={6} pathOptions={{ color: statusColor(mt, p.status), fillColor: statusColor(mt, p.status), fillOpacity: 0.9, weight: 2 }} eventHandlers={infraTile ? { click: () => openMapTile(infraTile) } : undefined}>
              <Tooltip>{p.name} ({p.kind}) — {p.status}{infraTile ? ' · click for details' : ''}</Tooltip>
            </CircleMarker>
          ))}

          {layers.demographics && scenario.districts.map((d) => {
            const share = shareForDistrict(demographicShares, d.name);
            const b = applyDemographicShares(d.populationAffected, share);
            return (
              <CircleMarker key={`demo-${d.name}`} center={d.center as any} radius={8} pathOptions={{ color: mt.accent, fillColor: mt.accent, fillOpacity: 0.25, weight: 1, dashArray: demographicShares ? undefined : '2 4' }}>
                <Tooltip>
                  {demographicShares ? (
                    <>{d.name}: women {b.women.toLocaleString('en-IN')} · children {b.children0to4.toLocaleString('en-IN')} · elderly {b.elderly60Plus.toLocaleString('en-IN')}</>
                  ) : (
                    <>Demographics not available for {d.name} — add data to data/raw/demographics/</>
                  )}
                </Tooltip>
              </CircleMarker>
            );
          })}

          {layers.emergencyCalls && (() => {
            const byArea = new Map<string, typeof emergencyCalls>();
            for (const c of emergencyCalls) byArea.set(c.area, [...(byArea.get(c.area) ?? []), c]);
            return [...byArea.entries()].map(([area, calls]) => {
              const unanswered = calls.filter((c) => !c.answered);
              const oldestMin = unanswered.length > 0 ? Math.round(Math.max(...unanswered.map((c) => (tick - c.receivedAtTick) / 60))) : 0;
              return (
                <CircleMarker key={`calls-${area}`} center={calls[0].pos as any} radius={Math.min(18, 5 + calls.length * 1.5)} pathOptions={{ color: mt.warning, fillColor: mt.warning, fillOpacity: unanswered.length > 0 ? 0.45 : 0.2, weight: 1 }}>
                  <Tooltip>{area}: {calls.length} call{calls.length === 1 ? '' : 's'} · {unanswered.length} unanswered{unanswered.length > 0 ? ` · oldest ${Math.round(oldestMin)} min` : ''}</Tooltip>
                </CircleMarker>
              );
            });
          })()}

          <MoversLayer movers={movers} colorFor={(m) => mt[MOVING_TONE[m.kind] ?? 'accent']} visibleKinds={visibleMoverKinds} selectedId={selectedAssetId} onOpen={setSelectedAssetId} />
          <AssetLayerPanel movers={movers} ndrfCount={scenario.ndrfTeams.length} visibleKinds={visibleMoverKinds} onToggleKind={toggleMoverKind} followed={followedAsset} onStopFollow={() => setFollowingId(null)} />

          {mapTarget && (
            <CircleMarker center={mapTarget.pos as any} radius={16} pathOptions={{ color: mt.accent, weight: 2, fillColor: mt.accent, fillOpacity: 0.12, className: 'map-event-pulse' }} />
          )}

          {layers.incidents && liveIncidents.filter((inc) => !stageIncidentIds || stageIncidentIds.has(inc.id)).map((inc) => {
            const color = inc.status === 'closed' ? mt.faint : inc.severity === 'critical' ? mt.danger : inc.severity === 'high' ? mt.warning : mt.info;
            const activeRequests = liveAssistanceRequests.filter((r) => r.incidentId === inc.id && r.status !== 'rejected' && r.status !== 'unavailable');
            return (
              <CircleMarker key={inc.id} center={inc.location.pos as any} radius={inc.status === 'closed' ? 6 : 9} pathOptions={{ color, fillColor: color, fillOpacity: inc.status === 'closed' ? 0.4 : 0.85, weight: 2 }} eventHandlers={{ click: () => openIncident(inc.id) }}>
                <Tooltip>
                  <strong>{inc.typeLabel}</strong> — {inc.status === 'closed' ? 'Resolved' : 'Active'}{activeRequests.length > 0 ? ` · ${activeRequests.length} request${activeRequests.length > 1 ? 's' : ''} in progress` : ''}
                  <br /><span style={{ opacity: 0.65 }}>{inc.location.placeName} · click for details</span>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapPanel>
      </div>

      {/* 4. Response Cycle Bar */}
      <ResponseCycleBar counts={responseCycle} active={cycleStage} onSelect={setCycleStage} />

      {/* 5. KPI Tiles — hazard-specific only, up to 6 */}
      {hazardTiles?.data?.tiles && hazardTiles.data.tiles.length > 0 && (
        <CoreTileRow tiles={hazardTiles.data.tiles.slice(0, 6)} />
      )}

      {/* 6. Outlook */}
      <OutlookCard hazard={hazardMode} />

      {/* 7a. Emergency calls (collapsed, closed by default) */}
      <CollapsibleSection title="Emergency calls" count={emergencyCalls.length}>
        {emergencyCalls.length === 0 ? (
          <p className="kpi-note" style={{ padding: '10px 14px' }}>No calls logged for this scenario.</p>
        ) : (
          <>
            <table className="app-table compact" style={{ width: '100%' }}>
              <thead><tr><th>Time</th><th>Area</th><th>Type</th><th>Status</th></tr></thead>
              <tbody>
                {[...emergencyCalls].sort((a, b) => b.receivedAtTick - a.receivedAtTick).slice(0, 5).map((c) => (
                  <tr key={c.id}>
                    <td>{fmtSimTimeFromTick(c.receivedAtTick)}</td>
                    <td>{c.area}</td>
                    <td style={{ textTransform: 'capitalize' }}>{c.type.replace('_', ' ')}</td>
                    <td>{c.answered ? 'Answered' : 'Unanswered'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {emergencyCalls.length > 5 && (
              <p className="kpi-note" style={{ padding: '6px 14px' }}>Showing 5 of {emergencyCalls.length} calls.</p>
            )}
          </>
        )}
      </CollapsibleSection>

      {/* 7b. Advisories (collapsed, closed by default) */}
      <CollapsibleSection title="Advisories" count={advisoryCount}>
        <AdvisoriesSummary hazard={hazardMode} />
      </CollapsibleSection>

      {/* 7c. Alerts (collapsed, closed by default) */}
      <CollapsibleSection title="Alerts" count={openAlertCount}>
        <AlertsSummaryCard />
        {openAlertCount > 0 && (
          <div style={{ padding: '0 14px 10px' }}>
            <button type="button" className="app-control-btn btn-sm" onClick={openAlertsOverview}>
              View all {openAlertCount} alerts
            </button>
          </div>
        )}
      </CollapsibleSection>
    </div>
  );
}
