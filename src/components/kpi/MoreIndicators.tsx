import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export function MoreIndicators({ count, children }: { count: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="more-indicators">
      <summary className="more-indicators-toggle">
        <ChevronDown size={14} />
        More indicators <span className="more-indicators-count">{count}</span>
      </summary>
      <div className="kpi-row" style={{ marginTop: 14 }}>
        {children}
      </div>
    </details>
  );
}
