import { useTokens } from '../../lib/tokens';

/** Resolved map-marker palette — themed, so Leaflet (which cannot read CSS vars) re-colours on theme switch. */
export interface MapTokens {
  success: string; warning: string; danger: string; info: string; accent: string; faint: string; teal: string;
}

export function useMapTokens(theme: string): MapTokens {
  const t = useTokens(theme);
  return {
    success: t['app-success'],
    warning: t['app-warning'],
    danger: t['app-danger'],
    info: t['app-info'],
    accent: t['app-accent'],
    faint: t['app-text-faint'],
    teal: t['app-teal'],
  };
}

export function statusColor(t: MapTokens, status: string): string {
  switch (status.toLowerCase()) {
    case 'open': case 'available': case 'live': return t.success;
    case 'damaged': case 'en-route': return t.warning;
    case 'blocked': case 'under repair': return t.danger;
    case 'offline': return t.faint;
    case 'deployed': return t.info;
    default: return t.accent;
  }
}
