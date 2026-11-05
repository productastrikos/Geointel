import { Wind, Droplets, Mountain, Activity } from 'lucide-react';
import { useStore, type HazardMode } from '../../store/uiStore';

const OPTIONS: { value: HazardMode; label: string; icon: typeof Wind }[] = [
  { value: 'flood', label: 'Flood', icon: Droplets },
  { value: 'cyclone', label: 'Cyclone', icon: Wind },
  { value: 'landslide', label: 'Landslide', icon: Mountain },
  { value: 'seismic', label: 'Seismic', icon: Activity },
];

export function HazardSwitcher() {
  const hazardMode = useStore((s) => s.hazardMode);
  const setHazardMode = useStore((s) => s.setHazardMode);
  return (
    <div className="hazard-switcher" role="tablist" aria-label="Hazard mode">
      {OPTIONS.map((o) => {
        const Icon = o.icon;
        const active = hazardMode === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={`hazard-btn ${active ? 'is-active' : ''}`}
            onClick={() => setHazardMode(o.value)}
          >
            <Icon size={14} />
            <span className="hz-label">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
