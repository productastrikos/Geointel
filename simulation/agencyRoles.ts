/**
 * "Who does what" / reporting-schedule reference content for the Inter-agency screen (brief Phase 5).
 * This is doctrine/reference content, NOT derived from SimulationState — real engine data (requests,
 * incidents, message log) comes from assistance.ts/areaBrief.ts's own data instead. Roles below reflect
 * general public NDRF/NDMA guidance as commonly described, not any single cited document — the
 * disclaimer below is load-bearing, not boilerplate. Lives in simulation/ (not src/lib/) so areaBrief.ts
 * can use it too — this module is pure data/logic, no React, respecting the isomorphic boundary.
 */

export const AGENCY_DISCLAIMER = 'Roles to be validated with the operating agencies.';

export const AGENCY_FUNCTIONS = [
  'search_rescue', 'evacuation', 'medical_medevac', 'airlift',
  'logistics_relief', 'engineering_road_clearance', 'communications',
] as const;
export type AgencyFunction = typeof AGENCY_FUNCTIONS[number];

export const AGENCY_FUNCTION_LABEL: Record<AgencyFunction, string> = {
  search_rescue: 'Search & rescue',
  evacuation: 'Evacuation',
  medical_medevac: 'Medical / MEDEVAC',
  airlift: 'Airlift',
  logistics_relief: 'Logistics / relief',
  engineering_road_clearance: 'Engineering & road clearance',
  communications: 'Communications',
};

export const AGENCIES = ['NDRF', 'Army', 'Navy', 'IAF', 'Coast Guard', 'SDRF / State', 'BRO', 'Health'] as const;
export type AgencyName = typeof AGENCIES[number];

type Role = 'Lead' | 'Support';

/** agency -> function -> role. A blank cell means that agency has no standard role for that function. */
export const WHO_DOES_WHAT: Record<AgencyName, Partial<Record<AgencyFunction, Role>>> = {
  NDRF: {
    search_rescue: 'Lead', evacuation: 'Support', medical_medevac: 'Support',
    logistics_relief: 'Support', engineering_road_clearance: 'Support', communications: 'Support',
  },
  Army: {
    search_rescue: 'Support', evacuation: 'Lead', medical_medevac: 'Support',
    airlift: 'Support', logistics_relief: 'Support', engineering_road_clearance: 'Lead', communications: 'Support',
  },
  Navy: { search_rescue: 'Lead', evacuation: 'Support', medical_medevac: 'Support', logistics_relief: 'Support' },
  IAF: { airlift: 'Lead', medical_medevac: 'Support', logistics_relief: 'Support' },
  'Coast Guard': { search_rescue: 'Lead', evacuation: 'Support', communications: 'Support' },
  'SDRF / State': {
    search_rescue: 'Support', evacuation: 'Lead', logistics_relief: 'Lead', communications: 'Lead',
  },
  BRO: { engineering_road_clearance: 'Lead' },
  Health: { medical_medevac: 'Lead' },
};

/** First agency marked Lead for a function, or undefined if none is (shouldn't happen, every function
 * above has exactly one Lead, but this stays honest rather than assuming). */
export function leadAgencyFor(fn: AgencyFunction): AgencyName | undefined {
  return (Object.keys(WHO_DOES_WHAT) as AgencyName[]).find((a) => WHO_DOES_WHAT[a][fn] === 'Lead');
}

/** Maps a real incident type (simulation/incidents.ts) to the nearest matrix function, so a drawer
 * can show a "next recommended agency" distinct from whichever agency is already reporting. */
const INCIDENT_TYPE_FUNCTION: Record<string, AgencyFunction> = {
  stranded_people: 'search_rescue', inaccessible_village: 'search_rescue', trapped_people: 'search_rescue',
  trapped_under_debris: 'search_rescue', structure_collapse: 'search_rescue', maritime_rescue_needed: 'search_rescue',
  bridge_blocked: 'engineering_road_clearance', road_blocked: 'engineering_road_clearance',
  infrastructure_damage: 'engineering_road_clearance',
  settlement_isolated: 'logistics_relief', coastal_damage: 'logistics_relief',
};

export function functionForIncidentType(type: string): AgencyFunction {
  return INCIDENT_TYPE_FUNCTION[type] ?? 'logistics_relief';
}

/** A plain-language "next recommended agency" — the matrix's Lead for this function, only returned
 * when it differs from the agency already reporting (no point recommending the same one). */
export function nextRecommendedAgency(fn: AgencyFunction, currentAgency: string): AgencyName | undefined {
  const lead = leadAgencyFor(fn);
  if (!lead) return undefined;
  const a = currentAgency.toLowerCase();
  const b = lead.toLowerCase();
  if (a.includes(b) || b.includes(a)) return undefined;
  return lead;
}

export interface ReportingScheduleRow { report: string; from: string; to: string; frequency: string; }
export const REPORTING_SCHEDULE: ReportingScheduleRow[] = [
  { report: 'SITREP', from: 'State EOC', to: 'NDMA / MHA', frequency: 'Every 6 hours' },
  { report: 'LOGSTAT', from: 'District Administration', to: 'State EOC', frequency: 'Daily, 08:00 IST' },
  { report: 'Rescue / casualty update', from: 'NDRF / Army / SDRF', to: 'State EOC', frequency: 'Every 4 hours, or on change' },
  { report: 'Relief camp status', from: 'District Administration', to: 'State EOC', frequency: 'Twice daily' },
  { report: 'MEDEVAC request', from: 'Field team', to: 'IAF / Army / Health', frequency: 'As required' },
];

export interface InfoRequirementRow { who: string; needs: string; from: string; }
export const INFO_REQUIREMENTS: InfoRequirementRow[] = [
  { who: 'State EOC', needs: 'Current rescue/evacuation numbers, shelter occupancy, stock gaps', from: 'NDRF, District Administration, Health' },
  { who: 'NDRF / Army / Navy teams', needs: 'Confirmed stranded locations, access status, hazard updates', from: 'District Administration, local survey/camera feeds' },
  { who: 'IAF / air assets', needs: 'Landing zone status, weather, priority lift requests', from: 'State EOC, District Administration' },
  { who: 'Health department', needs: 'Casualty counts, hospital capacity, medical supply gaps', from: 'Field medical teams, hospitals' },
];
