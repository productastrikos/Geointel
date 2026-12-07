import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Polyline, Polygon, Circle, CircleMarker, Marker, Tooltip, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import { ChevronDown, ChevronRight, PhoneCall, Lightbulb, Bell, Calendar, Info, Users, Droplets, Wind, Mountain, Activity, Sparkles } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { CoreTileRow } from '../../components/kpi/CoreTileRow';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { ResponsePlanCard } from '../../components/response-plan/ResponsePlanCard';
import { usePlanStore } from '../../store/planStore';
import { useAuthStore } from '../../auth/authStore';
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
import { WhatIsHappeningPanel } from '../../components/map/WhatIsHappeningPanel';
import { locateEvent } from '../../lib/eventLocation';
import { useStore } from '../../store/uiStore';
import { MapLiveHud, MapLiveEffects, MapRainFx } from '../../components/map/MapLiveLayers';
import { EvacuationRoutes, NdrfMovementLines, PopulationHeat, PlaceLabels, MapTimeline, TICKS_PER_DAY } from '../../components/map/MapExtras';
import { mapIcon } from '../../components/map/mapIcons';
import { useSimKpis, useSimIncidents, useSimAssistanceRequests, useSimMovers, useSimAt, useSimTick, useSimAlerts } from '../../store/simulationStore';
import { useMapTokens, statusColor } from '../../components/map/useMapTokens';
import { fmtSimTime, fmtSimTimeFromTick } from '../../lib/format';
import { fetchDemographicShares, type DemographicShare } from '../../lib/demographics';
import type { HazardMode, MovingAsset } from '@shared';
import { stageReachedIds } from '@simulation';

// ---------------------------------------------------------------------------
// Per-hazard config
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
const BASEMAP_BY_HAZARD: Record<HazardMode, MapBasemap> = {
  // Satellite opens by default for every hazard (darkened a touch so markers stay readable); Terrain / Streets stay one click away.
  flood: 'satellite', cyclone: 'satellite', landslide: 'satellite', seismic: 'satellite',
};
const QUICK_ZOOM_BY_HAZARD: Record<HazardMode, { label: string; pos: [number, number]; zoom: number }[]> = {
  flood: [{ label: 'Pasighat', pos: [28.07, 95.33], zoom: 12 }],
  cyclone: [{ label: 'Dwarka', pos: [22.24, 68.97], zoom: 12 }, { label: 'Porbandar', pos: [21.64, 69.6], zoom: 12 }],
  landslide: [{ label: 'Tawang', pos: [27.59, 91.86], zoom: 12 }, { label: 'NH 13', pos: [27.5, 92.11], zoom: 12 }],
  seismic: [{ label: 'Itanagar–Naharlagun', pos: [27.1, 93.68], zoom: 12 }],
};
const OUTLOOK_TEXT: Record<HazardMode, { headline: string; action: string; items: string[] }> = {
  flood: {
    headline: 'Rainfall expected to peak in 8–12 h; river levels will follow with ~3 h lag. Jun–Sep 2025 estimate: 143% of IMD normal for East Siang.',
    action: 'Open overflow shelters at Roing and Ziro. Issue T+12h evacuation advisory for the Boleng riverbank.',
    items: [
      'River peak expected in 8–12 h at Pasighat gauge',
      'Est. Jun–Sep 2025 rainfall: 143% of normal (IMD: 3,008 mm)',
      'Overflow shelters needed at Roing and Ziro',
      'Pre-position rescue boats in low-lying wards before peak',
    ],
  },
  cyclone: {
    headline: 'Cyclone track unchanged — landfall expected near Dwarka in 18–24 h. Surge of 2–3 m along the 20 km coastal belt.',
    action: 'Complete coastal belt evacuation and secure port assets before 18 h.',
    items: [
      'Landfall near Dwarka within 18–24 h (IMD)',
      'Storm surge 2–3 m expected along 20 km coastal belt',
      'Coastal belt evacuation must complete before 18 h',
      'Secure port assets and livestock at designated grounds',
    ],
  },
  landslide: {
    headline: 'Rainfall total likely to cross the 150 mm/24 h slope-failure threshold by 16:00 today on NH-13 and NH-515.',
    action: 'Close NH-13 and NH-515 to civilian traffic now. Move households in trigger-zone villages to safe areas.',
    items: [
      'NH-13 rainfall likely to hit threshold by 16:00',
      'NH-515 slope-failure risk elevated',
      'Trigger-zone household evacuation recommended now',
      'BRO clearance team pre-positioning for post-slide ops',
    ],
  },
  seismic: {
    headline: 'Omori-law decay predicts ~4 aftershocks ≥M4 in the next 24 h. Largest likely aftershock: M5.1 (estimate).',
    action: 'Hold search teams outside red-tagged structures until an aftershock-free window of ≥4 h is confirmed.',
    items: [
      '~4 aftershocks ≥M4 expected in next 24 h (Omori model)',
      'Largest estimated aftershock: M5.1',
      'All red-tagged structures off-limits until 4 h quake-free window',
      'Medical surge capacity needed: hospital occupancy rising',
    ],
  },
};

const SA_SOURCES: Record<HazardMode, string[]> = {
  flood: ['Central Water Commission (CWC)', 'NRSC / ISRO', 'NDRF', 'DDMA'],
  cyclone: ['India Meteorological Department (IMD)', 'NRSC / ISRO', 'NDRF', 'Indian Coast Guard'],
  landslide: ['APSAC / SILAAS', 'Bhuvan Landslide Portal', 'NDRF', 'BRO', 'DDMA'],
  seismic: ['National Centre for Seismology (NCS)', 'NDRF', 'DDMA', 'Health Dept'],
};

const SEVERITY_RANK: Record<string, number> = { info: 0, medium: 1, high: 2, critical: 3 };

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
// Static satellite / overlay data
// ---------------------------------------------------------------------------

type GibsLayer = { id: string; url: string; date: string; label: string; opacity: number };
const GIBS: Partial<Record<string, GibsLayer[]>> = {
  cyclone: [{ id: 'tc', url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/2023-06-15/GoogleMapsCompatible/{z}/{y}/{x}.jpg', date: '2023-06-15', label: 'MODIS TrueColor · Biparjoy', opacity: 0.72 }],
  flood:   [
    { id: 'tc',      url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/2025-06-01/GoogleMapsCompatible/{z}/{y}/{x}.jpg', date: '2025-06-01', label: 'MODIS TrueColor', opacity: 0.6 },
    { id: 'flood3d', url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Combined_Flood_3-Day/default/2025-06-01/GoogleMapsCompatible/{z}/{y}/{x}.png', date: '2025-06-01', label: 'MODIS Flood 3-Day', opacity: 0.65 },
    { id: 'imerg',   url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/2025-05-31/GoogleMapsCompatible/{z}/{y}/{x}.png', date: '2025-05-31', label: 'IMERG Rainfall', opacity: 0.55 },
  ],
};

const JAKHAU: [number, number] = [23.21, 68.72];

// Cyclone track grade colours (index 0-1 = depression/storm, 2-3 = severe, 4+ = very severe approaching)
const TRACK_GRADE_COLORS = ['#fbbf24', '#fbbf24', '#f97316', '#ef4444', '#dc2626', '#b91c1c', '#991b1b'];

const MHT_LINE: [number, number][] = [[26.8, 92.0], [27.0, 93.0], [27.1, 93.65], [27.2, 94.5], [27.4, 95.5], [27.5, 96.0]];

// 9 real events from data/raw/seismic/database.csv (lat 26.5–29.5, lon 91.5–96.5) + scenario quake
const SEISMIC_EPS = [
  { lat: 27.419, lng: 92.576, mag: 5.9, depth: 14.4, label: 'M5.9 · 1966-09-26' },
  { lat: 28.463, lng: 94.248, mag: 5.7, depth: 16.9, label: 'M5.7 · 1967-03-14' },
  { lat: 27.338, lng: 91.91,  mag: 5.8, depth: 13.7, label: 'M5.8 · 1967-09-15' },
  { lat: 27.152, lng: 91.986, mag: 5.6, depth: 11.8, label: 'M5.6 · 1985-01-07' },
  { lat: 29.177, lng: 95.176, mag: 5.7, depth: 45.2, label: 'M5.7 · 1985-08-01' },
  { lat: 27.635, lng: 92.371, mag: 5.5, depth: 39.3, label: 'M5.5 · 1995-02-17' },
  { lat: 28.881, lng: 94.626, mag: 5.8, depth: 25.8, label: 'M5.8 · 2005-06-01' },
  { lat: 26.912, lng: 91.705, mag: 5.8, depth: 10,   label: 'M5.8 · 2006-02-23' },
  { lat: 27.319, lng: 91.51,  mag: 5.5, depth: 10,   label: 'M5.5 · 2009-12-31' },
  { lat: 27.1,   lng: 93.65,  mag: 6.2, depth: 15,   label: 'M6.2 · Scenario quake (exercise)' },
];

const MMI_RINGS = [
  { radius: 15000, label: 'MMI VII · Estimate', color: '#dc2626', fill: 0.18 },
  { radius: 40000, label: 'MMI VI · Estimate',  color: '#f97316', fill: 0.12 },
  { radius: 100000,label: 'MMI V · Estimate',   color: '#eab308', fill: 0.07 },
];

const SUSCEPTIBILITY = [
  { label: 'Lower Dibang Valley', level: 'Very high', color: '#dc2626', bounds: [[27.7, 95.2], [28.4, 96.2]] as [[number,number],[number,number]] },
  { label: 'West Kameng',         level: 'High',      color: '#f97316', bounds: [[27.0, 91.5], [27.7, 92.9]] as [[number,number],[number,number]] },
  { label: 'East Kameng',         level: 'High',      color: '#f97316', bounds: [[27.0, 92.9], [27.7, 93.9]] as [[number,number],[number,number]] },
  { label: 'Upper Siang',         level: 'High',      color: '#f97316', bounds: [[27.8, 94.0], [28.6, 95.3]] as [[number,number],[number,number]] },
  { label: 'Papum Pare',          level: 'Medium',    color: '#eab308', bounds: [[26.9, 93.5], [27.6, 94.2]] as [[number,number],[number,number]] },
  { label: 'Lohit',               level: 'Medium',    color: '#eab308', bounds: [[27.9, 95.9], [28.7, 97.0]] as [[number,number],[number,number]] },
];

const SLIDE_PINS: [string, [number, number]][] = [
  ['Siji slide', [27.71, 94.69]],
  ['Kameng valley slide', [27.3, 92.3]],
];

// BIPARJOY 2023 track from data/raw/cyclone/gujarat_cyclone_tracks.csv (56 points, 6-h intervals)
// [lat, lon, wind_kts]
const BIPARJOY_TRACK: [number, number, number][] = [
  [10.0,65.0,25],[10.2,65.1,27],[10.4,65.1,28],[10.6,65.2,29],[10.8,65.2,30],
  [11.1,65.3,32],[11.3,65.3,33],[11.5,65.4,35],[11.8,65.4,37],[12.0,65.5,38],
  [12.3,65.5,40],[12.5,65.5,42],[12.8,65.6,43],[13.0,65.6,45],[13.3,65.7,47],
  [13.5,65.7,49],[13.8,65.8,50],[14.0,65.8,52],[14.3,65.9,54],[14.6,65.9,56],
  [14.8,66.0,58],[15.1,66.0,60],[15.4,66.1,62],[15.6,66.1,64],[15.9,66.2,66],
  [16.2,66.3,68],[16.4,66.3,70],[16.7,66.4,72],[17.0,66.5,73],[17.2,66.5,75],
  [17.5,66.6,74],[17.7,66.7,73],[18.0,66.8,73],[18.2,66.9,72],[18.5,67.0,71],
  [18.7,67.1,70],[18.9,67.2,69],[19.2,67.3,68],[19.4,67.5,67],[19.6,67.6,66],
  [19.8,67.7,65],[20.1,67.8,63],[20.3,68.0,62],[20.5,68.1,61],[20.7,68.2,60],
  [20.9,68.3,58],[21.1,68.4,57],[21.3,68.5,55],[21.5,68.5,54],[21.7,68.6,52],
  [21.9,68.6,51],[22.1,68.7,50],[22.2,68.7,49],[22.3,68.7,48],[22.4,68.7,47],
  [22.5,68.7,45],
];
function windColor(kts: number): string {
  if (kts < 35) return '#fbbf24';
  if (kts < 50) return '#f97316';
  if (kts < 65) return '#ef4444';
  return '#dc2626';
}

// CSV-derived data chips shown below HazardStrip per hazard
const CSV_DATA_CHIPS: Record<HazardMode, { label: string; value: string }[]> = {
  cyclone:   [
    { label: 'Historical record',   value: '11 Gujarat cyclones 1998–2023 · gujarat_cyclones.csv' },
    { label: 'Track data',          value: 'BIPARJOY 2023 · 56 points · gujarat_cyclone_tracks.csv' },
    { label: 'Landfall',            value: 'Jakhau, Kutch · 15 Jun 2023 06:00 UTC · wind 45 kts' },
  ],
  flood: [
    { label: 'District seasonal normal', value: 'East Siang Jun–Sep: 3,008 mm (IMD)' },
    { label: 'Exercise estimate',        value: '~4,310 mm Jun–Sep 2025 (143% of normal)' },
    { label: 'Source',                   value: 'district wise rainfall normal.csv · IMD' },
  ],
  landslide: [
    { label: 'Mapped landslides · AP',  value: '7,689 (NRSC/ISRO Landslide Atlas 2023)' },
    { label: 'Breakdown',               value: 'Monsoon 2014: 2,904 · 2017: 4,709 · Event: 76' },
    { label: 'Source',                  value: 'NRSC_India_Landslide_State_Summary.csv' },
  ],
  seismic: [
    { label: 'Historical epicentres', value: '9 events M≥5.5 · 1966–2009 · database.csv' },
    { label: 'Region',                value: 'Lat 26.5–29.5°N, Lon 91.5–96.5°E' },
    { label: 'Scenario quake',        value: 'M6.2 · 27.1°N 93.65°E (exercise)' },
  ],
};

// ---------------------------------------------------------------------------
// CsvDataStrip — compact chips showing CSV-derived context below HazardStrip
// ---------------------------------------------------------------------------
function CsvDataStrip({ hazard }: { hazard: HazardMode }) {
  const chips = CSV_DATA_CHIPS[hazard];
  return (
    <div className="csv-data-strip">
      {chips.map((c) => (
        <span key={c.label} className="csv-data-chip">
          <span className="csv-data-label">{c.label}:</span>
          <span className="csv-data-value">{c.value}</span>
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Portal popover — renders in document.body above Leaflet (z-index 2000)
// ---------------------------------------------------------------------------

function usePortalPopover(id: string, openId: string | null, setOpenId: (v: string | null) => void, btnRef: React.RefObject<HTMLButtonElement | null>) {
  const isOpen = openId === id;
  const [pos, setPos] = useState({ top: 0, right: 0 });

  function toggle() {
    if (!btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const minWidth = 300;
    const rightEdge = window.innerWidth - rect.right;
    setPos({ top: rect.bottom + 6, right: Math.max(8, rightEdge < minWidth ? window.innerWidth - rect.left - minWidth : rightEdge) });
    setOpenId(isOpen ? null : id);
  }

  useEffect(() => {
    if (!isOpen) return;
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setOpenId(null); }
    function onOutside(e: MouseEvent) {
      const t = e.target as HTMLElement | null;
      if (btnRef.current?.contains(t as Node)) return;
      // The popover is portaled to <body>, so a click on its own content is "outside" the button —
      // without this guard every click inside a panel (calls, plan, roster…) closed it.
      if (t?.closest?.('.hdr-popover')) return;
      setOpenId(null);
    }
    document.addEventListener('keydown', onKey);
    setTimeout(() => document.addEventListener('mousedown', onOutside), 0);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [isOpen, setOpenId, btnRef]);

  return { isOpen, pos, toggle };
}

// ---------------------------------------------------------------------------
// HeaderCountButton — portal-based, one-at-a-time
// ---------------------------------------------------------------------------
function HeaderCountButton({
  id, openId, setOpenId, icon, label, count, tone, children,
}: {
  id: string; openId: string | null; setOpenId: (v: string | null) => void;
  icon: React.ReactNode; label: string; count: number;
  tone: 'danger' | 'warning' | 'info' | 'neutral'; children: React.ReactNode;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const { isOpen, pos, toggle } = usePortalPopover(id, openId, setOpenId, btnRef);

  return (
    <>
      <button ref={btnRef} type="button" className={`hdr-count-btn hdr-count-${tone}`} onClick={toggle}>
        {icon}
        <span>{label}</span>
        <span className={`hdr-count-badge hdr-badge-${tone}`}>{count}</span>
      </button>
      {isOpen && createPortal(
        <div className="hdr-popover" style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 2000, maxHeight: '60vh', overflowY: 'auto' }}>
          <button type="button" className="hdr-popover-close" onClick={() => setOpenId(null)} aria-label="Close">×</button>
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// SourceInfoBadge — small ⓘ with a narrow portal popover
// ---------------------------------------------------------------------------
function SourceInfoBadge({ sources }: { sources: string[] }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const { isOpen, pos, toggle } = usePortalPopover('src-info', openId, setOpenId, btnRef);
  return (
    <>
      <button ref={btnRef} type="button" className="sa-source-info-btn" onClick={toggle} title="Data sources for this page" aria-label="Data sources">
        <Info size={13} />
      </button>
      {isOpen && createPortal(
        <div className="hdr-popover" style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 2000, minWidth: 220, maxWidth: 280 }}>
          <button type="button" className="hdr-popover-close" onClick={() => setOpenId(null)}>×</button>
          <div style={{ padding: '10px 14px' }}>
            <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Data sources</div>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {sources.map((s) => <li key={s} style={{ fontSize: 12, color: 'var(--app-text-muted)' }}>{s}</li>)}
            </ul>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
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
// HazardStrip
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
      {header.reason && <span className="hazard-strip-reason">{header.reason}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// OutlookCard
// ---------------------------------------------------------------------------
function OutlookCard({ hazard }: { hazard: HazardMode }) {
  const { data: hazardTiles } = useHazardTiles(hazard);
  let cfg = OUTLOOK_TEXT[hazard];
  let live = false;
  // Seismic: the outlook is computed from the live simulation (simulation/compoundRisk.ts) — the chance of
  // another M5+ aftershock, and rain falling on quake-weakened slopes — not fixed text.
  if (hazard === 'seismic') {
    const aftershock = hazardTiles?.tiles.find((t) => t.id === 'aftershock_outlook');
    const slope = hazardTiles?.tiles.find((t) => t.id === 'quake_rain_slope');
    if (aftershock && slope) {
      live = true;
      const slopeHot = slope.status === 'red' || slope.status === 'amber';
      cfg = {
        headline: `${aftershock.reason} ${slope.reason}`,
        action: slopeHot
          ? 'Pre-position BRO clearance crews below shaken slopes and move households under cracked slopes before the rain peaks; keep search teams out of damaged structures during aftershocks.'
          : 'Hold search teams outside red-tagged structures until an aftershock-free window of ≥4 h is confirmed.',
        items: [
          `Aftershock chance (M5+): ${aftershock.value} · ${aftershock.sub}`,
          `Landslide risk, quake + rain: ${slope.value} · ${slope.sub}`,
          'Rain does not trigger earthquakes — the compound risk is landslides and river damming on slopes the quake has loosened',
          'Medical surge capacity needed: hospital occupancy rising after strong aftershocks',
        ],
      };
    }
  }
  return (
    <div className="outlook-card" style={{ height: '100%' }}>
      <div className="outlook-head">
        <span className="outlook-label">Outlook: next 24–48 h</span>
        <span className="outlook-confidence">{live ? 'Live forecast' : 'Estimate'}</span>
      </div>
      <p className="outlook-body">{cfg.headline}</p>
      <p className="outlook-body" style={{ marginTop: 6, fontWeight: 600 }}>Recommended action: {cfg.action}</p>
      <ul className="outlook-items">
        {cfg.items.map((it) => <li key={it}>{it}</li>)}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AdvisoriesAccordion — starts open (used in 2-col grid)
// ---------------------------------------------------------------------------
function AdvisoriesAccordion({ hazard, defaultOpen }: { hazard: HazardMode; defaultOpen?: boolean }) {
  const { data } = useAdvisories(hazard);
  const count = data?.topGaps.length ?? 0;
  const [open, setOpen] = useState(defaultOpen ?? false);

  return (
    <div className="collapsible-section" style={{ height: '100%' }}>
      <button type="button" className="collapsible-section-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="collapsible-section-title">Advisories</span>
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
// CctvTilesRow
// ---------------------------------------------------------------------------
// Max cameras that actually have video files per hazard
const CAM_HAS_VIDEO: Record<HazardMode, number> = { flood: 4, cyclone: 3, landslide: 3, seismic: 2 };

function CctvTilesRow({ hazard, highlightId }: { hazard: HazardMode; highlightId: string | null }) {
  const scenario = useScenario();
  const tick = useSimTick(hazard);
  const [showMore, setShowMore] = useState(false);
  const allCams = scenario.sensors.filter((s) => s.kind === 'cctv').slice(0, CAM_HAS_VIDEO[hazard]);
  const visibleCams = showMore ? allCams : allCams.slice(0, 3);
  const tileRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!highlightId) return;
    const el = tileRefs.current.get(highlightId);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }, [highlightId]);

  return (
    <>
      <div className="cctv-tiles-row">
        {visibleCams.map((cam, idx) => {
          // Use sequential index (1-based) because DB cam.id may be an older UUID;
          // files are always named cam1.mp4, cam2.mp4... matching fixture order.
          const camNum = allCams.indexOf(cam) + 1;
          const src = `/cctv/${hazard}/cam${camNum}.mp4`;
          const isHighlit = highlightId === cam.id;
          const camTitle = cam.name;
          return (
            <div
              key={cam.id}
              className={`cctv-tile${isHighlit ? ' cctv-tile-active' : ''}`}
              ref={(el) => { if (el) tileRefs.current.set(cam.id, el); }}
            >
              <video
                src={src}
                autoPlay muted loop playsInline
                preload="auto"
                className="cctv-tile-video"
                onError={(e) => {
                  const v = e.target as HTMLVideoElement;
                  v.style.display = 'none';
                  const placeholder = v.parentElement?.querySelector('.cctv-tile-no-feed') as HTMLElement | null;
                  if (placeholder) placeholder.style.display = 'flex';
                }}
              />
              <div className="cctv-tile-no-feed" style={{ display: 'none' }}>
                <span>Feed not connected</span>
                <span style={{ fontSize: 10, opacity: 0.6, marginTop: 2 }}>{src}</span>
              </div>
              <div className="cctv-tile-overlay">
                <div className="cctv-tile-top">
                  <span className="cctv-tile-id">{camTitle}</span>
                  <span className="cctv-rec-dot">● REC</span>
                </div>
                <div className="cctv-tile-bottom">
                  <span className="cctv-tile-loc">{camTitle}</span>
                  <span className="cctv-tile-time">{fmtSimTimeFromTick(tick)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {allCams.length > 3 && (
        <button type="button" className="app-ghost-btn btn-sm" style={{ marginTop: 6 }} onClick={() => setShowMore((v) => !v)}>
          {showMore ? 'Show less' : `+${allCams.length - 3} more`}
        </button>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
// Hazard visual identity
// ---------------------------------------------------------------------------
const HZ_ACCENT: Record<HazardMode, string> = {
  flood: '#1565C0', cyclone: '#6A0DAD', landslide: '#8B4513', seismic: '#B71C1C',
};

const HZ_ICONS = { flood: Droplets, cyclone: Wind, landslide: Mountain, seismic: Activity } as const;
function HazardIcon({ hazard, size = 28 }: { hazard: HazardMode; size?: number }) {
  const Icon = HZ_ICONS[hazard];
  return <Icon size={size} style={{ color: 'var(--hz-accent, currentColor)', flexShrink: 0 }} />;
}

// ---------------------------------------------------------------------------
export default function SituationalAwareness() {
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const liveIncidents = useSimIncidents(hazardMode);
  const simKpis = useSimKpis(hazardMode);
  // Timeline scrubber: null = Now. Only incident/impact markers follow it.
  const [scrub, setScrub] = useState<number | null>(null);
  const [scrubPlaying, setScrubPlaying] = useState(false);
  const scrubMaxTick = scrub === null ? Infinity : (scrub + 1) * TICKS_PER_DAY;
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

  // ── Badge counts — each matches exactly the rows shown in its popover ──
  const shownCalls = useMemo(
    () => [...(scenario.emergencyCalls ?? [])].sort((a, b) => b.receivedAtTick - a.receivedAtTick).slice(0, 5),
    [scenario.emergencyCalls],
  );
  const shownAlerts = useMemo(
    () => liveAlerts
      .filter(isUrgentUnacknowledged)
      .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.raisedAtTick - a.raisedAtTick)
      .slice(0, 6),
    [liveAlerts],
  );
  const shownAdvisories = useMemo(() => (advisories?.topGaps ?? []).slice(0, 4), [advisories]);
  const OUTLOOK_ITEMS = OUTLOOK_TEXT[hazardMode].items.length; // always 4

  // ── AI response plan: analysis starts here (always mounted), the card in the header popover only views it ──
  const userId = useAuthStore((s) => s.user?.id);
  const planStep = usePlanStore((s) => s.byHazard[hazardMode]?.step ?? 'idle');
  useEffect(() => {
    const worst = liveIncidents
      .filter((i) => i.status === 'open')
      .sort((a, b) => (b.severity === 'critical' ? 1 : 0) - (a.severity === 'critical' ? 1 : 0))[0];
    usePlanStore.getState().begin(hazardMode, worst ? `${worst.typeLabel} · ${worst.location.placeName}` : undefined);
    void usePlanStore.getState().loadApprovals(hazardMode);
    // Only re-run when the hazard (or login) changes — incidents updating must not restart the analysis.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hazardMode, userId]);
  const planBadge: { count: number; tone: 'danger' | 'warning' | 'info' | 'neutral' } =
    planStep === 'decide' || planStep === 'awaiting' ? { count: 1, tone: 'warning' }
      : planStep === 'rejected' ? { count: 1, tone: 'danger' }
        : planStep === 'survey' || planStep === 'locate' || planStep === 'executing' ? { count: 1, tone: 'info' }
          : { count: 0, tone: 'neutral' };

  // One-at-a-time popover state
  const [openId, setOpenId] = useState<string | null>(null);

  const [searchParams, setSearchParams] = useSearchParams();

  const DEFAULT_LAYERS = {
    footprint: true, incidents: true, villages: true,
    sensors: false, shelters: true, roads: true, infra: false, cctv: false, ndrf: true, satellite: true,
    population: false, evac: true, places: true,
  };

  const PRESET_LAYERS: Record<string, Partial<typeof DEFAULT_LAYERS>> = {
    'ndrf-deployment': { ndrf: true, incidents: true, footprint: true, shelters: false, roads: false, sensors: false, cctv: false },
    'logistics': { shelters: true, villages: true, roads: true, footprint: false, ndrf: false, incidents: false, sensors: false, cctv: false },
    'routes-convoys': { roads: true, shelters: false, footprint: false, ndrf: false, incidents: true, sensors: false, cctv: false },
    'cctv': { cctv: true, footprint: false, ndrf: false, incidents: false, shelters: false, roads: false, sensors: false },
    'all': DEFAULT_LAYERS,
  };

  const applyPreset = useCallback((preset: string) => {
    const overrides = PRESET_LAYERS[preset];
    if (overrides) setLayers({ ...DEFAULT_LAYERS, ...overrides });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [layers, setLayers] = useState(() => {
    const p = new URLSearchParams(window.location.search).get('preset');
    if (p && PRESET_LAYERS[p]) return { ...DEFAULT_LAYERS, ...PRESET_LAYERS[p] };
    return DEFAULT_LAYERS;
  });

  useEffect(() => {
    const preset = searchParams.get('preset');
    if (preset) {
      applyPreset(preset);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, applyPreset, setSearchParams]);
  const [demographicShares, setDemographicShares] = useState<Map<string, DemographicShare> | null>(null);
  useEffect(() => { fetchDemographicShares().then(setDemographicShares); }, []);

  // Hazard visual identity — set --hz-accent on :root and update <title>
  useEffect(() => {
    document.documentElement.style.setProperty('--hz-accent', HZ_ACCENT[hazardMode]);
    document.title = `ASTRIKOS — ${hazardMode.charAt(0).toUpperCase() + hazardMode.slice(1)} SA`;
    return () => {
      document.documentElement.style.removeProperty('--hz-accent');
      document.title = 'ASTRIKOS GEOINTEL';
    };
  }, [hazardMode]);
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
  const [gibsAvailable, setGibsAvailable] = useState<Record<string, boolean>>({});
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
  useEffect(() => { setFocusedEvent(null); setSelectedCameraId(null); setOpenId(null); }, [hazardMode]);
  const mapTarget = focusedEvent ? locateEvent(focusedEvent, scenario) : null;

  const infraTile = hazardTiles?.data?.tiles.find((t) => ['infrastructure_lifelines', 'medical_capacity'].includes(t.id));

  const { data: responseCycle } = useResponseCycleCounts(hazardMode);
  const [cycleStage, setCycleStage] = useState<ResponseCycleStage | null>(null);
  const stageIncidentIds = (() => {
    if (!cycleStage) return null;
    return stageReachedIds(liveIncidents, liveAssistanceRequests)[cycleStage];
  })();
  const fitTargets = [...liveIncidents.map((i) => i.location.pos), ...scenario.movingAssets.flatMap((m) => m.path)];

  const cctvCount = scenario.sensors.filter((s) => s.kind === 'cctv').length;
  const shelterCount = scenario.sensors.filter((s) => s.kind !== 'cctv' && s.kind !== 'drone').length
    + scenario.settlements.filter((s) => s.kind === 'hospital' || s.kind === 'shelter' || s.kind === 'school-shelter').length;

  // Layer toggles panel for map controls
  const layersPanel = (
    <details className="map-layer-ctrl" open>
      <summary className="map-layer-ctrl-toggle">Layers</summary>
      <div className="map-layer-presets">
        {(['all', 'ndrf-deployment', 'logistics', 'routes-convoys', 'cctv'] as const).map((p) => (
          <button key={p} type="button" className="map-preset-btn" onClick={() => applyPreset(p)}>
            {p === 'all' ? 'All' : p === 'ndrf-deployment' ? 'NDRF' : p === 'logistics' ? 'Logistics' : p === 'routes-convoys' ? 'Routes' : 'CCTV'}
          </button>
        ))}
      </div>
      <div className="map-layer-ctrl-list">
        <LayerToggle checked={layers.footprint} onChange={(v) => setLayers((l) => ({ ...l, footprint: v }))} label={FOOTPRINT_LABEL[hazardMode]} />
        <LayerToggle checked={layers.incidents} onChange={(v) => setLayers((l) => ({ ...l, incidents: v }))} label={`Incidents & requests (${liveIncidents.length})`} />
        <LayerToggle checked={layers.ndrf} onChange={(v) => setLayers((l) => ({ ...l, ndrf: v }))} label={`NDRF / SDRF (${scenario.ndrfTeams.length})`} />
        <LayerToggle checked={layers.villages} onChange={(v) => setLayers((l) => ({ ...l, villages: v }))} label={VILLAGES_LABEL[hazardMode]} />
        <LayerToggle checked={layers.shelters} onChange={(v) => setLayers((l) => ({ ...l, shelters: v }))} label={`Hospitals & shelters (${shelterCount})`} />
        <LayerToggle checked={layers.sensors} onChange={(v) => setLayers((l) => ({ ...l, sensors: v }))} label={SENSOR_LABEL[hazardMode]} />
        <LayerToggle checked={layers.roads} onChange={(v) => setLayers((l) => ({ ...l, roads: v }))} label={ROADS_LABEL[hazardMode]} />
        <LayerToggle checked={layers.places} onChange={(v) => setLayers((l) => ({ ...l, places: v }))} label="Place names" />
        <LayerToggle checked={layers.evac} onChange={(v) => setLayers((l) => ({ ...l, evac: v }))} label="Evacuation routes" />
        <LayerToggle checked={layers.population} onChange={(v) => setLayers((l) => ({ ...l, population: v }))} label="Population impact" />
        <LayerToggle checked={layers.cctv} onChange={(v) => setLayers((l) => ({ ...l, cctv: v }))} label={`CCTV (${cctvCount})`} />
        <LayerToggle checked={layers.satellite} onChange={(v) => { setLayers((l) => ({ ...l, satellite: v })); setGibsAvailable({}); }} label="Satellite (NASA)" />
      </div>
    </details>
  );

  return (
    <div className="page" data-hazard={hazardMode}>
      {/* ── Header: title + source ⓘ + 4 count buttons ── */}
      <div className="sa-header-row">
        <div>
          <div className="astk-eyebrow">{hazardLabels[hazardMode]} · {scenario.region}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h1 className="page-title" style={{ margin: 0 }}>
              <HazardIcon hazard={hazardMode} size={28} />
              Situational Awareness
            </h1>
            <SourceInfoBadge sources={SA_SOURCES[hazardMode]} />
          </div>
        </div>
        <div className="sa-header-badges">
          <HeaderCountButton id="response-plan" openId={openId} setOpenId={setOpenId} icon={<Sparkles size={13} />} label="Response plan" count={planBadge.count} tone={planBadge.tone}>
            <div style={{ width: 'min(780px, 92vw)', padding: '6px 4px 4px' }}>
              <ResponsePlanCard hazard={hazardMode} mode="live" embedded />
            </div>
          </HeaderCountButton>
          <HeaderCountButton id="calls" openId={openId} setOpenId={setOpenId} icon={<PhoneCall size={13} />} label="Emergency calls" count={shownCalls.length} tone="warning">
            <div style={{ padding: '10px 14px', minWidth: 340 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Emergency calls ({shownCalls.length})</div>
              <table className="app-table compact" style={{ width: '100%' }}>
                <thead><tr><th>Time</th><th>Area</th><th>Type</th><th>Status</th></tr></thead>
                <tbody>
                  {shownCalls.map((c) => (
                    <tr key={c.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtSimTimeFromTick(c.receivedAtTick)}</td>
                      <td>{c.area}</td>
                      <td style={{ textTransform: 'capitalize' }}>{c.type.replace('_', ' ')}</td>
                      <td>{c.answered ? 'Answered' : 'Waiting'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </HeaderCountButton>

          <HeaderCountButton id="advisories" openId={openId} setOpenId={setOpenId} icon={<Lightbulb size={13} />} label="Advisories" count={shownAdvisories.length} tone="info">
            <div style={{ padding: '10px 14px', minWidth: 300 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Advisories ({shownAdvisories.length})</div>
              <ul className="collapsible-adv-list" style={{ margin: 0 }}>
                {shownAdvisories.map((g) => (
                  <li key={g.id} className="collapsible-adv-item">
                    <span className={`status-chip status-chip-${g.severity === 'critical' ? 'danger' : g.severity === 'high' ? 'warning' : 'info'}`}>{g.severity}</span>
                    <span className="collapsible-adv-title" style={{ whiteSpace: 'normal' }}>{g.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          </HeaderCountButton>

          <HeaderCountButton id="alerts" openId={openId} setOpenId={setOpenId} icon={<Bell size={13} />} label="Alerts" count={shownAlerts.length} tone={shownAlerts.length > 0 ? 'danger' : 'neutral'}>
            <div style={{ padding: '10px 14px', minWidth: 320 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Active alerts ({shownAlerts.length})</div>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {shownAlerts.map((a) => (
                  <li key={a.id} style={{ borderBottom: '1px solid var(--app-border-soft)', paddingBottom: 8 }}>
                    <div style={{
                      fontWeight: 600, fontSize: 12, color: 'var(--app-text)',
                      overflow: 'hidden', display: '-webkit-box',
                      WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                    }}>{a.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--app-text-faint)', marginTop: 2 }}>
                      {a.place ? `${a.place} · ` : ''}{fmtSimTimeFromTick(a.raisedAtTick)}
                    </div>
                  </li>
                ))}
              </ul>
              <button type="button" className="app-control-btn btn-sm" style={{ marginTop: 8 }} onClick={() => { setOpenId(null); openAlertsOverview(); }}>
                View all alerts
              </button>
            </div>
          </HeaderCountButton>

          <HeaderCountButton id="whats-coming" openId={openId} setOpenId={setOpenId} icon={<Calendar size={13} />} label="What's coming" count={OUTLOOK_ITEMS} tone="info">
            <div style={{ padding: '10px 14px', minWidth: 280 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Next 24–48 h ({OUTLOOK_ITEMS} items)</div>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {OUTLOOK_TEXT[hazardMode].items.map((item, i) => (
                  <li key={i} style={{ fontSize: 12, color: 'var(--app-text-muted)', display: 'flex', gap: 6 }}>
                    <span style={{ color: 'var(--app-warning)', flexShrink: 0 }}>▸</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </HeaderCountButton>

          <HeaderCountButton id="ndrf-roster" openId={openId} setOpenId={setOpenId} icon={<Users size={13} />} label="NDRF Roster" count={scenario.ndrfTeams.length} tone="info">
            <div style={{ padding: '10px 14px', minWidth: 400 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>NDRF / SDRF Teams ({scenario.ndrfTeams.length})</div>
              <table className="app-table compact" style={{ width: '100%' }}>
                <thead><tr><th>Battalion</th><th>Status</th><th>Strength</th><th>Specialisation</th><th>Task</th></tr></thead>
                <tbody>
                  {scenario.ndrfTeams.map((t) => (
                    <tr key={t.id}>
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{t.battalion}</td>
                      <td style={{ textTransform: 'capitalize' }}>{t.status}</td>
                      <td>{t.strength}</td>
                      <td style={{ color: 'var(--app-text-faint)', fontSize: 11 }}>{t.specialisation}</td>
                      <td style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.task}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </HeaderCountButton>
        </div>
      </div>

      {/* ── 1. Attention Required (carousel, max 5) ── */}
      <AttentionBanner />

      {/* ── 1b. AI Response Plan ── */}
      {/* ── 2. Hazard gauge strip ── */}
      <HazardStrip hazard={hazardMode} />
      <CsvDataStrip hazard={hazardMode} />

      {/* ── 3. The unified map ── */}
      <div className="astk-panel is-flush">
        <div className="panel-head">
          <div>
            <div className="astk-eyebrow">Situational map</div>
            <h3 className="panel-title" style={{ marginBottom: 0 }}>Live situation · {hazardLabels[hazardMode]}</h3>
          </div>
        </div>
        <MapPanel
          center={mapTarget ? mapTarget.pos : scenario.center}
          zoom={mapTarget ? 13 : scenario.zoom}
          bounds={region.bounds}
          minZoom={region.minZoom}
          fitTargets={fitTargets}
          height={660}
          titleText={scenario.region}
          defaultBasemap={BASEMAP_BY_HAZARD[hazardMode]}
          controls={layersPanel}
          overlay={(
            <>
              <MapRainFx hazard={hazardMode} />
              <div className="map-bottom">
              <MapLiveHud
                hazard={hazardMode} scenario={scenario} incidentCount={liveIncidents.length}
                criticalCount={liveIncidents.filter((i) => i.severity === 'critical').length}
                openAlerts={liveAlerts.filter((a) => a.status !== 'resolved').length}
                affected={simKpis.total_affected_population ?? 0} sheltered={simKpis.displaced_population ?? 0}
              />
              <MapTimeline tick={tick} index={scrub} onIndex={setScrub} playing={scrubPlaying} onPlaying={setScrubPlaying} />
              </div>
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
                const cctvCams = scenario.sensors.filter((s) => s.kind === 'cctv').slice(0, CAM_HAS_VIDEO[hazardMode]);
                const camera = cctvCams.find((s) => s.id === selectedCameraId) ?? scenario.sensors.find((s) => s.id === selectedCameraId);
                return camera ? (
                  <CctvFeedPanel key={camera.id} hazard={hazardMode} camera={camera} clipNumber={cctvCams.indexOf(camera) + 1} lastFrameAt={fmtSimTime(liveAt)} onClose={() => setSelectedCameraId(null)} />
                ) : null;
              })()}
              {mapTarget && <EventFocusCard target={mapTarget} onReturnToLive={() => setFocusedEvent(null)} />}
            </>
          )}
          legend={(
            <>
              {(layers.incidents || layers.roads) && <LegendRow color={mt.danger} label="Blocked / critical" />}
              {(layers.incidents || layers.roads) && <LegendRow color={mt.warning} label="Damaged / watch" />}
              {(layers.incidents || layers.roads) && <LegendRow color={mt.success} label="Open / live" />}
              {layers.ndrf && <LegendRow color={mt.accent} label="Teams / NDRF" shape="dot" />}
              <LegendRow color={mt.danger} label="Blinking ring: needs attention now" shape="ring" />
              {layers.evac && <LegendRow color="#16a34a" label="Evacuation route (chevrons show direction)" shape="dashed" />}
              {layers.ndrf && <LegendRow color="#2563eb" label="Team in transit · green = on scene" shape="dashed" />}
              {layers.population && <LegendRow color="#fdba74" label="Population impact: 100–500 people" />}
              {layers.population && <LegendRow color="#f97316" label="500–2,000 people" />}
              {layers.population && <LegendRow color="#dc2626" label="2,000+ people" />}
              {(hazardMode === 'seismic' || hazardMode === 'landslide') && <LegendRow color="#3b82f6" label="Heavy-rain cell" shape="dashed" />}
              {hazardMode === 'seismic' && <LegendRow color={mt.warning} label="Ripple: tremor / aftershock" shape="ring" />}
              {layers.footprint && <LegendRow color={mt.danger} label={FOOTPRINT_LABEL[hazardMode]} shape="dashed" />}
              {layers.shelters && <LegendRow color={mt.danger} label="Hospitals" shape="dot" />}
              {layers.shelters && <LegendRow color={mt.success} label="Relief camps" shape="dot" />}
              {layers.sensors && <LegendRow color={mt.success} label="Sensor · live" shape="ring" />}
              {layers.cctv && <LegendRow color={mt.accent} label="CCTV" shape="dot" />}
              {layers.satellite && (GIBS[hazardMode] ?? []).map((gl) => (
                gibsAvailable[gl.id] === false
                  ? <LegendRow key={gl.id} color={mt.faint} label="Satellite layer unavailable" />
                  : <LegendRow key={gl.id} color={mt.faint} label={`NASA GIBS · ${gl.label} · ${gl.date}`} />
              ))}
              {layers.satellite && hazardMode === 'cyclone' && (
                <>
                  <LegendRow color="#dc2626" label="Very severe → landfall" shape="dashed" />
                  <LegendRow color="#f97316" label="Cyclonic storm" shape="dashed" />
                  <LegendRow color="#fbbf24" label="Depression" shape="dashed" />
                </>
              )}
              {layers.satellite && hazardMode === 'seismic' && (
                <>
                  <LegendRow color="#dc2626" label="Shallow (<15 km)" shape="dot" />
                  <LegendRow color="#f97316" label="Mid (15–30 km)" shape="dot" />
                  <LegendRow color="#eab308" label="Deep (>30 km)" shape="dot" />
                  <LegendRow color="#374151" label="Main Himalayan Thrust" shape="dashed" />
                  <LegendRow color="#dc2626" label="MMI VII/VI/V (estimate)" />
                </>
              )}
              {layers.satellite && hazardMode === 'landslide' && (
                <>
                  <LegendRow color="#dc2626" label="Susceptibility: Very high" />
                  <LegendRow color="#f97316" label="High" />
                  <LegendRow color="#eab308" label="Medium" />
                  <LegendRow color="#92400e" label="Slide pin" shape="dot" />
                </>
              )}
            </>
          )}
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

          {/* ── NASA GIBS satellite tile overlay ── */}
          {layers.satellite && (GIBS[hazardMode] ?? []).filter((gl) => gibsAvailable[gl.id] !== false).map((gl) => (
            <TileLayer key={gl.id} url={gl.url} opacity={gl.opacity} attribution="NASA GIBS"
              eventHandlers={{ tileerror: () => setGibsAvailable((prev) => ({ ...prev, [gl.id]: false })) }} />
          ))}

          {/* ── Satellite-mode static vector layers ── */}
          {layers.satellite && hazardMode === 'cyclone' && (() => {
            const landfallIcon = L.divIcon({ className: '', html: '<div style="font-size:18px;line-height:1;text-shadow:0 0 3px #000">🏴</div>', iconSize: [24, 24], iconAnchor: [8, 20] });
            return (
              <>
                {BIPARJOY_TRACK.slice(0, -1).map((pt, i) => {
                  const next = BIPARJOY_TRACK[i + 1];
                  return (
                    <Polyline key={i} positions={[[pt[0], pt[1]], [next[0], next[1]]] as any} pathOptions={{ color: windColor(pt[2]), weight: 3, opacity: 0.9 }} />
                  );
                })}
                <Marker position={JAKHAU as any} icon={landfallIcon}>
                  <Tooltip permanent={false}>Landfall · Jakhau coast · 15 Jun 2023</Tooltip>
                </Marker>
              </>
            );
          })()}
          {layers.satellite && hazardMode === 'seismic' && (
            <>
              <Polyline positions={MHT_LINE as any} pathOptions={{ color: '#374151', weight: 2, dashArray: '5 3', opacity: 0.75 }}>
                <Tooltip>Main Himalayan Thrust (approx.)</Tooltip>
              </Polyline>
              {MMI_RINGS.map((m) => (
                <Circle key={m.label} center={[27.1, 93.65] as any} radius={m.radius} pathOptions={{ color: m.color, weight: 1.5, fillColor: m.color, fillOpacity: m.fill }}>
                  <Tooltip>{m.label}</Tooltip>
                </Circle>
              ))}
              {SEISMIC_EPS.map((ep, i) => {
                const r = Math.max(5, ep.mag * 3.5);
                const c = ep.depth < 15 ? '#dc2626' : ep.depth < 30 ? '#f97316' : '#eab308';
                return (
                  <CircleMarker key={i} center={[ep.lat, ep.lng] as any} radius={r} pathOptions={{ color: c, fillColor: c, fillOpacity: 0.75, weight: 1.5 }}>
                    <Tooltip>{ep.label} · depth {ep.depth} km</Tooltip>
                  </CircleMarker>
                );
              })}
            </>
          )}
          {layers.satellite && hazardMode === 'landslide' && (
            <>
              {SUSCEPTIBILITY.map((s) => {
                const [sw, ne] = s.bounds;
                const poly: [number, number][] = [sw, [sw[0], ne[1]], ne, [ne[0], sw[1]]];
                return (
                  <Polygon key={s.label} positions={poly as any} pathOptions={{ color: s.color, weight: 0.5, fillColor: s.color, fillOpacity: 0.2 }}>
                    <Tooltip>{s.label} · {s.level} susceptibility (NRSC/ISRO, indicative)</Tooltip>
                  </Polygon>
                );
              })}
              {SLIDE_PINS.map(([label, pos]) => (
                <CircleMarker key={label} center={pos as any} radius={7} pathOptions={{ color: '#92400e', fillColor: '#92400e', fillOpacity: 0.9, weight: 2 }}>
                  <Tooltip>{label}</Tooltip>
                </CircleMarker>
              ))}
            </>
          )}

          {layers.ndrf && scenario.ndrfTeams.map((t) => (
            <Marker key={t.id} position={t.pos as any} icon={mapIcon('ndrf', { size: 28 })}>
              <Tooltip><strong>{t.battalion}</strong><br />Status: {t.status} · {t.strength} personnel<br />Task: {t.task}</Tooltip>
            </Marker>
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

          {layers.villages && scenario.settlements.filter((s) => s.kind === 'village' || s.kind === 'town').map((s) => (
            <CircleMarker key={s.id} center={s.pos as any} radius={s.kind === 'town' ? 7 : 4} pathOptions={{ color: mt.accent, fillColor: mt.accent, fillOpacity: 0.8, weight: 1 }} eventHandlers={{ click: () => openAreaBrief('village', s.id) }}>
              <Tooltip>{s.name}{s.population ? ` · pop. ${s.population.toLocaleString('en-IN')}` : ''}</Tooltip>
            </CircleMarker>
          ))}

          {layers.shelters && scenario.settlements.filter((s) => s.kind === 'hospital' || s.kind === 'shelter' || s.kind === 'school-shelter').map((s) => (
            <Marker key={s.id} position={s.pos as any} icon={mapIcon(s.kind === 'hospital' ? 'hospital' : 'shelter', { size: 28 })} eventHandlers={{ click: () => openAreaBrief(s.kind === 'hospital' ? 'hospital' : 'camp', s.id) }}>
              <Tooltip>{s.name}{s.occupancy !== undefined ? ` · ${s.occupancy}% occupied` : ''}</Tooltip>
            </Marker>
          ))}

          {layers.roads && scenario.roads.map((r) => (
            <Polyline key={r.id} positions={r.path as any} pathOptions={{ color: statusColor(mt, r.status), weight: r.kind === 'bridge' ? 5 : 3, dashArray: r.status === 'blocked' ? '2 6' : undefined, className: r.status === 'blocked' ? 'road-blocked-anim' : undefined }} eventHandlers={{ click: () => openAreaBrief('road', r.id) }}>
              <Tooltip>{r.name} — {r.status}</Tooltip>
            </Polyline>
          ))}

          {layers.places && <PlaceLabels scenario={scenario} />}
          {layers.population && <PopulationHeat scenario={scenario} />}
          {layers.evac && <EvacuationRoutes scenario={scenario} />}
          {layers.ndrf && <NdrfMovementLines hazard={hazardMode} scenario={scenario} />}
          {layers.roads && <MapLiveEffects hazard={hazardMode} scenario={scenario} mt={mt} maxTick={scrubMaxTick} />}

          {layers.infra && scenario.infraPoints.map((p) => (
            <CircleMarker key={p.id} center={p.pos as any} radius={6} pathOptions={{ color: statusColor(mt, p.status), fillColor: statusColor(mt, p.status), fillOpacity: 0.9, weight: 2 }} eventHandlers={infraTile ? { click: () => openTile({ kind: infraTile.drillDownKind, label: infraTile.label }) } : undefined}>
              <Tooltip>{p.name} ({p.kind}) — {p.status}</Tooltip>
            </CircleMarker>
          ))}

          <MoversLayer movers={movers} colorFor={(m) => mt[MOVING_TONE[m.kind] ?? 'accent']} visibleKinds={visibleMoverKinds} selectedId={selectedAssetId} onOpen={setSelectedAssetId} />
          <AssetLayerPanel movers={movers} ndrfCount={scenario.ndrfTeams.length} visibleKinds={visibleMoverKinds} onToggleKind={toggleMoverKind} followed={followedAsset} onStopFollow={() => setFollowingId(null)} />

          {mapTarget && (
            <CircleMarker center={mapTarget.pos as any} radius={16} pathOptions={{ color: mt.accent, weight: 2, fillColor: mt.accent, fillOpacity: 0.12, className: 'map-event-pulse' }} />
          )}

          {layers.incidents && liveIncidents.filter((inc) => (!stageIncidentIds || stageIncidentIds.has(inc.id)) && inc.reportedAtTick <= scrubMaxTick).map((inc) => {
            const activeRequests = liveAssistanceRequests.filter((r) => r.incidentId === inc.id && r.status !== 'rejected' && r.status !== 'unavailable');
            return (
              <Marker key={inc.id} position={inc.location.pos as any} icon={mapIcon('incident', { size: 28, critical: inc.severity === 'critical' })} eventHandlers={{ click: () => openIncident(inc.id) }}>
                <Tooltip>
                  <strong>{inc.typeLabel}</strong>
                  {activeRequests.length > 0 ? ` · ${activeRequests.length} request${activeRequests.length > 1 ? 's' : ''} in progress` : ''}
                  <br /><span style={{ opacity: 0.65 }}>{inc.location.placeName} · click for details</span>
                </Tooltip>
              </Marker>
            );
          })}
        </MapPanel>
      </div>

      {/* ── Live activity: the engine's own event stream — something is always happening ── */}
      <WhatIsHappeningPanel hazard={hazardMode} limit={10} onFocusEvent={setFocusedEvent} />

      {/* ── CCTV tiles ── */}
      <CctvTilesRow hazard={hazardMode} highlightId={selectedCameraId} />

      {/* ── 4. Pipeline strip ── */}
      <ResponseCycleBar counts={responseCycle} active={cycleStage} onSelect={setCycleStage} />

      {/* ── 5. 6 KPI tiles from coreTiles ── */}
      {coreTiles?.data && coreTiles.data.length > 0 && (
        <CoreTileRow tiles={coreTiles.data} />
      )}

      {/* Forward-looking tiles (seismic): what may happen next, from compoundRisk.ts — click for the numbers behind them. */}
      {hazardMode === 'seismic' && (hazardTiles?.data?.tiles ?? []).some((t) => t.id === 'aftershock_outlook' || t.id === 'quake_rain_slope') && (
        <CoreTileRow className="forecast-row" tiles={(hazardTiles?.data?.tiles ?? []).filter((t) => t.id === 'aftershock_outlook' || t.id === 'quake_rain_slope')} />
      )}

      {/* ── 6+7. Outlook + Advisories side by side ── */}
      <div className="sa-outlook-grid">
        <OutlookCard hazard={hazardMode} />
        <AdvisoriesAccordion hazard={hazardMode} defaultOpen={true} />
      </div>
    </div>
  );
}
