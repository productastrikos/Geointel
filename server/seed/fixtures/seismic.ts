import type { ScenarioData } from '@shared';
import { agencyListArunachal, commsChannelListArunachal, tempoTemplate, trainingCalendarTemplate } from './common.js';

export const seismic: Omit<ScenarioData, 'kpis'> = {
  hazard: 'seismic',
  title: 'Himalayan Earthquake — Capital Region Building Collapse & Aftershock Response',
  region: 'Arunachal Pradesh · Itanagar–Naharlagun capital region (Seismic Zone V [VERIFY zone])',
  narrative:
    'A major earthquake in the Himalayan seismic belt, centred near the Itanagar–Naharlagun capital region, has caused structural collapses in the densest urban wards, with damage reports and felt aftershocks from Pasighat to Tezu, Bomdila, Tawang and Ziro.',
  lessonsLearned:
    'Lessons-learned context only (not this simulation\'s data): the 1950 Assam–Tibet earthquake, one of the largest recorded in the region, is a reminder that the eastern Himalaya can produce very large events and that landslide-damming of rivers can follow a major quake as a secondary hazard [VERIFY]. All figures on this screen are simulated.',
  districts: [
    { name: 'Itanagar–Naharlagun (capital)', center: [27.1, 93.65], populationAffected: 46000, severity: 'critical' },
    { name: 'Pasighat', center: [28.07, 95.33], populationAffected: 7200, severity: 'high' },
    { name: 'Tezu', center: [27.92, 96.17], populationAffected: 3100, severity: 'medium' },
    { name: 'Bomdila', center: [27.27, 92.42], populationAffected: 2800, severity: 'medium' },
    { name: 'Tawang', center: [27.59, 91.86], populationAffected: 2200, severity: 'medium' },
    { name: 'Ziro', center: [27.55, 93.83], populationAffected: 1900, severity: 'low' },
  ],
  center: [28.0, 94.5],
  zoom: 7,
  footprint: {
    kind: 'seismic',
    zones: [
      { center: [27.1, 93.65], radiusKm: 3, label: 'Shake intensity VIII (severe) [VERIFY]' },
      { center: [27.1, 93.65], radiusKm: 8, label: 'Shake intensity VII (very strong) [VERIFY]' },
      { center: [27.1, 93.65], radiusKm: 110, label: 'Felt region — intensity V-VI across the state [VERIFY]' },
    ],
  },
  sensors: [
    { id: 's-seismo-1', kind: 'seismo', name: 'Seismograph — Itanagar capital complex', pos: [27.1, 93.65], status: 'live', reading: 'M 6.8 [VERIFY]' },
    { id: 's-seismo-2', kind: 'seismo', name: 'Seismograph — Naharlagun', pos: [27.1, 93.7], status: 'live' },
    { id: 's-seismo-3', kind: 'seismo', name: 'Strong-motion accelerometer — Pasighat bridge', pos: [28.07, 95.33], status: 'live', reading: 'PGA 0.32g [VERIFY]' },
    { id: 's-seismo-4', kind: 'seismo', name: 'Strong-motion accelerometer — Tawang', pos: [27.59, 91.86], status: 'live' },
    { id: 's-cctv-1', kind: 'cctv', name: 'Itanagar market CCTV', pos: [27.1, 93.65], status: 'offline' },
    { id: 's-cctv-2', kind: 'cctv', name: 'Naharlagun junction CCTV', pos: [27.1, 93.7], status: 'live' },
    { id: 's-drone-1', kind: 'drone', name: 'Drone — collapse site aerial survey, Itanagar', pos: [27.1, 93.65], status: 'live', reading: 'Thermal sweep in progress' },
  ],
  settlements: [
    // Population is the people living/working in and around each collapsed structure — the simulation
    // engine treats every 'town'/'village' settlement as a live village entity (vulnerable/missing/
    // evacuated/rescued counts), so a population of 0 here meant this hazard had no affected
    // population to simulate at all: Vulnerable People at Risk, Missing Persons and every incident
    // derived from villages stayed structurally at 0 regardless of any rate or seeding fix elsewhere.
    { id: 'b1', name: 'Collapsed building — Itanagar market complex (4-storey)', pos: [27.102, 93.652], kind: 'town', population: 1200 },
    { id: 'b2', name: 'Collapsed building — Naharlagun residential block (5-storey)', pos: [27.103, 93.695], kind: 'town', population: 900 },
    { id: 'h1', name: 'Ramkrishna Mission Hospital, Itanagar', pos: [27.095, 93.62], kind: 'hospital' },
    { id: 'h2', name: 'TRIHMS, Naharlagun', pos: [27.1, 93.7], kind: 'hospital' },
    { id: 'sh1', name: 'Relief Camp — Itanagar Govt HSS ground', pos: [27.09, 93.63], kind: 'school-shelter', occupancy: 76 },
    { id: 'sh2', name: 'Relief Camp — Naharlagun Stadium', pos: [27.1, 93.7], kind: 'shelter', occupancy: 88 },
  ],
  roads: [
    { id: 'r1', kind: 'road', name: 'Itanagar–Naharlagun link road', path: [[27.1, 93.65], [27.1, 93.67], [27.1, 93.7]], status: 'blocked' },
    { id: 'r2', kind: 'road', name: 'Itanagar market road', path: [[27.095, 93.645], [27.1, 93.65], [27.105, 93.655]], status: 'damaged' },
    { id: 'r3', kind: 'road', name: 'NH-415 Itanagar bypass', path: [[27.08, 93.6], [27.09, 93.63], [27.1, 93.66]], status: 'open' },
    { id: 'b1', kind: 'bridge', name: 'Senki river bridge, Itanagar', path: [[27.1, 93.64], [27.101, 93.642]], status: 'damaged' },
  ],
  infraPoints: [
    { id: 'a1', kind: 'airstrip', name: 'Donyi Polo Airport, Itanagar (Hollongi) [VERIFY]', pos: [27.1, 93.69], status: 'open' },
    { id: 'hp1', kind: 'helipad', name: 'Helipad — Naharlagun', pos: [27.1, 93.7], status: 'open' },
  ],
  utilities: [
    { district: 'Itanagar–Naharlagun', power: 38, telecom: 42, water: 55 },
    { district: 'Pasighat', power: 50, telecom: 48, water: 60 },
    { district: 'Tezu', power: 55, telecom: 52, water: 62 },
    { district: 'Bomdila', power: 58, telecom: 55, water: 65 },
  ],
  movingAssets: [
    { id: 'm1', kind: 'team', name: 'NDRF USAR team · Itanagar market site', path: [[27.09, 93.63], [27.096, 93.64], [27.102, 93.652]] },
    { id: 'm2', kind: 'vehicle', name: 'Fire & rescue tender · Naharlagun', path: [[27.097, 93.66], [27.1, 93.68], [27.103, 93.695]] },
    { id: 'm3', kind: 'helicopter', name: 'Air ambulance · Itanagar–TRIHMS transfer', path: [[27.102, 93.652], [27.1, 93.68], [27.1, 93.7]] },
  ],
  alerts: [
    { id: 'al1', severity: 'danger', title: 'Building collapse confirmed, Itanagar market complex', meaning: 'A 4-storey market building has collapsed; people are believed trapped.', action: 'Keep a 50 m cordon; only USAR-trained teams to enter the debris field.', time: '2026-02-18T04:12:00Z' },
    { id: 'al2', severity: 'danger', title: 'Aftershock risk elevated', meaning: 'Seismologists expect aftershocks above M 4.5 in the next 24 hours [VERIFY].', action: 'Keep evacuated buildings closed until structural clearance.', time: '2026-02-18T04:40:00Z' },
    { id: 'al3', severity: 'warning', title: 'M 4.3 aftershock felt at Itanagar [VERIFY]', meaning: 'A magnitude 4.3 aftershock was recorded 2 hours after the main shock.', action: 'Hold search teams clear of unstable structures until the all-clear.', time: '2026-02-18T06:15:00Z' },
    { id: 'al4', severity: 'warning', title: 'Itanagar market CCTV offline', meaning: 'The market CCTV feed has been lost, likely due to power loss.', action: 'Rely on drone sweep footage for the Itanagar market site.', time: '2026-02-18T04:20:00Z' },
    { id: 'al5', severity: 'info', title: 'Naharlagun Stadium shelter at 88% occupancy', meaning: 'The Naharlagun Stadium relief camp is close to capacity.', action: 'Prepare overflow at Itanagar Govt HSS ground.', time: '2026-02-18T06:00:00Z' },
  ],
  timeline: [
    { hour: -1, text: 'Earthquake of estimated magnitude 6.8 [VERIFY] strikes the Itanagar–Naharlagun capital region.' },
    { hour: 0, text: 'Multiple structural collapses reported; Itanagar market complex and Naharlagun residential block confirmed down.' },
    { hour: 1, text: 'NDRF/local USAR teams mobilised; cordons established at both collapse sites.' },
    { hour: 2, text: 'M 4.3 aftershock felt across the capital region [VERIFY]; search paused for structural checks.' },
    { hour: 3, text: 'First live casualty extracted from the Itanagar market debris field.' },
    { hour: 8, text: 'Search dog teams and listening devices deployed at the Naharlagun site.' },
    { hour: 20, text: 'Structural engineers begin assessing aftershock-damaged buildings for re-entry.' },
    { hour: 36, text: 'Search phase at Itanagar market site declared complete; shift to recovery.' },
    { hour: 60, text: 'Temporary shelter population begins to decline as safe housing is confirmed.' },
    { hour: 72, text: 'Focus moves to structural assessment of the wider capital region and outstation towns.' },
  ],
  incidents: [
    { id: 'i1', time: '2026-02-18T04:30:00Z', location: 'Itanagar market complex', text: 'Survivor located under stairwell void; extraction team moving in.' },
    { id: 'i2', time: '2026-02-18T05:10:00Z', location: 'Naharlagun residential block', text: 'Search dog indicates possible survivor on 2nd floor void.' },
    { id: 'i3', time: '2026-02-18T07:00:00Z', location: 'TRIHMS, Naharlagun', text: 'Mass-casualty surge plan activated; 35 additional beds opened.' },
  ],
  assets: [
    { id: 'as1', name: 'USAR heavy rescue kits', category: 'Equipment', status: 'Deployed', pos: [27.102, 93.652], owner: 'NDRF', custodian: 'NDRF USAR team 1', requestableBy: 'NDRF Ops', qty: 7 },
    { id: 'as2', name: 'Concrete cutters & breakers', category: 'Equipment', status: 'Deployed', pos: [27.103, 93.695], owner: 'Fire Services', custodian: 'Itanagar Fire HQ', requestableBy: 'District Administration', qty: 10 },
    { id: 'as3', name: 'Search cameras & listening devices', category: 'Equipment', status: 'Deployed', pos: [27.102, 93.652], owner: 'NDRF', custodian: 'NDRF USAR team 1', requestableBy: 'NDRF Ops', qty: 5 },
    { id: 'as4', name: 'Ambulances', category: 'Medical', status: 'Deployed', pos: [27.095, 93.62], owner: 'Health Dept', custodian: 'TRIHMS, Naharlagun', requestableBy: 'CMO', qty: 13 },
    { id: 'as5', name: 'Search dog teams', category: 'Specialist', status: 'Deployed', pos: [27.103, 93.695], owner: 'NDRF', custodian: 'NDRF K9 unit', requestableBy: 'NDRF Ops', qty: 3 },
    { id: 'as6', name: 'Generators (DG sets)', category: 'Power', status: 'Available', pos: [27.09, 93.63], owner: 'Power Dept', custodian: 'Itanagar Circle Office', requestableBy: 'Power Dept', qty: 8 },
    { id: 'as7', name: 'Tarpaulins & tents', category: 'Relief', status: 'Deployed', pos: [27.1, 93.7], owner: 'District Administration', custodian: 'District Supply Officer', requestableBy: 'District Administration', qty: 1100 },
    { id: 'as8', name: 'Satellite phones', category: 'Comms', status: 'Deployed', pos: [27.102, 93.652], owner: 'State EOC', custodian: 'NDRF forward base', requestableBy: 'EOC Duty Officer', qty: 14 },
  ],
  stock: [
    { id: 'st1', name: 'Food packets', pct: 66, hoursLeft: 26, tone: 'warning' },
    { id: 'st2', name: 'Drinking water', pct: 72, hoursLeft: 30, tone: 'success' },
    { id: 'st3', name: 'Medicines', pct: 44, hoursLeft: 9, tone: 'danger' },
    { id: 'st4', name: 'Tarpaulins & tents', pct: 50, hoursLeft: 16, tone: 'warning' },
  ],
  ndrfTeams: [
    { id: 'nd1', battalion: '1st Battalion NDRF (airlifted via Guwahati) · Itanagar market site det. [VERIFY staging distance]', pos: [27.102, 93.652], responseHrs: 4.5, strength: 44, specialisation: 'Collapsed-structure search & rescue', equipment: ['Concrete cutters', 'Search cameras', 'Hydraulic jacks'], task: 'Itanagar market complex extraction', status: 'On-site', rescues: 31 },
    { id: 'nd2', battalion: '1st Battalion NDRF (airlifted via Guwahati) · Naharlagun det. [VERIFY staging distance]', pos: [27.103, 93.695], responseHrs: 5.0, strength: 38, specialisation: 'Collapsed-structure search & rescue, K9', equipment: ['Search dogs', 'Listening devices', 'Shoring timber'], task: 'Naharlagun residential block extraction', status: 'En-route', rescues: 10 },
    { id: 'nd3', battalion: 'Arunachal Pradesh SDRF, medical first responder', pos: [27.095, 93.62], responseHrs: 0.8, strength: 22, specialisation: 'Medical first responder', equipment: ['Trauma kits', 'Triage tags'], task: 'TRIHMS casualty triage support', status: 'On-site', rescues: 0 },
  ],
  agencies: agencyListArunachal('the Arunachal Pradesh earthquake'),
  commsChannels: commsChannelListArunachal(),
  commsMessages: [
    { id: 'cm1', channelId: 'ch-command', time: '2026-02-18T04:20:00Z', from: 'State EOC', text: 'Confirm cordon established at both collapse sites. Structural engineers requested.', ack: true },
    { id: 'cm2', channelId: 'ch-ndrf', time: '2026-02-18T04:50:00Z', from: 'NDRF Ops', text: 'USAR team 1 has a confirmed live signal at the Itanagar market stairwell void.', ack: true },
    { id: 'cm3', channelId: 'ch-health', time: '2026-02-18T05:30:00Z', from: 'CMO Itanagar', text: 'TRIHMS activating mass-casualty surge plan; 35 beds opened.', ack: true },
    { id: 'cm4', channelId: 'ch-tri', time: '2026-02-18T06:10:00Z', from: 'Army liaison', text: 'Engineering column available for shoring and debris removal if required.', ack: false },
  ],
  supplyRoutes: [
    { id: 'sr1', name: 'Itanagar depot → market site', path: [[27.09, 93.63], [27.096, 93.64], [27.102, 93.652]], status: 'open' },
    { id: 'sr2', name: 'Itanagar depot → Naharlagun site', path: [[27.09, 93.63], [27.097, 93.66], [27.103, 93.695]], status: 'blocked', alternatePath: [[27.09, 93.63], [27.085, 93.65], [27.095, 93.68], [27.103, 93.695]] },
  ],
  stagingAreas: [
    { id: 'sa1', name: 'Staging Area — Donyi Polo Airport, Itanagar [VERIFY]', kind: 'staging', pos: [27.1, 93.69] },
    { id: 'sa2', name: 'Relief Camp — Itanagar Govt HSS ground', kind: 'camp', pos: [27.09, 93.63] },
    { id: 'sa3', name: 'Distribution Point — Naharlagun', kind: 'distribution', pos: [27.1, 93.7] },
    { id: 'sa4', name: 'Helipad — Naharlagun', kind: 'helipad', pos: [27.1, 93.7] },
    { id: 'sa5', name: 'ALG — Pasighat [VERIFY]', kind: 'helipad', pos: [28.07, 95.33] },
    { id: 'sa6', name: 'ALG — Tezu [VERIFY]', kind: 'helipad', pos: [27.92, 96.17] },
    { id: 'sa7', name: 'ALG — Ziro [VERIFY]', kind: 'helipad', pos: [27.55, 93.83] },
    { id: 'sa8', name: 'Helipad — Tawang [VERIFY]', kind: 'helipad', pos: [27.59, 91.86] },
    { id: 'sa9', name: 'ALG — Along [VERIFY]', kind: 'helipad', pos: [28.17, 94.8] },
    { id: 'sa10', name: 'ALG — Walong [VERIFY]', kind: 'helipad', pos: [28.13, 97.01] },
    { id: 'sa11', name: 'ALG — Vijaynagar [VERIFY]', kind: 'helipad', pos: [27.05, 97.34] },
  ],
  convoys: [
    { id: 'cv1', origin: 'Itanagar depot', destination: 'Naharlagun site (via alternate route)', eta: '2026-02-18T09:00:00Z', load: '3 trucks · shoring timber & medical supplies', pos: [27.095, 93.68] },
  ],
  cutoffVillages: [
    { id: 'cv-v1', name: 'Naharlagun residential block residents (temporary)', pos: [27.103, 93.695], people: 240, access: 'road', etaHrs: 1.5 },
  ],
  reliefProgress: [
    { district: 'Itanagar–Naharlagun', familiesIdentified: 3400, familiesReached: 2200, gapSeverity: 'high' },
    { district: 'Pasighat', familiesIdentified: 600, familiesReached: 520, gapSeverity: 'medium' },
    { district: 'Tezu', familiesIdentified: 300, familiesReached: 270, gapSeverity: 'low' },
  ],
  tempo: tempoTemplate(),
  outcomeKpis: [
    { id: 'o.saved', label: 'Lives saved (estimated)', value: 44, tone: 'success', fmt: 'count' },
    { id: 'o.evac', label: 'People evacuated', value: 11200, tone: 'accent', fmt: 'count' },
    { id: 'o.rtime', label: 'Avg. response time', value: 3.4, unit: 'hrs', tone: 'info', fmt: 'count' },
    { id: 'o.util', label: 'Resource utilisation', value: 85, unit: '%', tone: 'warning', fmt: 'pct' },
  ],
  execCharts: {
    responseTimeByDistrict: [
      { label: 'Itanagar–Naharlagun', value: 4.5 }, { label: 'Pasighat', value: 6.0 }, { label: 'Tezu', value: 7.2 }, { label: 'Bomdila', value: 6.8 },
    ],
    rescuesPerHour: [
      { label: 'H+1', value: 5 }, { label: 'H+3', value: 10 }, { label: 'H+8', value: 13 }, { label: 'H+20', value: 8 }, { label: 'H+36', value: 6 },
    ],
    evacuationProgress: [
      { label: 'H+1', value: 20 }, { label: 'H+6', value: 52 }, { label: 'H+20', value: 78 }, { label: 'H+48', value: 94 },
    ],
    suppliesDeliveredVsPlanned: [
      { label: 'Food', delivered: 66, planned: 100 }, { label: 'Water', delivered: 72, planned: 100 },
      { label: 'Medicines', delivered: 44, planned: 100 }, { label: 'Tents', delivered: 50, planned: 100 },
    ],
    agencyWorkload: [
      { label: 'NDRF', value: 40 }, { label: 'Fire Services', value: 18 }, { label: 'Health', value: 17 },
      { label: 'SDRF', value: 13 }, { label: 'Army', value: 7 },
    ],
  },
  gaps: [
    { id: 'g1', title: 'Duplicated search effort at Itanagar market site', location: 'Itanagar market complex', pos: [27.102, 93.652], impact: 'Two teams searched the same debris quadrant before triage marking was agreed', rootCause: 'Building triage tagging introduced 2 hours after search began', severity: 'high' },
    { id: 'g2', title: 'Hospital surge plan activated late at TRIHMS', location: 'TRIHMS, Naharlagun', pos: [27.1, 93.7], impact: 'Mass-casualty surge beds opened 90 minutes after the first wave of casualties arrived', rootCause: 'No pre-agreed automatic trigger for surge activation', severity: 'critical' },
    { id: 'g3', title: 'Shortage of trained local volunteers at Naharlagun', location: 'Naharlagun residential block', pos: [27.103, 93.695], impact: 'Hand debris-clearing was slow before NDRF teams arrived by air', rootCause: 'No standing Aapda Mitra volunteer roster in the capital region', severity: 'high' },
    { id: 'g4', title: 'Shelter capacity gap at Naharlagun Stadium', location: 'Naharlagun Stadium', pos: [27.1, 93.7], impact: 'Stadium shelter reached 88% occupancy before an overflow site was confirmed', rootCause: 'No pre-identified overflow shelter list for the capital region', severity: 'medium' },
  ],
  training: [
    { gapId: 'g1', recommendation: 'Introduce building triage tagging as the first action on arrival at any collapse site', kind: 'SOP update' },
    { gapId: 'g2', recommendation: 'Agree an automatic hospital surge-activation trigger tied to casualty count, not a manual call', kind: 'Drill' },
    { gapId: 'g3', recommendation: 'Build a standing Aapda Mitra volunteer roster for the capital region before the next drill cycle', kind: 'Joint tri-service exercise' },
    { gapId: 'g4', recommendation: 'Pre-identify overflow shelters across every capital-region ward, not just the primary stadium site', kind: 'SOP update' },
  ],
  readiness: (() => {
    const districts = ['Itanagar–Naharlagun', 'Pasighat', 'Tezu', 'Bomdila', 'Tawang', 'Ziro'];
    const agencies = ['NDRF', 'Assam Rifles', 'Police', 'Health', 'District Admin'];
    const rag: ('normal' | 'warning' | 'critical')[] = ['critical', 'warning', 'normal', 'normal', 'warning'];
    const rows: { district: string; agency: string; rag: 'normal' | 'warning' | 'critical' }[] = [];
    districts.forEach((d, di) => agencies.forEach((a, ai) => rows.push({ district: d, agency: a, rag: rag[(di + ai) % rag.length] })));
    return rows;
  })(),
  trainingCalendar: trainingCalendarTemplate(),
  differentlyNextTime: [
    'Mark every collapse site with building triage tags within the first 30 minutes.',
    'Trigger hospital mass-casualty surge plans automatically on a casualty-count threshold.',
    'Build a standing Aapda Mitra volunteer roster for the capital region, not just outstation districts.',
    'Pre-identify overflow shelters across every capital-region ward before the next drill cycle.',
    'Pre-position one NDRF quick-reaction team within Arunachal Pradesh rather than relying solely on airlift from Guwahati [VERIFY].',
  ],
};
