import { X, Locate } from 'lucide-react';
import type { MovingAsset } from '@shared';
import { MOVER_LABEL, MOVER_SYMBOL, type MoverKind } from './moverVisuals';

/** The one selected-asset card the Stage-3 spec asks for, replacing any stacked per-marker popups —
 * shown over the map when a moving asset marker is clicked. */
export function SelectedAssetCard({
  asset, following, onToggleFollow, onClose,
}: {
  asset: MovingAsset; following: boolean; onToggleFollow: () => void; onClose: () => void;
}) {
  const kind = asset.kind as MoverKind;
  return (
    <div className="map-float map-selected-asset">
      <div className="map-selected-asset-head">
        <span className="map-selected-asset-glyph">{MOVER_SYMBOL[kind]}</span>
        <div>
          <div className="map-selected-asset-name">{asset.name}</div>
          <div className="map-selected-asset-kind">
            {MOVER_LABEL[kind]} · {asset.legLabel ?? (asset.stalled ? 'Halted' : 'En route')}
            {asset.etaMinutes !== undefined && !asset.stalled && ` · ETA ${asset.etaMinutes} min`}
          </div>
        </div>
        <button type="button" className="icon-btn sm" aria-label="Close" onClick={onClose}><X size={14} /></button>
      </div>
      <button type="button" className={`app-control-btn btn-sm ${following ? 'is-active' : ''}`} onClick={onToggleFollow}>
        <Locate size={13} /> {following ? 'Following' : 'Follow'}
      </button>
    </div>
  );
}
