import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet.heat';
import type { LatLng } from '@shared';

export interface HeatPoint {
  pos: LatLng;
  weight: number; // 0..1
}

/**
 * Real Leaflet heat layer (leaflet.heat) built from relief-gap weight points
 * fetched from GET /relief/gaps — replaces the earlier colour-graded table
 * placeholder with an actual geospatial heatmap.
 */
export function HeatLayer({ points, theme }: { points: HeatPoint[]; theme: string }) {
  const map = useMap();

  useEffect(() => {
    if (points.length === 0) return;
    const gradient = theme === 'dark'
      ? { 0.2: '#2F6FD6', 0.4: '#4FA8E8', 0.6: '#E8B84F', 0.8: '#E88A4F', 1.0: '#D64F4F' }
      : { 0.2: '#3C6FD1', 0.4: '#4FA8E8', 0.6: '#D1A13C', 0.8: '#D17A3C', 1.0: '#C43C3C' };

    const layer = (L as any).heatLayer(
      points.map((p) => [p.pos[0], p.pos[1], Math.max(0.15, p.weight)]),
      { radius: 34, blur: 24, maxZoom: 12, minOpacity: 0.35, gradient },
    );
    layer.addTo(map);
    return () => { map.removeLayer(layer); };
  }, [map, points, theme]);

  return null;
}
