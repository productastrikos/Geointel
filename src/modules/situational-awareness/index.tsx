import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Polyline, Polygon, Circle, CircleMarker, Marker, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import { Globe2, ArrowLeft, Presentation } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel } from '../../components/ui/Primitives';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { CoreTileRow } from '../../components/kpi/CoreTileRow';
import { HazardHeaderCard } from '../../components/kpi/HazardHeaderCard';
import { OverviewAdvisoryPanel } from '../../components/advisory/OverviewAdvisoryPanel';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { AlertsSummaryCard } from '../../components/alerts/AlertsSummaryCard';
import { MapPanel, LegendRow, LayerToggle, QuickZoomBar, type MapBasemap } from '../../components/map/MapPanel';
import { MoversLayer, AssetLayerPanel } from '../../components/map/MoversLayer';
import { SelectedAssetCard } from '../../components/map/SelectedAssetCard';
import { CctvFeedPanel } from '../../components/map/CctvFeedPanel';
import { EventFocusCard } from '../../components/map/EventFocusCard';
import { IndiaOverviewMap, type StateSummary } from '../../components/map/IndiaOverviewMap';
import { NationalSituationSummary } from '../../components/map/NationalSituationSummary';
import { MapIncidentTimeline } from '../../components/map/MapIncidentTimeline';
import { WhatIsHappeningPanel } from '../../components/map/WhatIsHappeningPanel';
import { PhaseBar } from '../../components/map/PhaseBar';
import { ResponseCycleBar, type ResponseCycleStage } from '../../components/map/ResponseCycleBar';
import AdvisoriesList from './advisories';
import { BriefingBar } from '../../components/briefing/BriefingBar';
import { BriefingStepCard } from '../../components/briefing/BriefingStepCard';
import { useScenario, useAllHazardsSummary, useCoreTiles, useHazardTiles, useResponseCycleCounts, type ReplayEvent } from '../../api/queries';
import { hazardLabels } from '../../lib/hazardLabels';
import { getMapRegion } from '../../lib/mapRegions';
import { locateEvent } from '../../lib/eventLocation';
import { buildBriefingSteps } from '../../lib/briefingSteps';
import { useStore } from '../../store/uiStore';
import { useSimIncidents, useSimAssistanceRequests, useSimMovers, useSimAt, useSimTick } from '../../store/simulationStore';
import { useMapTokens, statusColor } from '../../components/map/useMapTokens';
import { fmtSimTime, fmtSimTimeFromTick } from '../../lib/format';
import { fetchDemographicShares, applyDemographicShares, shareForDistrict, type DemographicShare } from '../../lib/demographics';
import type { HazardMode, MovingAsset } from '@shared';

const AP_HAZARDS: HazardMode[] = ['flood', 'landslide', 'seismic'];
const BRIEFING_STEP_MS = 8000;

const MOVING_TONE: Record<string, keyof ReturnType<typeof useMapTokens>> = { team: 'accent', vehicle: 'warning', boat: 'info', helicopter: 'danger' };

// Hazard-specific layer wording (brief §6) — same underlying data/layers, labelled the way a
// non-technical delegate would recognise for that hazard, rather than one generic GIS vocabulary.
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
const INFRA_LABEL: Record<HazardMode, string> = {
  flood: 'Critical infrastructure', cyclone: 'Ports & maritime infrastructure',
  landslide: 'Critical infrastructure', seismic: 'Critical infrastructure',
};
/** Real cataloged Sources-page entries each layer draws from (brief Phase 6: every map layer gets a
 * ⓘ popover that must agree with the Sources page — these names are matched against that same list,
 * never a separate description of the same dataset). */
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
const INCIDENTS_SOURCES = ['NDRF', 'District Disaster Management Authority (DDMA)'];
const VILLAGES_SOURCES = ['District Disaster Management Authority (DDMA)'];
const SHELTERS_SOURCES = ['District Disaster Management Authority (DDMA)', 'State Health Department'];
const ROADS_SOURCES = ['PWD / Border Roads Organisation (BRO)'];
const CCTV_SOURCES = ['CCTV camera network'];
// Clearest default basemap per hazard (brief A2 §3) — Satellite's own labels layer already carries
// place/boundary names (see MapPanel's ESRI_IMAGERY_LABELS), so this is a readability choice, not a
// labels-vs-no-labels one: Terrain's shaded relief is what actually matters for a hazard where slope
// or elevation drives the story (river valleys for flood, hillslope for landslide); Satellite's real
// imagery best shows coastline/ports (cyclone) and the built-up urban fabric relevant to collapsed
// structures (seismic). The viewer's own saved choice (if any) still overrides this on return visits.
const BASEMAP_BY_HAZARD: Record<HazardMode, MapBasemap> = {
  flood: 'terrain', cyclone: 'satellite', landslide: 'terrain', seismic: 'satellite',
};
// Quick-zoom targets (brief A2 §8) — real coordinates taken from each hazard's own fixture data
// (settlement/sensor positions), not invented.
const QUICK_ZOOM_BY_HAZARD: Record<HazardMode, { label: string; pos: [number, number]; zoom: number }[]> = {
  flood: [{ label: 'Pasighat', pos: [28.07, 95.33], zoom: 12 }],
  cyclone: [{ label: 'Dwarka', pos: [22.24, 68.97], zoom: 12 }, { label: 'Porbandar', pos: [21.64, 69.6], zoom: 12 }],
  landslide: [{ label: 'Tawang', pos: [27.59, 91.86], zoom: 12 }, { label: 'NH 13', pos: [27.5, 92.11], zoom: 12 }],
  seismic: [{ label: 'Itanagar–Naharlagun', pos: [27.1, 93.68], zoom: 12 }],
};

// A camera glyph, not a plain dot (brief A2 §2) — colour still carries online/offline the same way
// every other status marker on this map does, so the legend stays consistent.
const cctvIconCache = new Map<string, L.DivIcon>();
function cctvIcon(online: boolean): L.DivIcon {
  const key = online ? 'on' : 'off';
  let icon = cctvIconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: 'map-cctv-marker-icon', html: `<div class="map-cctv-marker-glyph ${online ? 'is-online' : 'is-offline'}">📷</div>`,
      iconSize: [24, 24], iconAnchor: [12, 12],
    });
    cctvIconCache.set(key, icon);
  }
  return icon;
}


export default function SituationalAwareness() {
  const { section } = useParams<{ section: string }>();
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const liveIncidents = useSimIncidents(hazardMode);
  const liveAssistanceRequests = useSimAssistanceRequests(hazardMode);
  const openIncident = useStore((s) => s.openIncident);
  const openAreaBrief = useStore((s) => s.openAreaBrief);
  const openTile = useStore((s) => s.openTile);
  const timelineHour = useStore((s) => s.timelineHour);
  const setTimelineHour = useStore((s) => s.setTimelineHour);
  const region = getMapRegion(hazardMode);
  const setHazardMode = useStore((s) => s.setHazardMode);
  const allHazards = useAllHazardsSummary();
  const coreTiles = useCoreTiles(hazardMode);
  const hazardTiles = useHazardTiles(hazardMode);

  // Default layers per the hardening pass: incidents/requests, affected settlements, hospitals &
  // evacuation centres, road status and the hazard footprint are all ON by default — a first-time
  // viewer needs to see the response, not an empty map. Sensors, infra/ports and CCTV stay a
  // deliberate opt-in (raw sensor feeds and camera/port detail are secondary to the response picture).
  const DEFAULT_LAYERS = {
    footprint: true, incidents: true, villages: true,
    sensors: false, shelters: true, roads: true, infra: false, cctv: false, demographics: false,
    emergencyCalls: false,
  };
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  // Phase 3 sub-item 4: per-district women/children/elderly/pregnant/disability breakdown, applied
  // to live engine population counts at display time only. Null until a real data file is placed
  // at data/raw/demographics/ and processed — see that directory's README. No network error is
  // surfaced to the user for a missing file; fetchDemographicShares() fails open to null.
  const [demographicShares, setDemographicShares] = useState<Map<string, DemographicShare> | null>(null);
  useEffect(() => { fetchDemographicShares().then(setDemographicShares); }, []);
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  // Every asset-type layer visible by default — this is the one map whose whole point is showing
  // rescue/relief activity, so movers start on rather than behind an extra opt-in click.
  const [visibleMoverKinds, setVisibleMoverKinds] = useState<Set<MovingAsset['kind']>>(
    () => new Set<MovingAsset['kind']>(['helicopter', 'boat', 'vehicle', 'team']),
  );
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [followingId, setFollowingId] = useState<string | null>(null);
  const [mapView, setMapView] = useState<'state' | 'india'>('state');
  // The live, engine-computed mover stream (position/destination/leg/ETA recomputed every tick on
  // the server) — falls back to the REST scenario snapshot only until the first WS message arrives.
  const liveMovers = useSimMovers(hazardMode);
  const movers = liveMovers.length > 0 ? liveMovers : scenario.movingAssets;
  const selectedAsset = movers.find((m) => m.id === selectedAssetId) ?? null;
  const followedAsset = movers.find((m) => m.id === followingId);
  // Real engine joins for the asset detail card (brief §1) — never a second, invented data source.
  const selectedAssetRecord = selectedAsset ? scenario.assets.find((a) => a.moverId === selectedAsset.id) : undefined;
  const selectedAssetRequest = selectedAsset ? liveAssistanceRequests.find((r) => r.moverId === selectedAsset.id) : undefined;
  const liveAt = useSimAt(hazardMode);
  // "Restart at Peak response" (and jumping to an earlier phase) snaps the engine's tick backward —
  // a real re-run of the scenario, so the map's layer toggles should snap back to their defaults
  // with it, rather than carrying over whatever a presenter had opened/closed in the prior run.
  // A small backward step doesn't count (ordinary tick jitter never happens, but stay conservative).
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

  // The incident timeline's selection (brief §9 follow-up: pan/zoom/highlight the map to a chosen
  // event, with a "Return to live" way back). `null` means live — the map stays on its normal
  // scenario view and the strip follows the most recent event. Reset on hazard switch so a stale
  // event from the previous hazard's scenario never drives this one's map.
  const [focusedEvent, setFocusedEvent] = useState<ReplayEvent | null>(null);
  useEffect(() => { setFocusedEvent(null); setSelectedCameraId(null); }, [hazardMode, mapView]);
  const mapTarget = focusedEvent ? locateEvent(focusedEvent, scenario) : null;

  // Every village/shelter/road/infra marker opens the one real tile that already covers it (brief
  // §8: "every map object opens a popup with a link to its drilldown") — found by id from this
  // hazard's own live tiles rather than a hardcoded kind, since which drilldown exists (e.g.
  // "villages_awaiting_rescue" vs "coastal_villages_awaiting_rescue", or roads' three different
  // hazard-specific kinds) varies by hazard.
  const allTiles = [...(coreTiles?.data ?? []), ...(hazardTiles?.data?.tiles ?? [])];
  const findTile = (ids: string[]) => allTiles.find((t) => ids.includes(t.id));
  const infraTile = findTile(['infrastructure_lifelines', 'medical_capacity']);
  const openMapTile = (tile?: { drillDownKind: string; label: string }) => {
    if (tile) openTile({ kind: tile.drillDownKind, label: tile.label });
  };

  const visibleTimeline = scenario.timeline.filter((e) => e.hour <= timelineHour);
  const [incidentFilter, setIncidentFilter] = useState<'all' | 'open' | 'closed'>('all');
  const liveIncidentStatusById = new Map(liveIncidents.map((i) => [i.id, i.status]));
  const filteredIncidents = scenario.incidents.filter(
    (i) => incidentFilter === 'all' || liveIncidentStatusById.get(i.id) === incidentFilter,
  );
  const emergencyCalls = scenario.emergencyCalls ?? [];
  const { data: responseCycle } = useResponseCycleCounts(hazardMode);
  const [cycleStage, setCycleStage] = useState<ResponseCycleStage | null>(null);
  // Same mapping as simulation/areaBrief.ts's responseCycleCounts: survey/locate both read "no
  // request raised yet" (the data model has no finer distinction); decide/dispatch/shelter+sustain/
  // review read the matching real AssistanceRequestStatus values.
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

  function openState(hazard: HazardMode) {
    setHazardMode(hazard);
    setMapView('state');
  }

  // The India overview's two state markers each show one representative scenario's own figures
  // (never a sum across hazards for the same state — flood/landslide/seismic are alternate scenarios
  // for Arunachal Pradesh, not three simultaneous real disasters, so adding their numbers together
  // would overstate what's happening). Arunachal Pradesh shows whichever of its own three hazards is
  // currently selected app-wide, defaulting to flood; Gujarat only ever has cyclone.
  const apHazard = AP_HAZARDS.includes(hazardMode) ? hazardMode : 'flood';
  const apData = allHazards.find((s) => s.hazard === apHazard)?.data;
  const gjData = allHazards.find((s) => s.hazard === 'cyclone')?.data;
  // Total Affected Population was removed from the active KPI catalog (KPI rebuild Stage 1) — this
  // figure now sums real district population-affected state directly instead of a since-removed KPI.
  const arunachalSummary: StateSummary = {
    name: 'Arunachal Pradesh', centroid: [27.85, 94.5], defaultHazard: apHazard,
    incidentCount: apData?.liveIncidents?.filter((i) => i.status === 'open').length ?? 0,
    peopleAffected: apData?.districts.reduce((s, d) => s + d.populationAffected, 0) ?? 0,
  };
  const gujaratSummary: StateSummary = {
    name: 'Gujarat', centroid: [22.6, 71.4], defaultHazard: 'cyclone',
    incidentCount: gjData?.liveIncidents?.filter((i) => i.status === 'open').length ?? 0,
    peopleAffected: gjData?.districts.reduce((s, d) => s + d.populationAffected, 0) ?? 0,
  };

  // National Situation Briefing (brief §11): a controlled walk-through for senior delegates, driven by
  // the same mapView/hazardMode state everything else on this page already uses — it never autoplays
  // on its own (briefingPlaying starts false every time the briefing is opened; the delegate presses
  // Play) and "Exit" restores exactly the view the delegate was on before starting it.
  const [briefingActive, setBriefingActive] = useState(false);
  const [briefingStep, setBriefingStep] = useState(0);
  const [briefingPlaying, setBriefingPlaying] = useState(false);
  const priorViewRef = useRef<{ mapView: 'state' | 'india'; hazardMode: HazardMode } | null>(null);
  const briefingSteps = buildBriefingSteps(apHazard);
  const currentBriefingStep = briefingSteps[Math.min(briefingStep, briefingSteps.length - 1)];

  function startBriefing() {
    priorViewRef.current = { mapView, hazardMode };
    setBriefingStep(0);
    setBriefingPlaying(false);
    setBriefingActive(true);
  }
  function exitBriefing() {
    setBriefingActive(false);
    setBriefingPlaying(false);
    const prior = priorViewRef.current;
    if (prior) { setMapView(prior.mapView); setHazardMode(prior.hazardMode); }
  }
  function briefingGoTo(i: number) {
    setBriefingPlaying(false);
    setBriefingStep(Math.max(0, Math.min(briefingSteps.length - 1, i)));
  }

  // Apply the current step's map state whenever the briefing is active and the step changes.
  useEffect(() => {
    if (!briefingActive) return;
    setMapView(currentBriefingStep.mapView);
    if (currentBriefingStep.hazard) setHazardMode(currentBriefingStep.hazard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [briefingActive, briefingStep]);

  // Autoplay only once the delegate presses Play, and only ever forward — it pauses itself at the
  // final step rather than looping back to the start unannounced.
  useEffect(() => {
    if (!briefingActive || !briefingPlaying) return;
    if (briefingStep >= briefingSteps.length - 1) { setBriefingPlaying(false); return; }
    const t = setTimeout(() => setBriefingStep((s) => Math.min(briefingSteps.length - 1, s + 1)), BRIEFING_STEP_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [briefingActive, briefingPlaying, briefingStep]);

  return (
    <div className="page">
      <PageHeader
        title="Situational Awareness Command Center"
        subtitle={<>What you are looking at: the live map and headline numbers for {scenario.title} · {hazardLabels[hazardMode]} scenario · {scenario.region}</>}
        actions={<SourcePopover sourceNames={['NDRF', 'District Disaster Management Authority (DDMA)', 'NDMA SACHET']} label="Situational Awareness" />}
      />

      <AttentionBanner />
      <OverviewAdvisoryPanel />

      {section === 'advisories' ? (
        <AdvisoriesList />
      ) : section === 'incidents' ? (
        <>
          <Panel
            title="Incident feed" eyebrow="Field reports" flush
            actions={(
              <div style={{ display: 'flex', gap: 6 }}>
                {(['all', 'open', 'closed'] as const).map((f) => (
                  <button
                    key={f} type="button"
                    className={`app-control-btn btn-sm ${incidentFilter === f ? 'is-active' : ''}`}
                    onClick={() => setIncidentFilter(f)}
                  >
                    {f === 'all' ? 'All' : f === 'open' ? 'Active' : 'Resolved'}
                  </button>
                ))}
              </div>
            )}
          >
            <ul className="list-plain">
              {filteredIncidents.length === 0 && (
                <li style={{ padding: '10px 14px' }}><span className="kpi-note">No incidents match this filter.</span></li>
              )}
              {filteredIncidents.map((i) => (
                <li key={i.id} style={{ padding: '10px 14px' }}>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>{i.location}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--app-text-muted)' }}>{i.text}</div>
                  <div style={{ fontSize: 10, color: 'var(--app-text-faint)', marginTop: 2 }}>{new Date(i.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Emergency call log" eyebrow="Call-by-call record — same records behind the Emergency Calls tile and map layer" flush>
            {emergencyCalls.length === 0 ? (
              <p className="kpi-note panel-pad">No calls logged yet.</p>
            ) : (
              <table className="app-table">
                <thead>
                  <tr><th>Time</th><th>Area</th><th>Category</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {[...emergencyCalls].sort((a, b) => b.receivedAtTick - a.receivedAtTick).slice(0, 50).map((c) => (
                    <tr key={c.id}>
                      <td>{fmtSimTimeFromTick(c.receivedAtTick)}</td>
                      <td>{c.area}</td>
                      <td style={{ textTransform: 'capitalize' }}>{c.type.replace('_', ' ')}</td>
                      <td>{c.answered ? 'Answered' : 'Unanswered'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="kpi-note panel-pad" style={{ paddingTop: 0 }}>
              Showing the {Math.min(50, emergencyCalls.length)} most recent of {emergencyCalls.length} currently-tracked calls ({(scenario.emergencyCallsTotal ?? 0).toLocaleString('en-IN')} received since scenario start). No agency is assigned to an individual call in this engine — only the incidents/requests a call may lead to are routed to an agency; see Inter-agency for those.
            </p>
          </Panel>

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
        </>
      ) : (
        <>
      {hazardTiles?.data?.header && <HazardHeaderCard header={hazardTiles.data.header} />}
      <CoreTileRow tiles={coreTiles?.data ?? []} />
      {hazardTiles?.data?.tiles && hazardTiles.data.tiles.length > 0 && <CoreTileRow tiles={hazardTiles.data.tiles} />}

      <NationalSituationSummary allHazards={allHazards} activeHazard={hazardMode} onSelectHazard={openState} />

      <Panel
        title="Situational map"
        eyebrow={mapView === 'india' ? 'National overview — click a state to open its scenario' : undefined}
        flush
        actions={
          briefingActive ? (
            <span className="status-chip status-chip-neutral">Briefing in progress — use the controls below the map</span>
          ) : mapView === 'india' ? (
            <>
              <button type="button" className="app-control-btn btn-sm" onClick={startBriefing}>
                <Presentation size={13} /> National Situation Briefing
              </button>
              <button type="button" className="app-control-btn btn-sm" onClick={() => setMapView('state')}>
                <ArrowLeft size={13} /> Back to {hazardLabels[hazardMode]} view
              </button>
            </>
          ) : (
            <>
              <button type="button" className="app-control-btn btn-sm" onClick={startBriefing}>
                <Presentation size={13} /> National Situation Briefing
              </button>
              <button type="button" className="app-control-btn btn-sm" onClick={() => setMapView('india')}>
                <Globe2 size={13} /> National overview
              </button>
              <LayerToggle checked={layers.footprint} onChange={(v) => setLayers((l) => ({ ...l, footprint: v }))} label={FOOTPRINT_LABEL[hazardMode]} sourceNames={FOOTPRINT_SOURCES[hazardMode]} />
              <LayerToggle checked={layers.incidents} onChange={(v) => setLayers((l) => ({ ...l, incidents: v }))} label="Incidents & requests" sourceNames={INCIDENTS_SOURCES} />
              <LayerToggle checked={layers.villages} onChange={(v) => setLayers((l) => ({ ...l, villages: v }))} label={VILLAGES_LABEL[hazardMode]} sourceNames={VILLAGES_SOURCES} />
              <LayerToggle checked={layers.shelters} onChange={(v) => setLayers((l) => ({ ...l, shelters: v }))} label="Hospitals & evacuation centres" sourceNames={SHELTERS_SOURCES} />
              <LayerToggle checked={layers.sensors} onChange={(v) => setLayers((l) => ({ ...l, sensors: v }))} label={SENSOR_LABEL[hazardMode]} sourceNames={SENSOR_SOURCES[hazardMode]} />
              <LayerToggle checked={layers.roads} onChange={(v) => setLayers((l) => ({ ...l, roads: v }))} label={ROADS_LABEL[hazardMode]} sourceNames={ROADS_SOURCES} />
              <LayerToggle checked={layers.infra} onChange={(v) => setLayers((l) => ({ ...l, infra: v }))} label={INFRA_LABEL[hazardMode]} sourceNames={['India Disaster Resource Network (IDRN)']} />
              <LayerToggle checked={layers.cctv} onChange={(v) => setLayers((l) => ({ ...l, cctv: v }))} label={`CCTV cameras (${scenario.sensors.filter((s) => s.kind === 'cctv').length})`} sourceNames={CCTV_SOURCES} />
              <LayerToggle checked={layers.demographics} onChange={(v) => setLayers((l) => ({ ...l, demographics: v }))} label="Demographics" sourceNames={['Census of India 2011']} />
              <LayerToggle checked={layers.emergencyCalls} onChange={(v) => setLayers((l) => ({ ...l, emergencyCalls: v }))} label={`Emergency calls (${emergencyCalls.length} tracked)`} sourceNames={['NDMA SACHET']} />
            </>
          )
        }
      >
        {mapView === 'india' ? (
          <IndiaOverviewMap
            arunachalSummary={arunachalSummary} gujaratSummary={gujaratSummary} onSelectState={openState}
            overlay={briefingActive && <BriefingStepCard title={currentBriefingStep.title} summary={currentBriefingStep.summary} onClose={exitBriefing} />}
          />
        ) : (
        <MapPanel
          center={mapTarget ? mapTarget.pos : scenario.center}
          zoom={mapTarget ? 13 : scenario.zoom}
          bounds={region.bounds}
          minZoom={region.minZoom}
          fitTargets={fitTargets}
          height={540}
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
              {briefingActive && (
                <BriefingStepCard
                  title={currentBriefingStep.title} summary={currentBriefingStep.summary}
                  liveIncidents={liveIncidents} liveAssistanceRequests={liveAssistanceRequests}
                  onClose={exitBriefing}
                />
              )}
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
              {layers.cctv && <LegendRow color={mt.success} label="CCTV camera (online / offline)" shape="dot" />}
              {layers.demographics && (
                <LegendRow
                  color={mt.accent}
                  label={demographicShares ? 'Demographics (district breakdown, click for detail)' : 'Demographics — no data loaded (see data/raw/demographics/README.md)'}
                  shape="dot"
                />
              )}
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
            <Marker
              key={s.id} position={s.pos as any} icon={cctvIcon(s.status === 'live')}
              eventHandlers={{ click: () => setSelectedCameraId(s.id) }}
            >
              <Tooltip>{s.name} — {s.status === 'live' ? 'Online' : 'Offline'} · click for feed</Tooltip>
            </Marker>
          ))}

          {scenario.settlements.filter((s) => s.kind === 'village' || s.kind === 'town').map((s) => (
            layers.villages && (
              <CircleMarker
                key={s.id} center={s.pos as any} radius={s.kind === 'town' ? 7 : 4} pathOptions={{ color: mt.accent, fillColor: mt.accent, fillOpacity: 0.8, weight: 1 }}
                eventHandlers={{ click: () => openAreaBrief('village', s.id) }}
              >
                <Tooltip>{s.name} {s.population ? `· pop. ${s.population.toLocaleString('en-IN')}` : ''} · click for brief</Tooltip>
              </CircleMarker>
            )
          ))}
          {scenario.settlements.filter((s) => s.kind === 'hospital' || s.kind === 'shelter' || s.kind === 'school-shelter').map((s) => (
            layers.shelters && (
              <CircleMarker
                key={s.id} center={s.pos as any} radius={5}
                pathOptions={{ color: s.kind === 'hospital' ? mt.danger : mt.success, fillColor: s.kind === 'hospital' ? mt.danger : mt.success, fillOpacity: 0.85, weight: 1 }}
                eventHandlers={{ click: () => openAreaBrief(s.kind === 'hospital' ? 'hospital' : 'camp', s.id) }}
              >
                <Tooltip>{s.name} {s.occupancy !== undefined ? `· ${s.occupancy}% occupied` : ''} · click for brief</Tooltip>
              </CircleMarker>
            )
          ))}

          {layers.roads && scenario.roads.map((r) => (
            <Polyline
              key={r.id} positions={r.path as any} pathOptions={{ color: statusColor(mt, r.status), weight: r.kind === 'bridge' ? 5 : 3, dashArray: r.status === 'blocked' ? '2 6' : undefined }}
              eventHandlers={{ click: () => openAreaBrief('road', r.id) }}
            >
              <Tooltip>{r.name} — {r.status} · click for brief</Tooltip>
            </Polyline>
          ))}

          {layers.infra && scenario.infraPoints.map((p) => (
            <CircleMarker
              key={p.id} center={p.pos as any} radius={6} pathOptions={{ color: statusColor(mt, p.status), fillColor: statusColor(mt, p.status), fillOpacity: 0.9, weight: 2 }}
              eventHandlers={infraTile ? { click: () => openMapTile(infraTile) } : undefined}
            >
              <Tooltip>{p.name} ({p.kind}) — {p.status}{infraTile ? ' · click for details' : ''}</Tooltip>
            </CircleMarker>
          ))}

          {layers.demographics && scenario.districts.map((d) => {
            const share = shareForDistrict(demographicShares, d.name);
            const b = applyDemographicShares(d.populationAffected, share);
            return (
              <CircleMarker
                key={`demo-${d.name}`} center={d.center as any} radius={8}
                pathOptions={{ color: mt.accent, fillColor: mt.accent, fillOpacity: 0.25, weight: 1, dashArray: demographicShares ? undefined : '2 4' }}
              >
                <Tooltip>
                  {demographicShares ? (
                    <>
                      {d.name}: women {b.women.toLocaleString('en-IN')} · children 0-4 {b.children0to4.toLocaleString('en-IN')} ·
                      5-14 {b.children5to14.toLocaleString('en-IN')} · elderly 60+ {b.elderly60Plus.toLocaleString('en-IN')} ·
                      pregnant {b.pregnantWomen.toLocaleString('en-IN')}{b.isEstimate.pregnantWomen ? ' (estimate)' : ''} ·
                      persons with disabilities {b.personsWithDisabilities.toLocaleString('en-IN')}{b.isEstimate.personsWithDisabilities ? ' (estimate)' : ''}
                    </>
                  ) : (
                    <>Demographic breakdown not available for {d.name} — add district-level data to data/raw/demographics/ to enable this layer (see its README).</>
                  )}
                </Tooltip>
              </CircleMarker>
            );
          })}

          {layers.emergencyCalls && (() => {
            // Density by area (the call's own reported place, already a real field — finer-grained
            // and more honest than inventing a nearest-district join the data model doesn't carry).
            const byArea = new Map<string, typeof emergencyCalls>();
            for (const c of emergencyCalls) byArea.set(c.area, [...(byArea.get(c.area) ?? []), c]);
            return [...byArea.entries()].map(([area, calls]) => {
              const unanswered = calls.filter((c) => !c.answered);
              // 1 tick = 1 real second (same scale `istAt` and every other "received at"/"requested
              // at" timestamp in this app already use) — minutes waiting = ticks elapsed / 60.
              const oldestMin = unanswered.length > 0
                ? Math.round(Math.max(...unanswered.map((c) => (tick - c.receivedAtTick) / 60)))
                : 0;
              const byType = new Map<string, number>();
              for (const c of calls) byType.set(c.type, (byType.get(c.type) ?? 0) + 1);
              return (
                <CircleMarker
                  key={`calls-${area}`} center={calls[0].pos as any}
                  radius={Math.min(18, 5 + calls.length * 1.5)}
                  pathOptions={{ color: mt.warning, fillColor: mt.warning, fillOpacity: unanswered.length > 0 ? 0.45 : 0.2, weight: 1 }}
                >
                  <Tooltip>
                    {area}: {calls.length} call{calls.length === 1 ? '' : 's'} · {unanswered.length} unanswered
                    {unanswered.length > 0 && ` · oldest waiting ${Math.round(oldestMin)} min`} ·{' '}
                    {[...byType.entries()].map(([t, n]) => `${t.replace('_', ' ')} ${n}`).join(', ')}
                  </Tooltip>
                </CircleMarker>
              );
            });
          })()}

          <MoversLayer
            movers={movers}
            colorFor={(m) => mt[MOVING_TONE[m.kind] ?? 'accent']}
            visibleKinds={visibleMoverKinds}
            selectedId={selectedAssetId}
            onOpen={setSelectedAssetId}
          />
          <AssetLayerPanel
            movers={movers}
            ndrfCount={scenario.ndrfTeams.length}
            visibleKinds={visibleMoverKinds}
            onToggleKind={toggleMoverKind}
            followed={followedAsset}
            onStopFollow={() => setFollowingId(null)}
          />
          {mapTarget && (
            <CircleMarker
              center={mapTarget.pos as any} radius={16}
              pathOptions={{ color: mt.accent, weight: 2, fillColor: mt.accent, fillOpacity: 0.12, className: 'map-event-pulse' }}
            />
          )}
          {layers.incidents && liveIncidents.filter((inc) => !stageIncidentIds || stageIncidentIds.has(inc.id)).map((inc) => {
            const color = inc.status === 'closed' ? mt.faint : inc.severity === 'critical' ? mt.danger : inc.severity === 'high' ? mt.warning : mt.info;
            const activeRequests = liveAssistanceRequests.filter((r) => r.incidentId === inc.id && r.status !== 'rejected' && r.status !== 'unavailable');
            return (
              <CircleMarker
                key={inc.id} center={inc.location.pos as any} radius={inc.status === 'closed' ? 6 : 9}
                pathOptions={{ color, fillColor: color, fillOpacity: inc.status === 'closed' ? 0.4 : 0.85, weight: 2 }}
                eventHandlers={{ click: () => openIncident(inc.id) }}
              >
                <Tooltip>
                  <strong>{inc.typeLabel}</strong> — {inc.status === 'closed' ? 'Resolved' : 'Active'}{activeRequests.length > 0 ? ` · ${activeRequests.length} assistance request${activeRequests.length > 1 ? 's' : ''} in progress` : ''}
                  <br /><span style={{ opacity: 0.65 }}>{inc.location.placeName} · click for full details</span>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapPanel>
        )}
      </Panel>
      {briefingActive && (
        <BriefingBar
          stepIndex={briefingStep} stepCount={briefingSteps.length} title={currentBriefingStep.title}
          isPlaying={briefingPlaying}
          onPrev={() => briefingGoTo(briefingStep - 1)}
          onNext={() => briefingGoTo(briefingStep + 1)}
          onTogglePlay={() => setBriefingPlaying((p) => !p)}
          onExit={exitBriefing}
        />
      )}
      {mapView === 'state' && !briefingActive && (
        <ResponseCycleBar counts={responseCycle} active={cycleStage} onSelect={setCycleStage} />
      )}
      {mapView === 'state' && !briefingActive && <PhaseBar hazard={hazardMode} tick={tick} />}
      {mapView === 'state' && !briefingActive && (
        <MapIncidentTimeline hazard={hazardMode} focusedEvent={focusedEvent} onFocusEvent={setFocusedEvent} />
      )}
      {mapView === 'state' && !briefingActive && (
        <WhatIsHappeningPanel hazard={hazardMode} onFocusEvent={setFocusedEvent} />
      )}

      <Panel title="Alerts" eyebrow="Rule-generated, live — click one for the full drill-down" flush>
        <AlertsSummaryCard />
      </Panel>
        </>
      )}
    </div>
  );
}
