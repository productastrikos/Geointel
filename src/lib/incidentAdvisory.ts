import type { IncidentRecord, AssistanceRequest } from '@shared';
import { ASSISTANCE_TYPES, suggestedAssistanceType } from '@simulation';

export type AccessibilityStatus = 'accessible' | 'partially_cut_off' | 'cut_off';

export interface AccessibilityInfo {
  status: AccessibilityStatus;
  label: string;
  tone: 'success' | 'warning' | 'danger';
}

/** A plain accessible/cut-off read, derived strictly from the same village/road records the map and
 * KPIs already show — never a separate, independently-drifting judgement. */
export function accessibilityFor(incident: IncidentRecord): AccessibilityInfo {
  if (incident.isolatedVillageCount > 0) {
    return incident.isolatedVillageCount >= incident.villages.length && incident.villages.length > 0
      ? { status: 'cut_off', label: 'Cut off — no road access', tone: 'danger' }
      : { status: 'partially_cut_off', label: 'Partially cut off — some villages unreachable by road', tone: 'warning' };
  }
  // A blocked road only means reduced access for THIS incident's own villages when it links no
  // villages at all (a pure road/infrastructure incident with nothing to check reachability
  // against). Once villages are linked and none of them are isolated, the "Villages (0 isolated)"
  // header is the honest reachability answer — don't also tell the reader road access is affected
  // when every village the incident names is in fact reachable.
  if (incident.blockedLinkCount > 0 && incident.villages.length === 0) {
    return { status: 'partially_cut_off', label: 'Roads affected — reduced access', tone: 'warning' };
  }
  return { status: 'accessible', label: 'Accessible by road', tone: 'success' };
}

/** One plain sentence on what's happening right now — built only from the incident's own real counts,
 * never invented. */
export function situationSummary(incident: IncidentRecord): string {
  const parts: string[] = [`${incident.typeLabel} reported at ${incident.location.placeName}.`];
  if (incident.counts.affected > 0) parts.push(`${incident.counts.affected.toLocaleString('en-IN')} people affected.`);
  if (incident.counts.stranded > 0) parts.push(`${incident.counts.stranded.toLocaleString('en-IN')} still stranded.`);
  if (incident.isolatedVillageCount > 0) parts.push(`${incident.isolatedVillageCount} village${incident.isolatedVillageCount === 1 ? '' : 's'} currently cut off.`);
  if (incident.counts.rescued > 0) parts.push(`${incident.counts.rescued.toLocaleString('en-IN')} rescued so far.`);
  if (incident.status === 'closed') parts.push('This incident is now closed.');
  return parts.join(' ');
}

export interface IncidentAdvisory {
  recommendedAction: string;
  whyItMatters: string;
  confidence: 'low' | 'medium' | 'high';
}

/**
 * The incident drawer's advisory block — same rule-based convention as the per-KPI
 * advisory engine (`server/modules/kpis/advisoryEngine.ts`), just incident-scoped instead of KPI-scoped
 * (that engine has no incident-level entry point), so this is a small local generator rather than a
 * second ML system. Every sentence is built only from this incident's own real fields.
 */
export function incidentAdvisory(incident: IncidentRecord): IncidentAdvisory {
  const type = suggestedAssistanceType(incident.type);
  const label = ASSISTANCE_TYPES[type]?.label ?? 'Specialist rescue team';
  const access = accessibilityFor(incident);

  if (incident.status === 'closed') {
    return {
      recommendedAction: 'No further action required — this incident is closed.',
      whyItMatters: 'All recorded needs for this incident have been resolved.',
      confidence: 'high',
    };
  }
  if (incident.counts.stranded > 0 && access.status !== 'accessible') {
    return {
      recommendedAction: `Dispatch ${label.toLowerCase()} — ${incident.counts.stranded.toLocaleString('en-IN')} people stranded and road access is affected.`,
      whyItMatters: 'Reduced road access slows ground evacuation, so an air- or water-capable response reaches people faster.',
      confidence: 'medium',
    };
  }
  if (incident.counts.stranded > 0) {
    return {
      recommendedAction: `Dispatch ${label.toLowerCase()} to reach ${incident.counts.stranded.toLocaleString('en-IN')} stranded people.`,
      whyItMatters: 'Road access is currently open, so ground-based response is the fastest option.',
      confidence: 'medium',
    };
  }
  if (incident.counts.requiringMedical > 0) {
    return {
      recommendedAction: `Request a medical team — ${incident.counts.requiringMedical.toLocaleString('en-IN')} people require medical attention.`,
      whyItMatters: 'Medical needs are time-sensitive relative to other relief categories.',
      confidence: 'medium',
    };
  }
  return {
    recommendedAction: `Monitor — assess further before committing ${label.toLowerCase()}.`,
    whyItMatters: 'No immediate stranded or medical need is recorded for this incident yet.',
    confidence: 'low',
  };
}

export type ResponseStageKey =
  | 'reported' | 'impact_assessed' | 'assistance_recommended' | 'assistance_requested'
  | 'assistance_approved' | 'team_mobilised' | 'response_activity' | 'situation_updated';

export interface ResponseStage {
  key: ResponseStageKey;
  label: string;
  reached: boolean;
}

/**
 * The incident's real response progression — every stage is derived strictly from actual
 * `IncidentRecord`/`AssistanceRequest` fields, never implied without a backing record (brief §8: don't
 * claim a resource is deployed unless verified). A stage reads as reached only once a real record
 * supports it; the drawer/timeline render only up to the furthest reached stage.
 */
export function responseStages(incident: IncidentRecord, linkedRequests: AssistanceRequest[]): ResponseStage[] {
  const anyApproved = linkedRequests.some((r) => r.status === 'approved' || r.status === 'mobilising' || r.status === 'deployed' || r.status === 'completed');
  const anyMobilising = linkedRequests.some((r) => r.status === 'mobilising' || r.status === 'deployed' || r.status === 'completed');
  const anyDeployed = linkedRequests.some((r) => r.status === 'deployed' || r.status === 'completed');
  const anyRequested = linkedRequests.length > 0;
  const raw = [
    { key: 'reported' as const, label: 'Disaster Reported', reached: true },
    { key: 'impact_assessed' as const, label: 'Impact Assessed', reached: incident.counts.affected > 0 || incident.villages.length > 0 },
    { key: 'assistance_recommended' as const, label: 'Assistance Recommended', reached: incident.status === 'open' || anyRequested },
    { key: 'assistance_requested' as const, label: 'Assistance Requested', reached: anyRequested },
    { key: 'assistance_approved' as const, label: 'Assistance Approved', reached: anyApproved },
    { key: 'team_mobilised' as const, label: 'Team Mobilised', reached: anyMobilising },
    { key: 'response_activity' as const, label: 'Rescue/Relief Activity', reached: anyDeployed },
    { key: 'situation_updated' as const, label: 'Situation Updated', reached: incident.status === 'closed' || incident.counts.rescued > 0 || incident.counts.assisted > 0 },
  ];
  // A later stage can be independently true in the raw data (e.g. rescues happened without ever
  // raising a formal assistance request) without every earlier stage also being true — but showing a
  // later checkmark lit while an earlier one isn't reads as the sequence running backwards, which is
  // exactly the "needs GIS expertise to parse" confusion the brief asks to avoid. Cap display to the
  // longest unbroken prefix from the start, so the strip always reads as a strictly ordered sequence.
  let brokenFrom = raw.length;
  for (let i = 0; i < raw.length; i++) {
    if (!raw[i].reached) { brokenFrom = i; break; }
  }
  return raw.map((s, i) => ({ key: s.key, label: s.label, reached: i < brokenFrom }));
}
