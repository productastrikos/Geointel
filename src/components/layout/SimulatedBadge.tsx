import { FlaskConical } from 'lucide-react';

export function SimulatedBadge() {
  return (
    <span className="sim-badge" title="All figures on this screen are simulated for demonstration">
      <FlaskConical size={11} /> Simulated data
    </span>
  );
}
