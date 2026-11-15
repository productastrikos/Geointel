import { Link } from 'react-router-dom';
import { X, Locate } from 'lucide-react';
import type { MovingAsset, Asset, AssistanceRequest, ScenarioData } from '@shared';
import { MOVER_LABEL, MOVER_SYMBOL, moverStatusLine, nearestNamedPlace, type MoverKind } from './moverVisuals';

/** Every field here comes straight off the engine's own entities — the mover itself, the matching
 * `Asset` record (joined by `Asset.moverId === mover.id`), and the live `AssistanceRequest` this
 * mover is fulfilling, if any (joined by `AssistanceRequest.moverId`). Nothing on this card is
 * invented client-side (brief: "if a field isn't in the engine, show nothing for it"); fields this
 * data model genuinely doesn't track (crew size, instantaneous speed) are simply omitted rather than
 * faked. Origin/destination are raw engine coordinates with no named place of their own, so they're
 * shown as "near <nearest settlement/infra point>" when one is close enough to be honest, falling
 * back to the coordinates themselves otherwise — see `nearestNamedPlace`. */
export function SelectedAssetCard({
  asset, assetRecord, linkedRequest, lastUpdateAt, following, onToggleFollow, onClose, scenario,
}: {
  asset: MovingAsset;
  assetRecord?: Asset;
  linkedRequest?: AssistanceRequest;
  /** The live scenario clock at the moment this card is rendering — movers are recomputed and
   * rebroadcast every tick, so this doubles honestly as "last position update". */
  lastUpdateAt?: string;
  following: boolean; onToggleFollow: () => void; onClose: () => void;
  scenario: Pick<ScenarioData, 'settlements' | 'infraPoints'>;
}) {
  const kind = asset.kind as MoverKind;
  const statusLine = moverStatusLine(asset);
  const originPos = asset.path?.[0];
  const originPlace = originPos ? nearestNamedPlace(originPos, scenario) : null;
  const destPlace = asset.destination ? nearestNamedPlace(asset.destination, scenario) : null;

  return (
    <div className="map-float map-selected-asset">
      <div className="map-selected-asset-head">
        <span className="map-selected-asset-glyph">{MOVER_SYMBOL[kind]}</span>
        <div>
          <div className="map-selected-asset-name">{asset.name}</div>
          <div className="map-selected-asset-kind">{MOVER_LABEL[kind]}{assetRecord?.owner ? ` · ${assetRecord.owner}` : ''}</div>
        </div>
        <button type="button" className="icon-btn sm" aria-label="Close" onClick={onClose}><X size={14} /></button>
      </div>

      <div className="map-selected-asset-fields">
        <div className="map-selected-asset-field"><span>Status</span><strong>{statusLine}</strong></div>
        {assetRecord?.category && <div className="map-selected-asset-field"><span>Type</span><strong>{assetRecord.category}</strong></div>}
        {linkedRequest && (
          <div className="map-selected-asset-field"><span>Tasking</span><strong>{linkedRequest.assistanceTypeLabel} — {linkedRequest.reason}</strong></div>
        )}
        {assetRecord?.custodian && <div className="map-selected-asset-field"><span>Custodian</span><strong>{assetRecord.custodian}</strong></div>}
        {originPos && (
          <div className="map-selected-asset-field">
            <span>Origin</span>
            <strong>{originPlace ? `Near ${originPlace}` : `${originPos[0].toFixed(3)}, ${originPos[1].toFixed(3)}`}</strong>
          </div>
        )}
        {asset.destination && (
          <div className="map-selected-asset-field">
            <span>Destination</span>
            <strong>{destPlace ? `Near ${destPlace}` : `${asset.destination[0].toFixed(3)}, ${asset.destination[1].toFixed(3)}`}</strong>
          </div>
        )}
        {assetRecord?.qty !== undefined && <div className="map-selected-asset-field"><span>Cargo / quantity</span><strong>{assetRecord.qty}</strong></div>}
        {lastUpdateAt && <div className="map-selected-asset-field"><span>Last update</span><strong>{lastUpdateAt}</strong></div>}
        {linkedRequest && <div className="map-selected-asset-field"><span>Linked request</span><strong>{linkedRequest.id}</strong></div>}
      </div>

      <div className="map-selected-asset-actions">
        <button type="button" className={`app-control-btn btn-sm ${following ? 'is-active' : ''}`} onClick={onToggleFollow}>
          <Locate size={13} /> {following ? 'Following · camera locked' : 'Follow'}
        </button>
        {following && (
          <button type="button" className="app-ghost-btn btn-sm" onClick={onToggleFollow}>Stop</button>
        )}
        <Link to="/resources" className="app-ghost-btn btn-sm">Resources & Assets →</Link>
      </div>
    </div>
  );
}
