import { useState } from 'react';
import { X, Video, VideoOff } from 'lucide-react';
import type { Sensor, HazardMode } from '@shared';

/** Where a supplied exercise clip for a given camera would live — the operator drops files in here
 * named by the camera's own id; nothing here fabricates a clip (brief §5: "I will supply clips"). */
function clipUrl(hazard: HazardMode, clipNumber: number): string {
  return `/cctv/${hazard}/cam${clipNumber}.mp4`;
}

/**
 * The CCTV feed drill-down opened by clicking a camera marker — real camera id/location/status from
 * the engine's own `Sensor` (`kind: 'cctv'`) record, never invented. Plays a supplied clip from
 * `public/cctv/<hazard>/<cameraId>.mp4` if one exists; otherwise states plainly that this is an
 * integration point for a real feed, rather than faking a live picture (brief §5).
 */
export function CctvFeedPanel({
  hazard, camera, clipNumber, lastFrameAt, owningAgency, onClose,
}: {
  hazard: HazardMode; camera: Sensor; clipNumber: number; lastFrameAt: string; owningAgency?: string; onClose: () => void;
}) {
  const [clipMissing, setClipMissing] = useState(false);
  const online = camera.status === 'live';

  return (
    <div className="map-float map-cctv-panel">
      <div className="map-selected-asset-head">
        {online ? <Video size={18} /> : <VideoOff size={18} />}
        <div>
          <div className="map-selected-asset-name">{camera.name}</div>
          <div className="map-selected-asset-kind">CCTV · {online ? 'Online' : 'Offline'}</div>
        </div>
        <button type="button" className="icon-btn sm" aria-label="Close" onClick={onClose}><X size={14} /></button>
      </div>

      <div className="map-cctv-video-wrap">
        {!clipMissing ? (
          <video
            className="map-cctv-video" src={clipUrl(hazard, clipNumber)} autoPlay controls muted loop playsInline
            onError={() => setClipMissing(true)}
          />
        ) : (
          <div className="map-cctv-no-feed">Feed not connected: integration point for the platform&apos;s HLS/RTSP stream.</div>
        )}
        {!clipMissing && (
          <div className="map-cctv-overlay">
            <span>{camera.simulated ? 'Simulated feed' : 'Archive footage'} · {camera.name}</span>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <span>{lastFrameAt}</span>
              {camera.credit && <span style={{ fontSize: 9, opacity: 0.75 }}>{camera.credit}</span>}
            </div>
          </div>
        )}
      </div>

      <div className="map-selected-asset-fields">
        <div className="map-selected-asset-field"><span>Location</span><strong>{camera.name}</strong></div>
        <div className="map-selected-asset-field"><span>Status</span><strong>{online ? 'Online' : 'Offline'}</strong></div>
        {(owningAgency ?? camera.credit) && <div className="map-selected-asset-field"><span>Credit</span><strong>{owningAgency ?? camera.credit}</strong></div>}
        <div className="map-selected-asset-field"><span>Last frame</span><strong>{lastFrameAt}</strong></div>
        {camera.simulated && <div className="map-selected-asset-field"><span>Note</span><strong style={{ color: 'var(--app-warning)' }}>Simulated feed</strong></div>}
      </div>
    </div>
  );
}
