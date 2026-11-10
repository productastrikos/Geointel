import { useRef, type ReactNode } from 'react';
import { GeoJSON, Tooltip, CircleMarker } from 'react-leaflet';
import type { Layer, StyleFunction } from 'leaflet';
import type { FeatureCollection } from 'geojson';
import { MapPanel, LegendRow } from './MapPanel';
import { useMapTokens } from './useMapTokens';
import { useStore } from '../../store/uiStore';
import arunachalGeo from '../../data/geo/arunachal-pradesh.geo.json';
import gujaratGeo from '../../data/geo/gujarat.geo.json';
import type { HazardMode, LatLng } from '@shared';

/** India's own rough extent — loose enough that the whole country (plus a little of its neighbours for
 * context) stays visible, tight enough that the view never drifts out over open ocean or deep into
 * Central Asia. */
const INDIA_BOUNDS: [LatLng, LatLng] = [[6, 66], [37.5, 98]];
const INDIA_CENTER: LatLng = [22.9, 80];
const INDIA_ZOOM = 4.6;

export interface StateSummary {
  name: string;
  centroid: LatLng;
  defaultHazard: HazardMode;
  incidentCount: number;
  peopleAffected: number;
}

/**
 * The India national overview — the map the Situational Awareness page opens into before a state is
 * selected (see `src/modules/situational-awareness/index.tsx`'s `mapView` toggle). Arunachal Pradesh
 * and Gujarat are the only two states this app models in any detail, so they're the only two drawn as
 * real district-boundary GeoJSON (`src/data/geo/*.geo.json`) and highlighted; every other state is left
 * to the basemap's own (English-labelled) borders rather than faked with invented boundary data.
 */
export function IndiaOverviewMap({
  arunachalSummary, gujaratSummary, onSelectState, overlay,
}: {
  arunachalSummary: StateSummary; gujaratSummary: StateSummary; onSelectState: (hazard: HazardMode) => void;
  overlay?: ReactNode;
}) {
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const hoveredRef = useRef<string | null>(null);

  const style: StyleFunction = () => ({
    color: mt.accent, weight: 1.4, fillColor: mt.accent, fillOpacity: 0.22, opacity: 0.85,
  });

  function attachHandlers(stateName: string, hazard: HazardMode, feature: any, layer: Layer) {
    layer.on({
      click: () => onSelectState(hazard),
      mouseover: (e) => { hoveredRef.current = stateName; (e.target as any).setStyle({ fillOpacity: 0.4, weight: 2 }); },
      mouseout: (e) => { hoveredRef.current = null; (e.target as any).setStyle({ fillOpacity: 0.22, weight: 1.4 }); },
    });
    const district = feature?.properties?.district;
    if (district) layer.bindTooltip(`${district}, ${stateName}`, { sticky: true });
  }

  const apFeatures = arunachalGeo as unknown as FeatureCollection;
  const gjFeatures = gujaratGeo as unknown as FeatureCollection;

  return (
    <MapPanel
      center={INDIA_CENTER}
      zoom={INDIA_ZOOM}
      minZoom={4}
      bounds={INDIA_BOUNDS}
      mapKey="india-overview"
      height={540}
      titleText="India — national overview"
      overlay={overlay}
      legend={
        <>
          <LegendRow color={mt.accent} label="Modelled state (click to open)" shape="dot" />
          <LegendRow color={mt.danger} label="Open incidents" shape="dot" />
          <LegendRow color={mt.faint} label="Not modelled in this build" shape="dot" />
        </>
      }
    >
      <GeoJSON
        key="ap-geo"
        data={apFeatures as any}
        style={style}
        onEachFeature={(feature, layer) => attachHandlers('Arunachal Pradesh', arunachalSummary.defaultHazard, feature, layer)}
      />
      <GeoJSON
        key="gj-geo"
        data={gjFeatures as any}
        style={style}
        onEachFeature={(feature, layer) => attachHandlers('Gujarat', gujaratSummary.defaultHazard, feature, layer)}
      />
      {[arunachalSummary, gujaratSummary].map((s) => (
        <CircleMarker
          key={s.name}
          center={s.centroid as any}
          radius={Math.min(16, 7 + s.incidentCount)}
          pathOptions={{ color: mt.danger, fillColor: mt.danger, fillOpacity: 0.85, weight: 2 }}
          eventHandlers={{ click: () => onSelectState(s.defaultHazard) }}
        >
          <Tooltip direction="top" offset={[0, -6]}>
            <strong>{s.name}</strong><br />
            {s.incidentCount} open incident{s.incidentCount === 1 ? '' : 's'} · {s.peopleAffected.toLocaleString('en-IN')} people affected
            <br /><em>Click to open</em>
          </Tooltip>
        </CircleMarker>
      ))}
    </MapPanel>
  );
}
