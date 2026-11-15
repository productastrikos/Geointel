import type { HazardMode } from '../types/types';

/**
 * Per-district age/sex/disability breakdown, as shares of total population (0-1). Two fields are
 * deliberately NOT census data even when the rest of the row is: `pregnantWomenShare` and
 * `personsWithDisabilitiesShare` are standard demographic-practice estimates (pregnant women as a
 * share of women of reproductive age; India's ~2.2% national Census 2011 disability rate used as a
 * flat fallback), not district-level counts — `isEstimate` on each marks which fields are which, so
 * the UI can label them honestly rather than presenting an estimate as a direct census figure.
 */
export interface DemographicShare {
  district: string;
  womenShare: number;
  children0to4Share: number;
  children5to14Share: number;
  elderly60PlusShare: number;
  pregnantWomenShare: number;
  personsWithDisabilitiesShare: number;
  source: string;
  isEstimate: {
    pregnantWomenShare: true;
    personsWithDisabilitiesShare: true;
  };
}

/** Fallback estimate when no real per-district disability data is loaded — Census of India 2011's
 * national disability rate (~2.21%), not a district-specific figure. */
export const FALLBACK_DISABILITY_SHARE = 0.022;
/** Fallback estimate when no real per-district maternal data is loaded — pregnant women as a share
 * of total population, derived from a commonly-used ~3.5% of women of reproductive age (15-49),
 * assuming women are ~48% of population and ~55% of those are of reproductive age: 0.48*0.55*0.035. */
export const FALLBACK_PREGNANT_SHARE = 0.0092;

let cache: Map<string, DemographicShare> | null | undefined;

/** Looks for a processed demographics file at `/data/demographics.json` (produced by
 * `scripts/process-demographics.ts` from a real source placed in `data/raw/demographics/` — see
 * that directory's README for exactly which file to download and where). Returns null, never
 * throws, when no such file has been placed — callers must render an honest empty state, not a
 * fabricated breakdown. */
export async function fetchDemographicShares(): Promise<Map<string, DemographicShare> | null> {
  if (cache !== undefined) return cache;
  try {
    const res = await fetch('/data/demographics.json');
    if (!res.ok) { cache = null; return null; }
    const rows: DemographicShare[] = await res.json();
    cache = new Map(rows.map((r) => [r.district, r]));
    return cache;
  } catch {
    cache = null;
    return null;
  }
}

export function shareForDistrict(shares: Map<string, DemographicShare> | null, districtName: string): DemographicShare | null {
  return shares?.get(districtName) ?? null;
}

export interface DemographicBreakdown {
  women: number;
  children0to4: number;
  children5to14: number;
  elderly60Plus: number;
  pregnantWomen: number;
  personsWithDisabilities: number;
  isEstimate: { pregnantWomen: boolean; personsWithDisabilities: boolean };
}

/** Applies a district's real or fallback shares to a live engine population count at DISPLAY TIME
 * only — never stored, never fed back into the simulation. `share` may be null (no district match
 * found even though real data is loaded); falls back to the two estimate constants either way. */
export function applyDemographicShares(population: number, share: DemographicShare | null): DemographicBreakdown {
  return {
    women: Math.round(population * (share?.womenShare ?? 0.48)),
    children0to4: Math.round(population * (share?.children0to4Share ?? 0.09)),
    children5to14: Math.round(population * (share?.children5to14Share ?? 0.18)),
    elderly60Plus: Math.round(population * (share?.elderly60PlusShare ?? 0.10)),
    pregnantWomen: Math.round(population * (share?.pregnantWomenShare ?? FALLBACK_PREGNANT_SHARE)),
    personsWithDisabilities: Math.round(population * (share?.personsWithDisabilitiesShare ?? FALLBACK_DISABILITY_SHARE)),
    isEstimate: {
      pregnantWomen: !share || share.isEstimate.pregnantWomenShare,
      personsWithDisabilities: !share || share.isEstimate.personsWithDisabilitiesShare,
    },
  };
}

export interface ResponderOption {
  responderType: string;
  rationale: string;
}

/** Sub-item 5: hazard-appropriate first-choice responders for the Area Brief "Decide"/"Dispatch"
 * step — a presentation/ranking-input lookup, not simulation logic. The Decide step's actual
 * ranking (capability match, distance, availability, ETA) is computed elsewhere against real
 * assets; this table only narrows which asset/team CATEGORIES are worth ranking for a given hazard. */
export const HAZARD_RESPONSE_CAPABILITIES: Record<HazardMode, ResponderOption[]> = {
  flood: [
    { responderType: 'Boats', rationale: 'Primary means of reaching stranded people once road access is cut by rising water.' },
    { responderType: 'Helicopters', rationale: 'Needed where water is too fast-moving or shallow for boats, or for medical evacuation.' },
  ],
  cyclone: [
    { responderType: 'Coast Guard / Navy vessels', rationale: 'Search and rescue at sea for fishing boats caught by the storm, and coastal evacuation support.' },
    { responderType: 'Coastal relief camps', rationale: 'Pre-positioned shelter for evacuated coastal population ahead of landfall.' },
  ],
  landslide: [
    { responderType: 'Road clearance crews (BRO)', rationale: 'Clearing blocked roads is usually the fastest way to reach a cut-off settlement, faster than airlift where terrain allows.' },
    { responderType: 'SDRF search teams', rationale: 'Ground search for people trapped by a slide, working alongside clearance crews.' },
  ],
  seismic: [
    { responderType: 'USAR teams', rationale: 'Urban Search & Rescue is purpose-built for extracting people from collapsed structures.' },
    { responderType: 'Medical / collapsed-structure specialists', rationale: 'Structural assessment and trauma care are both time-critical in the hours after a quake.' },
  ],
};
