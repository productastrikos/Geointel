import type { HazardMode, ProvenanceType } from '@shared';

export interface SourceSpec {
  name: string;
  provides: string;
  provenance: ProvenanceType;
  externalUrl?: string; // marked [VERIFY] in the UI until a human confirms it
  verified: boolean;
}

// Global sources — referenced across every KPI/table in the catalog, shown in the Sources panel for all four scenarios.
export const GLOBAL_SOURCES: SourceSpec[] = [
  { name: 'NDRF', provides: 'Mission completion reports, deployment and readiness data', provenance: 'manual', externalUrl: 'https://ndrf.gov.in', verified: false },
  { name: 'District Disaster Management Authority (DDMA)', provides: 'District SITREPs, damage assessments, relief camp registration', provenance: 'manual', verified: false },
  { name: 'State Emergency Operations Centre (SEOC)', provides: 'Mission registers, deployment orders, casualty confirmation', provenance: 'periodic', verified: false },
  { name: 'India Disaster Resource Network (IDRN)', provides: 'Resource and equipment inventory across departments', provenance: 'periodic', externalUrl: 'https://idrn.gov.in', verified: false },
  { name: 'NRSC–ISRO Bhuvan / NDEM', provides: 'Satellite-based damage assessment and critical-zone mapping', provenance: 'periodic', externalUrl: 'https://bhuvan.nrsc.gov.in', verified: false },
  { name: 'State Health Department', provides: 'Medical supply stock, field medical camp treatment numbers', provenance: 'periodic', verified: false },
  { name: 'PWD / Border Roads Organisation (BRO)', provides: 'Road and route status, restoration progress', provenance: 'periodic', externalUrl: 'https://bro.gov.in', verified: false },
  { name: 'Police Department', provides: 'Missing-persons register', provenance: 'manual', verified: false },
  { name: 'NDMA SACHET', provides: 'Public hazard alerts', provenance: 'periodic', externalUrl: 'https://sachet.ndma.gov.in', verified: false },
  { name: 'CCTV camera network', provides: 'Static/road/port camera feeds at critical points — exercise footage only, not a live stream', provenance: 'simulated', verified: false },
];

// Hazard-specific primary sources, per the brief.
export const HAZARD_SOURCES: Record<HazardMode, SourceSpec[]> = {
  cyclone: [
    { name: 'India Meteorological Department (IMD)', provides: 'Cyclone tracking, landfall forecasts, wind-speed bulletins', provenance: 'periodic', externalUrl: 'https://mausam.imd.gov.in', verified: false },
    { name: 'NRSC / ISRO', provides: 'Satellite cyclone imagery and coastal damage assessment', provenance: 'periodic', externalUrl: 'https://www.nrsc.gov.in', verified: false },
    { name: 'Gujarat State Disaster Management Authority (GSDMA)', provides: 'State response plan and coordination', provenance: 'periodic', externalUrl: 'https://gsdma.org', verified: false },
  ],
  flood: [
    { name: 'Central Water Commission (CWC)', provides: 'River gauge levels and flood forecasting', provenance: 'periodic', externalUrl: 'https://cwc.gov.in', verified: false },
    { name: 'NRSC / ISRO flood monitoring', provides: 'Satellite flood-extent mapping', provenance: 'periodic', externalUrl: 'https://www.nrsc.gov.in', verified: false },
    { name: 'Arunachal Pradesh State Disaster Management Authority', provides: 'State response plan and coordination', provenance: 'periodic', externalUrl: 'https://sdma-arunachal.in', verified: false },
  ],
  landslide: [
    { name: 'Arunachal Pradesh State Centre on Climate Change (APSAC) / SILAAS', provides: 'Landslide susceptibility and slope monitoring', provenance: 'periodic', verified: false },
    { name: 'Bhuvan Landslide Portal', provides: 'Landslide inventory and early-warning mapping', provenance: 'periodic', externalUrl: 'https://bhuvan.nrsc.gov.in', verified: false },
    { name: 'Arunachal Pradesh State Disaster Management Authority', provides: 'State response plan and coordination', provenance: 'periodic', externalUrl: 'https://sdma-arunachal.in', verified: false },
  ],
  seismic: [
    { name: 'National Centre for Seismology (NCS)', provides: 'Earthquake magnitude, epicentre and aftershock tracking', provenance: 'periodic', externalUrl: 'https://seismo.gov.in', verified: false },
    { name: 'Arunachal Pradesh State Disaster Management Authority', provides: 'State response plan and coordination', provenance: 'periodic', externalUrl: 'https://sdma-arunachal.in', verified: false },
  ],
};
