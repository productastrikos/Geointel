import { useEffect, useRef, useState } from 'react';
import { Marker, Polyline, Tooltip } from 'react-leaflet';
import { interpolatePath } from '@simulation';
import type { LatLng } from '@shared';
import {
  type MoverKind, MOVER_LABEL, VISUAL_PROGRESS_PER_SECOND, bearingDeg, etaLabel, moverIcon, pathLengthKm,
} from './moverVisuals';
import { setMoverPos } from './moverPositions';

const TRAIL_LENGTH = 10;
const TRAIL_SAMPLE_MS = 450;

export function MovingMarker({
  id, path, name, kind, color, selected, onSelect,
}: {
  id: string; path: LatLng[]; name: string; kind: MoverKind; color: string; selected?: boolean; onSelect?: (id: string) => void;
}) {
  const [t, setT] = useState(() => Math.random());
  const [heading, setHeading] = useState(0);
  const [trail, setTrail] = useState<LatLng[]>([]);
  const lastSampleRef = useRef(0);
  const dirRef = useRef(1);

  // Visual-only glide along the asset's fixed route — purely cosmetic, decoupled from the real
  // per-tick simulation rate (simulation/rules.ts) so motion reads clearly within a short glance,
  // rather than the true ~0.15%-of-path-per-4s server rate, which is imperceptible at this zoom.
  useEffect(() => {
    let raf: number;
    let prevTs: number | null = null;
    let currentT = t;
    let prevPos: LatLng = interpolatePath(path, currentT);
    const step = (ts: number) => {
      const dt = prevTs === null ? 0 : (ts - prevTs) / 1000;
      prevTs = ts;
      let next = currentT + dirRef.current * VISUAL_PROGRESS_PER_SECOND * dt;
      if (next >= 1) { next = 1; dirRef.current = -1; }
      if (next <= 0) { next = 0; dirRef.current = 1; }
      currentT = next;
      const pos = interpolatePath(path, next);
      if (pos[0] !== prevPos[0] || pos[1] !== prevPos[1]) {
        setHeading(bearingDeg(prevPos, pos) + (dirRef.current < 0 ? 180 : 0));
        prevPos = pos;
      }
      setMoverPos(id, pos);
      setT(next);
      if (ts - lastSampleRef.current > TRAIL_SAMPLE_MS) {
        lastSampleRef.current = ts;
        setTrail((prevTrail) => [...prevTrail, pos].slice(-TRAIL_LENGTH));
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const pos = interpolatePath(path, t);
  const remainingFraction = dirRef.current > 0 ? 1 - t : t;
  const remainingKm = pathLengthKm(path) * remainingFraction;
  const icon = moverIcon(kind, color, heading, !!selected);

  return (
    <>
      {trail.length > 1 && trail.slice(1).map((p, i) => (
        <Polyline
          key={i}
          positions={[trail[i], p] as any}
          pathOptions={{ color, weight: 3, opacity: 0.08 + 0.5 * ((i + 1) / trail.length) }}
        />
      ))}
      <Marker position={pos as any} icon={icon} eventHandlers={{ click: () => onSelect?.(id) }}>
        <Tooltip>{MOVER_LABEL[kind]} · {name} · {etaLabel(kind, remainingKm)}</Tooltip>
      </Marker>
    </>
  );
}
