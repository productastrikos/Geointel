import { create } from 'zustand';
import type { ReactNode } from 'react';
import type { ThemeMode } from '../lib/theme';
import { applyTheme, initTheme } from '../lib/theme';
import type { HazardMode, Tone, KpiStatusValue, ProvenanceType, TrendDirection, KpiDisplayTypeValue, KpiPolarity, AlertSeverityValue } from '@shared';

export type { HazardMode, Tone };

export interface KpiOpen {
  id: string;
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  icon: ReactNode;
  tone?: Tone;
  ai?: boolean;
  filters?: Record<string, string>;
  // Full KPI contract card fields (brief §1) — optional only so existing non-catalog callers still compile.
  status?: KpiStatusValue;
  provenance?: ProvenanceType;
  trendDirection?: TrendDirection;
  trendPct?: number;
  displayType?: KpiDisplayTypeValue;
  insightKind?: string;
  description?: string;
  rawValue?: number;
  target?: number;
  polarity?: KpiPolarity;
  thresholdWarning?: number;
  thresholdCritical?: number;
  comparisonPeriodLabel?: string;
  fmt?: 'count' | 'pct' | 'full';
  sourceEntity?: string;
  sourceDocument?: string;
}

export interface DocSection {
  type: 'kpis' | 'chart' | 'table' | 'ai' | 'text' | 'kv';
  title: string;
  sheetOnly?: boolean;
  include?: boolean;
  data?: any;
}

export interface DocSpec {
  title: string;
  subtitle?: string;
  filters?: Record<string, string>;
  sections: DocSection[];
}

export interface Toast {
  id: string;
  tone: 'success' | 'info' | 'warning' | 'danger';
  title: string;
  body?: string;
}

interface AppState {
  hazardMode: HazardMode;
  setHazardMode: (m: HazardMode) => void;

  theme: ThemeMode;
  toggleTheme: () => void;

  presentationMode: boolean;
  setPresentationMode: (v: boolean) => void;

  timelineHour: number; // -24 .. 72
  setTimelineHour: (h: number) => void;

  kpiOpen: KpiOpen | null;
  openKpi: (k: KpiOpen) => void;
  closeKpi: () => void;

  previewOpen: { title: string; body: ReactNode } | null;
  openPreview: (p: { title: string; body: ReactNode }) => void;
  closePreview: () => void;

  studioOpen: DocSpec | null;
  openStudio: (spec: DocSpec) => void;
  closeStudio: () => void;

  alertOpen: { id: string } | null;
  openAlert: (id: string) => void;
  closeAlert: () => void;

  tileOpen: { kind: string; label: string } | null;
  openTile: (t: { kind: string; label: string }) => void;
  closeTile: () => void;

  incidentOpen: { id: string } | null;
  openIncident: (id: string) => void;
  closeIncident: () => void;

  areaBriefOpen: { entityType: string; entityId: string } | null;
  openAreaBrief: (entityType: string, entityId: string) => void;
  closeAreaBrief: () => void;

  requestFormOpen: { incidentId: string; assistanceType?: string; reason?: string; priority?: AlertSeverityValue } | null;
  openRequestForm: (p: { incidentId: string; assistanceType?: string; reason?: string; priority?: AlertSeverityValue }) => void;
  closeRequestForm: () => void;

  alertsOverviewOpen: boolean;
  openAlertsOverview: () => void;
  closeAlertsOverview: () => void;

  advisoryOpen: boolean;
  toggleAdvisory: () => void;

  toasts: Toast[];
  pushToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;

  presenterMode: boolean;
  setPresenterMode: (v: boolean) => void;
  togglePresenterMode: () => void;
}

/** Presenter mode (brief §8): off by default so a live audience never sees Pause/Freeze/speed/Demo
 * controls or the raw tick counter — only an operator who explicitly opts in (URL `?presenter=1`,
 * Ctrl+Shift+P, remembered per-browser) sees those plus Restart/Jump to phase. */
function readPresenterMode(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get('presenter') === '1') return true;
    return localStorage.getItem('astrikos-presenter') === '1';
  } catch {
    return false;
  }
}

function readHazard(): HazardMode {
  try {
    const saved = localStorage.getItem('astrikos-hazard');
    if (saved === 'cyclone' || saved === 'flood' || saved === 'landslide' || saved === 'seismic') return saved;
  } catch {
    /* ignore */
  }
  return 'cyclone';
}

export const useStore = create<AppState>((set, get) => ({
  hazardMode: readHazard(),
  setHazardMode: (m) => {
    try {
      localStorage.setItem('astrikos-hazard', m);
    } catch {
      /* ignore */
    }
    set({ hazardMode: m, kpiOpen: null, alertOpen: null, incidentOpen: null, tileOpen: null, areaBriefOpen: null });
  },

  theme: initTheme(),
  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    set({ theme: next });
  },

  presentationMode: false,
  setPresentationMode: (v) => set({ presentationMode: v }),

  timelineHour: 0,
  setTimelineHour: (h) => set({ timelineHour: h }),

  kpiOpen: null,
  openKpi: (k) => set({ kpiOpen: k, advisoryOpen: false, alertOpen: null, incidentOpen: null, tileOpen: null, areaBriefOpen: null }),
  closeKpi: () => set({ kpiOpen: null }),

  previewOpen: null,
  openPreview: (p) => set({ previewOpen: p, kpiOpen: null, alertOpen: null, incidentOpen: null, tileOpen: null, areaBriefOpen: null }),
  closePreview: () => set({ previewOpen: null }),

  studioOpen: null,
  openStudio: (spec) => set({ studioOpen: spec }),
  closeStudio: () => set({ studioOpen: null }),

  alertOpen: null,
  openAlert: (id) => set({ alertOpen: { id }, kpiOpen: null, previewOpen: null, advisoryOpen: false, incidentOpen: null, tileOpen: null, areaBriefOpen: null }),
  closeAlert: () => set({ alertOpen: null }),

  tileOpen: null,
  openTile: (t) => set({ tileOpen: t, kpiOpen: null, previewOpen: null, advisoryOpen: false, alertOpen: null, incidentOpen: null, areaBriefOpen: null }),
  closeTile: () => set({ tileOpen: null }),

  incidentOpen: null,
  openIncident: (id) => set({ incidentOpen: { id }, kpiOpen: null, previewOpen: null, advisoryOpen: false, alertOpen: null, tileOpen: null, areaBriefOpen: null }),
  closeIncident: () => set({ incidentOpen: null }),

  areaBriefOpen: null,
  openAreaBrief: (entityType, entityId) => set({ areaBriefOpen: { entityType, entityId }, kpiOpen: null, previewOpen: null, advisoryOpen: false, alertOpen: null, incidentOpen: null, tileOpen: null }),
  closeAreaBrief: () => set({ areaBriefOpen: null }),

  requestFormOpen: null,
  openRequestForm: (p) => set({ requestFormOpen: p }),
  closeRequestForm: () => set({ requestFormOpen: null }),

  alertsOverviewOpen: false,
  openAlertsOverview: () => set({ alertsOverviewOpen: true }),
  closeAlertsOverview: () => set({ alertsOverviewOpen: false }),

  advisoryOpen: false,
  toggleAdvisory: () => set((s) => ({ advisoryOpen: !s.advisoryOpen })),

  toasts: [],
  pushToast: (t) => {
    const id = Math.random().toString(36).slice(2);
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
    const timeout = t.tone === 'danger' ? null : t.tone === 'warning' ? 8000 : 5000;
    if (timeout) {
      setTimeout(() => get().dismissToast(id), timeout);
    }
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),

  presenterMode: readPresenterMode(),
  setPresenterMode: (v) => {
    try {
      localStorage.setItem('astrikos-presenter', v ? '1' : '0');
    } catch {
      /* ignore */
    }
    set({ presenterMode: v });
  },
  togglePresenterMode: () => get().setPresenterMode(!get().presenterMode),
}));
