import { hazardLabels } from './hazardLabels';
import type { HazardMode } from '@shared';

export interface BriefingStep {
  title: string;
  summary: string;
  mapView: 'india' | 'state';
  hazard?: HazardMode;
}

/** The National Situation Briefing's script (brief §11): India overview with both modelled states
 * highlighted -> Arunachal Pradesh's currently-selected disaster scenario and response -> Gujarat's
 * cyclone scenario and response -> back to the India overview. `apHazard` is whichever of AP's own
 * three hazards is already selected app-wide (never hardcoded), so the briefing always presents the
 * scenario the delegate was actually looking at, not a fixed default. */
export function buildBriefingSteps(apHazard: HazardMode): BriefingStep[] {
  return [
    {
      title: 'National overview',
      summary: 'India — Arunachal Pradesh (Northeast) and Gujarat (West) are the two states modelled in this build.',
      mapView: 'india',
    },
    {
      title: 'Arunachal Pradesh',
      summary: `${hazardLabels[apHazard]} scenario — affected locations, response progression and assistance status.`,
      mapView: 'state',
      hazard: apHazard,
    },
    {
      title: 'Gujarat',
      summary: 'Cyclone scenario — coastal impact, response progression and assistance status.',
      mapView: 'state',
      hazard: 'cyclone',
    },
    {
      title: 'Back to national overview',
      summary: 'Returning to the full India picture.',
      mapView: 'india',
    },
  ];
}
