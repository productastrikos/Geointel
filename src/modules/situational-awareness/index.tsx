import { useEffect, useRef, useState, useMemo } from 'react';
import { Polyline, Polygon, Circle, CircleMarker, Marker, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import { ChevronDown, ChevronRight, PhoneCall, Lightbulb, Bell, Calendar } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { CoreTileRow } from '../../components/kpi/CoreTileRow';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { AlertsSummaryCard } from '../../components/alerts/AlertsSummaryCard';
import { MapPanel, LegendRow, LayerToggle, QuickZoomBar, type MapBasemap } from '../../components/map/MapPanel';
import { MoversLayer, AssetLayerPanel } from '../../components/map/MoversLayer';
import { SelectedAssetCard } from '../../components/map/SelectedAssetCard';
import { CctvFeedPanel } from '../../components/map/CctvFeedPanel';
import { EventFocusCard } from '../../components/map/EventFocusCard';
import { ResponseCycleBar, type ResponseCycleStage } from '../../components/map/ResponseCycleBar';
import {
  useScenario, useAdvisories, useHazardTiles, useCoreTiles, useResponseCycleCounts,
  type ReplayEvent,
} from '../../api/queries';
import { isUrgentUnacknowledged } from '../../lib/alerts';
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
// Per-hazard config — ALL hazard differences are here, not in branches.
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
const OUTLOOK_TEXT: Record<HazardMode, { headline: string; action: string }> = {
  flood: {
    headline: 'Rainfall expected to peak in 8–12 h; river levels will follow with ~3 h lag. Pre-position boats in low-lying wards.',
    action: 'Open overflow shelters at Roing and Ziro. Issue T+12h evacuation advisory for the Boleng riverbank.',
  },
  cyclone: {
    headline: 'Cyclone track unchanged — landfall expected near Dwarka in 18–24 h. Surge of 2–3 m along the 20 km coastal belt.',
    action: 'Complete coastal belt evacuation and secure port assets before 18 h. Shelter livestock at designated holding grounds.',
  },
  landslide: {
    headline: 'Rainfall total likely to cross the 150 mm/24 h slope-failure threshold by 16:00 today on NH-13 and NH-515.',
    action: 'Close NH-13 and NH-515 to civilian traffic now. Move households in trigger-zone villages to safe areas.',
  },
  seismic: {
    headline: 'Omori-law decay predicts ~4 aftershocks ≥M4 in the next 24 h. Largest likely aftershock: M5.1 (estimate).',
    action: 'Hold search teams outside red-tagged structures until an aftershock-free window of ≥4 h is confirmed.',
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
// CollapsibleSection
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
// HazardStrip — compact 1-line gauge (replaces the full trend chart).
// Fields come from deriveHazardHeaderTile which runs per-hazard.
// ---------------------------------------------------------------------------
function HazardStrip({ hazard }: { hazard: HazardMode }) {
  const { data } = useHazardTiles(hazard);
  if (!data?.header) return null;
  const { header } = data;
  const dot = header.status === 'red' ? 'danger' : header.status === 'amber' ? 'warning' : 'success';
  return (
    <div className="hazard-strip">
      <span className={`hazard-strip-dot dot-${dot}`} />
      <span className="hazard-strip-label">{header.label}</span>
      {header.fields.slice(0, 4).map((f) => (
        <span key={f.label} className="hazard-strip-field">
          <span className="hazard-strip-field-label">{f.label}</span>
          <span className="hazard-strip-field-value">{f.value}</span>
        </span>
      ))}
      {header.reason && (
        <span className="hazard-strip-reason">{header.reason}</span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// HeaderCountButton — compact button with a badge, opens an inline panel
// ---------------------------------------------------------------------------
function HeaderCountButton({
  icon, label, count, tone, children,
}: {
  icon: React.ReactNode; label: string; count: number; tone: 'danger' | 'warning' | 'info' | 'neutral'; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="hdr-btn-wrap">
      <button type="button" className={`hdr-count-btn hdr-count-${tone}`} onClick={() => setOpen((v) => !v)}>
        {icon}
        <span>{label}</span>
        <span className={`hdr-count-badge hdr-badge-${tone}`}>{count}</span>
      </button>
      {open && (
        <div className="hdr-popover">
          <button type="button" className="hdr-popover-close" onClick={() => setOpen(false)} aria-label="Close">×</button>
          {children}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// OutlookCard
// ---------------------------------------------------------------------------
function OutlookCard({ hazard }: { hazard: HazardMode }) {
  const cfg = OUTLOOK_TEXT[hazard];
  return (
    <div className="outlook-card">
      <div className="outlook-head">
        <span className="outlook-label">Outlook: next 24–48 h</span>
        <span className="outlook-confidence">Estimate</span>
      </div>
      <p className="outlook-body">{cfg.headline}</p>
      <p className="outlook-body" style={{ marginTop: 6, fontWeight: 600 }}>Recommended action: {cfg.action}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AdvisoriesAccordion — collapsed by default, max 4 cards
// ---------------------------------------------------------------------------
function AdvisoriesAccordion({ hazard }: { hazard: HazardMode }) {
  const { data } = useAdvisories(hazard);
  const count = data?.topGaps.length ?? 0;
  const [open, setOpen] = useState(false);

  return (
    <div className="collapsible-section">
      <button type="button" className="collapsible-section-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="collapsible-section-title">Where problems keep coming back — Advisories</span>
        <span className="collapsible-section-count">{count}</span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {open && (
        <div className="collapsible-section-body">
          {!data || count === 0 ? (
            <p className="kpi-note" style={{ padding: '10px 14px' }}>No active advisories.</p>
          ) : (
            <ul className="collapsible-adv-list">
              {data.topGaps.slice(0, 4).map((g) => (
                <li key={g.id} className="collapsible-adv-item">
                  <span className={`status-chip status-chip-${g.severity === 'critical' ? 'danger' : g.severity === 'high' ? 'warning' : 'info'}`}>{g.severity}</span>
                  <div style={{ flex: 1 }}>
                    <div className="collapsible-adv-title">{g.title}</div>
                    <div className="collapsible-adv-loc">{g.location}</div>
                  </div>
                </li>
              ))}
              {count > 4 && <li className="kpi-note" style={{ padding: '6px 14px' }}>+{count - 4} more in After-Action › Report</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// CctvTilesRow — up to 3 video tiles per hazard from public/cctv/<hazard>/
// ---------------------------------------------------------------------------
const CCTV_CAMS = [
  { slot: 1, file: 'cam1.mp4' },
  { slot: 2, file: 'cam2.mp4' },
  { slot: 3, file: 'cam3.mp4' },
];

function CctvTilesRow({ hazard, highlightId }: { hazard: HazardMode; highlightId: string | null }) {
  const scenario = useScenario();
  const liveAt = useSimAt(hazard);
  const cameras = scenario.sensors.filter((s) => s.kind === 'cctv').slice(0, 3);
  const tileRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!highlightId) return;
    const el = tileRefs.current.get(highlightId);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }, [highlightId]);

  return (
    <div className="cctv-tiles-row">
      {CCTV_CAMS.map(({ slot, file }) => {
        const cam = cameras[slot - 1];
        const src = `/cctv/${hazard}/${file}`;
        const isHighlit = cam && highlightId === cam.id;
        const camId = cam?.name ?? `CAM-${hazard.slice(0, 3).toUpperCase()}-0${slot}`;
        const camLoc = cam?.name?.split('·')[1]?.trim() ?? hazardLabels[hazard];
        return (
          <div
            key={slot}
            className={`cctv-tile${isHighlit ? ' cctv-tile-active' : ''}`}
            ref={(el) => { if (el && cam) tileRefs.current.set(cam.id, el); }}
          >
            {cam ? (
              <video
                src={src}
                autoPlay muted loop playsInline
                className="cctv-tile-video"
                onError={(e) => { (e.target as HTMLVideoElement).style.display = 'none'; }}
              />
            ) : (
              <div className="cctv-tile-no-feed">No video feed available</div>
            )}
            <div className="cctv-tile-overlay">
              <div className="cctv-tile-top">
                <span className="cctv-tile-id">{camId}</span>
                <span className="cctv-rec-dot">● REC</span>
              </div>
              <div className="cctv-tile-bottom">
                <span className="cctv-tile-loc">{camLoc}</span>
                <span className="cctv-tile-time">{fmtSimTime(liveAt)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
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
  const coreTiles = useCoreTiles(hazardMode);
  const liveAlerts = useSimAlerts(hazardMode);
  const { data: advisories } = useAdvisories(hazardMode);

  // Bell count rule: same filter as Header bell (critical/high, status=new)
  const openAlertCount = useMemo(
    () => liveAlerts.filter(isUrgentUnacknowledged).length,
    [liveAlerts],
  );
  const advisoryCount = advisories?.topGaps.length ?? 0;

  const DEFAULT_LAYERS = {
    footprint: true, incidents: true, villages: true,
    sensors: false, shelters: true, roads: true, infra: false, cctv: false, demographics: false,
    emergencyCalls: false, ndrf: false,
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

  const infraTile = hazardTiles?.data?.tiles.find((t) => ['infrastructure_lifelines', 'medical_capacity'].includes(t.id));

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

  return (
    <div className="page">
      {/* ── Header: title + 4 count buttons ── */}
      <div className="sa-header-row">
        <div>
          <div className="astk-eyebrow">{hazardLabels[hazardMode]} · {scenario.region}</div>
          <h1 className="page-title">Situational Awareness</h1>
        </div>
        <div className="sa-header-badges">
          {/* Emergency calls badge */}
          <HeaderCountButton icon={<PhoneCall size={13} />} label="Emergency calls" count={emergencyCalls.length} tone="warning">
            <div style={{ padding: '10px 14px' }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Emergency calls ({emergencyCalls.length})</div>
              <table className="app-table compact" style={{ width: '100%' }}>
                <thead><tr><th>Time</th><th>Area</th><th>Type</th><th>Status</th></tr></thead>
                <tbody>
                  {[...emergencyCalls].sort((a, b) => b.receivedAtTick - a.receivedAtTick).slice(0, 5).map((c) => (
                    <tr key={c.id}>
                      <td>{fmtSimTimeFromTick(c.receivedAtTick)}</td>
                      <td>{c.area}</td>
                      <td style={{ textTransform: 'capitalize' }}>{c.type.replace('_', ' ')}</td>
                      <td>{c.answered ? 'Answered' : 'Waiting'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </HeaderCountButton>

          {/* Advisories badge */}
          <HeaderCountButton icon={<Lightbulb size={13} />} label="Advisories" count={advisoryCount} tone="info">
            <div style={{ padding: '10px 14px' }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Advisories ({advisoryCount})</div>
              <ul className="collapsible-adv-list" style={{ margin: 0 }}>
                {(advisories?.topGaps ?? []).slice(0, 4).map((g) => (
                  <li key={g.id} className="collapsible-adv-item">
                    <span className={`status-chip status-chip-${g.severity === 'critical' ? 'danger' : g.severity === 'high' ? 'warning' : 'info'}`}>{g.severity}</span>
                    <span className="collapsible-adv-title">{g.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          </HeaderCountButton>

          {/* Alerts badge */}
          <HeaderCountButton icon={<Bell size={13} />} label="Alerts" count={openAlertCount} tone={openAlertCount > 0 ? 'danger' : 'neutral'}>
            <div style={{ padding: '10px 14px', minWidth: 320 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Active alerts ({openAlertCount})</div>
              <AlertsSummaryCard />
              <button type="button" className="app-control-btn btn-sm" style={{ marginTop: 8 }} onClick={openAlertsOverview}>
                View all {openAlertCount} alerts
              </button>
            </div>
          </HeaderCountButton>

          {/* What's coming badge — fixed 4 predictive outlook items */}
          <HeaderCountButton icon={<Calendar size={13} />} label="What's coming" count={advisoryCount > 0 ? Math.min(advisoryCount, 4) : 4} tone="info">
            <div style={{ padding: '10px 14px', minWidth: 280 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Next 24–48 h</div>
              <p className="outlook-body" style={{ margin: 0 }}>{OUTLOOK_TEXT[hazardMode].headline}</p>
              <p style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: 'var(--app-warning)' }}>
                Action: {OUTLOOK_TEXT[hazardMode].action}
              </p>
            </div>
          </HeaderCountButton>

        </div>
      </div>

      {/* ── 1. Attention Required (carousel, max 5) ── */}
      <AttentionBanner />

      {/* ── 2. Hazard gauge strip ── */}
      <HazardStrip hazard={hazardMode} />

      {/* ── 3. The unified map ── */}
      <div className="astk-panel is-flush">
        <div className="panel-head" style={{ flexWrap: 'wrap', gap: 6 }}>
          <div>
            <div className="astk-eyebrow">Situational map</div>
            <h3 className="panel-title" style={{ marginBottom: 0 }}>Live situation · {hazardLabels[hazardMode]}</h3>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <LayerToggle checked={layers.footprint} onChange={(v) => setLayers((l) => ({ ...l, footprint: v }))} label={FOOTPRINT_LABEL[hazardMode]} sourceNames={FOOTPRINT_SOURCES[hazardMode]} />
            <LayerToggle checked={layers.incidents} onChange={(v) => setLayers((l) => ({ ...l, incidents: v }))} label="Incidents & requests" sourceNames={['NDRF', 'DDMA']} />
            <LayerToggle checked={layers.ndrf} onChange={(v) => setLayers((l) => ({ ...l, ndrf: v }))} label={`NDRF / SDRF teams (${scenario.ndrfTeams.length})`} sourceNames={['NDRF']} />
            <LayerToggle checked={layers.villages} onChange={(v) => setLayers((l) => ({ ...l, villages: v }))} label={VILLAGES_LABEL[hazardMode]} sourceNames={['DDMA']} />
            <LayerToggle checked={layers.shelters} onChange={(v) => setLayers((l) => ({ ...l, shelters: v }))} label="Hospitals & shelters" sourceNames={['DDMA', 'Health Dept']} />
            <LayerToggle checked={layers.sensors} onChange={(v) => setLayers((l) => ({ ...l, sensors: v }))} label={SENSOR_LABEL[hazardMode]} sourceNames={SENSOR_SOURCES[hazardMode]} />
            <LayerToggle checked={layers.roads} onChange={(v) => setLayers((l) => ({ ...l, roads: v }))} label={ROADS_LABEL[hazardMode]} sourceNames={['PWD / BRO']} />
            <LayerToggle checked={layers.cctv} onChange={(v) => setLayers((l) => ({ ...l, cctv: v }))} label={`CCTV (${scenario.sensors.filter((s) => s.kind === 'cctv').length})`} sourceNames={['CCTV']} />
          </div>
        </div>
        <MapPanel
          center={mapTarget ? mapTarget.pos : scenario.center}
          zoom={mapTarget ? 13 : scenario.zoom}
          bounds={region.bounds}
          minZoom={region.minZoom}
          fitTargets={fitTargets}
          height={500}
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
          legend={(
            <>
              <LegendRow color={mt.danger} label="Blocked / critical" />
              <LegendRow color={mt.warning} label="Damaged / watch" />
              <LegendRow color={mt.success} label="Open / live" />
              <LegendRow color={mt.accent} label="Teams" shape="dot" />
            </>
          )}
        >
          <QuickZoomBar resetTo={{ center: scenario.center, zoom: scenario.zoom }} buttons={QUICK_ZOOM_BY_HAZARD[hazardMode]} />

          {/* Footprint layers */}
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

          {/* NDRF / SDRF teams layer */}
          {layers.ndrf && scenario.ndrfTeams.map((t) => (
            <CircleMarker key={t.id} center={t.pos as any} radius={8} pathOptions={{ color: mt.accent, fillColor: mt.accent, fillOpacity: 0.9, weight: 2 }}>
              <Tooltip><strong>{t.battalion}</strong><br />Status: {t.status} · {t.strength} personnel<br />Task: {t.task}</Tooltip>
            </CircleMarker>
          ))}

          {/* Sensors */}
          {layers.sensors && scenario.sensors.filter((s) => s.kind !== 'cctv').map((s) => {
            const c = s.status === 'live' ? mt.success : mt.faint;
            return (
              <CircleMarker key={s.id} center={s.pos as any} radius={5} pathOptions={{ color: c, fillColor: c, fillOpacity: 0.85, weight: 1 }}>
                <Tooltip>{s.name} — {s.status}{s.reading ? ` · ${s.reading}` : ''}</Tooltip>
              </CircleMarker>
            );
          })}

          {/* CCTV pins */}
          {layers.cctv && scenario.sensors.filter((s) => s.kind === 'cctv').map((s) => (
            <Marker key={s.id} position={s.pos as any} icon={cctvIcon(s.status === 'live')} eventHandlers={{ click: () => setSelectedCameraId(s.id) }}>
              <Tooltip>{s.name} — {s.status === 'live' ? 'Online' : 'Offline'} · click for feed</Tooltip>
            </Marker>
          ))}

          {/* Villages */}
          {layers.villages && scenario.settlements.filter((s) => s.kind === 'village' || s.kind === 'town').map((s) => (
            <CircleMarker key={s.id} center={s.pos as any} radius={s.kind === 'town' ? 7 : 4} pathOptions={{ color: mt.accent, fillColor: mt.accent, fillOpacity: 0.8, weight: 1 }} eventHandlers={{ click: () => openAreaBrief('village', s.id) }}>
              <Tooltip>{s.name}{s.population ? ` · pop. ${s.population.toLocaleString('en-IN')}` : ''}</Tooltip>
            </CircleMarker>
          ))}

          {/* Shelters / hospitals */}
          {layers.shelters && scenario.settlements.filter((s) => s.kind === 'hospital' || s.kind === 'shelter' || s.kind === 'school-shelter').map((s) => (
            <CircleMarker key={s.id} center={s.pos as any} radius={5} pathOptions={{ color: s.kind === 'hospital' ? mt.danger : mt.success, fillColor: s.kind === 'hospital' ? mt.danger : mt.success, fillOpacity: 0.85, weight: 1 }} eventHandlers={{ click: () => openAreaBrief(s.kind === 'hospital' ? 'hospital' : 'camp', s.id) }}>
              <Tooltip>{s.name}{s.occupancy !== undefined ? ` · ${s.occupancy}% occupied` : ''}</Tooltip>
            </CircleMarker>
          ))}

          {/* Roads */}
          {layers.roads && scenario.roads.map((r) => (
            <Polyline key={r.id} positions={r.path as any} pathOptions={{ color: statusColor(mt, r.status), weight: r.kind === 'bridge' ? 5 : 3, dashArray: r.status === 'blocked' ? '2 6' : undefined }} eventHandlers={{ click: () => openAreaBrief('road', r.id) }}>
              <Tooltip>{r.name} — {r.status}</Tooltip>
            </Polyline>
          ))}

          {/* Infra */}
          {layers.infra && scenario.infraPoints.map((p) => (
            <CircleMarker key={p.id} center={p.pos as any} radius={6} pathOptions={{ color: statusColor(mt, p.status), fillColor: statusColor(mt, p.status), fillOpacity: 0.9, weight: 2 }} eventHandlers={infraTile ? { click: () => openTile({ kind: infraTile.drillDownKind, label: infraTile.label }) } : undefined}>
              <Tooltip>{p.name} ({p.kind}) — {p.status}</Tooltip>
            </CircleMarker>
          ))}

          {/* Moving assets */}
          <MoversLayer movers={movers} colorFor={(m) => mt[MOVING_TONE[m.kind] ?? 'accent']} visibleKinds={visibleMoverKinds} selectedId={selectedAssetId} onOpen={setSelectedAssetId} />
          <AssetLayerPanel movers={movers} ndrfCount={scenario.ndrfTeams.length} visibleKinds={visibleMoverKinds} onToggleKind={toggleMoverKind} followed={followedAsset} onStopFollow={() => setFollowingId(null)} />

          {mapTarget && (
            <CircleMarker center={mapTarget.pos as any} radius={16} pathOptions={{ color: mt.accent, weight: 2, fillColor: mt.accent, fillOpacity: 0.12, className: 'map-event-pulse' }} />
          )}

          {/* Incidents */}
          {layers.incidents && liveIncidents.filter((inc) => !stageIncidentIds || stageIncidentIds.has(inc.id)).map((inc) => {
            const color = inc.severity === 'critical' ? mt.danger : inc.severity === 'high' ? mt.warning : mt.info;
            const activeRequests = liveAssistanceRequests.filter((r) => r.incidentId === inc.id && r.status !== 'rejected' && r.status !== 'unavailable');
            return (
              <CircleMarker key={inc.id} center={inc.location.pos as any} radius={9} pathOptions={{ color, fillColor: color, fillOpacity: 0.85, weight: 2 }} eventHandlers={{ click: () => openIncident(inc.id) }}>
                <Tooltip>
                  <strong>{inc.typeLabel}</strong>
                  {activeRequests.length > 0 ? ` · ${activeRequests.length} request${activeRequests.length > 1 ? 's' : ''} in progress` : ''}
                  <br /><span style={{ opacity: 0.65 }}>{inc.location.placeName} · click for details</span>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapPanel>
      </div>

      {/* ── CCTV tiles (highlighted when map pin clicked) ── */}
      <CctvTilesRow hazard={hazardMode} highlightId={selectedCameraId} />

      {/* ── 4. Pipeline strip ── */}
      <ResponseCycleBar counts={responseCycle} active={cycleStage} onSelect={setCycleStage} />

      {/* ── 5. 6 KPI tiles from coreTiles ── */}
      {coreTiles?.data && coreTiles.data.length > 0 && (
        <CoreTileRow tiles={coreTiles.data} />
      )}

      {/* ── 6. Outlook card ── */}
      <OutlookCard hazard={hazardMode} />

      {/* ── 7. Advisories accordion (closed by default) ── */}
      <AdvisoriesAccordion hazard={hazardMode} />
    </div>
  );
}
