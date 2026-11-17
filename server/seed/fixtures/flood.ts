import type { ScenarioData } from '@shared';
import { agencyListArunachal, commsChannelListArunachal, tempoTemplate, trainingCalendarTemplate } from './common.js';

export const flood: Omit<ScenarioData, 'kpis'> = {
  hazard: 'flood',
  title: 'Monsoon Flash Floods — Siang, Lohit, Subansiri & Dibang Basins',
  region: 'Arunachal Pradesh · Siang, Lohit, Subansiri, Kameng & Dibang basins',
  narrative:
    'Sustained monsoon rainfall across the eastern Himalaya has swollen the Siang, Lohit, Subansiri and Dibang rivers, submerging riverbank villages and cutting off hill roads between East Siang, Upper Siang, Lower Dibang Valley and Lohit districts.',
  lessonsLearned:
    'Lessons-learned context only (not this exercise\'s data): the Siang basin\'s 2000 flood, which began upstream with a landslide-dammed lake that later burst and sent a sudden surge downstream, is a reminder to watch for upstream landslide dams during heavy monsoon spells, not just steady river rise. All figures on this screen are exercise estimates.',
  districts: [
    { name: 'East Siang (Pasighat)', center: [28.07, 95.33], populationAffected: 18200, severity: 'critical' },
    { name: 'Upper Siang (Yingkiong)', center: [28.63, 95.05], populationAffected: 4200, severity: 'high' },
    { name: 'Lower Dibang Valley (Roing)', center: [28.14, 95.84], populationAffected: 5100, severity: 'high' },
    { name: 'Lohit / Namsai (Tezu, Namsai)', center: [27.92, 96.17], populationAffected: 7600, severity: 'medium' },
    { name: 'Lower Subansiri (Ziro)', center: [27.55, 93.83], populationAffected: 3800, severity: 'medium' },
    { name: 'Papum Pare / Itanagar capital region', center: [27.1, 93.65], populationAffected: 22000, severity: 'high' },
    { name: 'West Kameng (Bomdila)', center: [27.27, 92.42], populationAffected: 2600, severity: 'low' },
  ],
  center: [28.0, 94.5],
  zoom: 7,
  footprint: {
    kind: 'flood',
    extent: [
      [[28.7, 95.0], [28.6, 95.4], [28.2, 95.5], [28.0, 95.3], [28.3, 95.0]],
      [[28.0, 96.0], [27.9, 96.3], [27.55, 96.0], [27.6, 95.7], [27.85, 95.75]],
    ],
  },
  sensors: [
    { id: 's-river-1', kind: 'river', name: 'Siang @ Pasighat', pos: [28.07, 95.33], status: 'live', reading: '1.8 m above danger mark' },
    { id: 's-river-2', kind: 'river', name: 'Lohit @ Tezu', pos: [27.92, 96.17], status: 'live', reading: '1.2 m above danger mark' },
    { id: 's-river-3', kind: 'river', name: 'Subansiri @ Ziro', pos: [27.55, 93.83], status: 'offline' },
    { id: 's-rain-1', kind: 'rain', name: 'Pasighat rain gauge', pos: [28.07, 95.33], status: 'live', reading: '134 mm/24h' },
    { id: 's-rain-2', kind: 'rain', name: 'Roing rain gauge', pos: [28.14, 95.84], status: 'live', reading: '98 mm/24h' },
    { id: 's-aws-1', kind: 'rain', name: 'Automatic weather station — Yingkiong', pos: [28.63, 95.05], status: 'live', reading: 'Gusts 48 km/h' },
    { id: 'cam1', kind: 'cctv', name: 'CAM-01 · Pasighat Market — Flood street camera', pos: [28.0, 95.6], status: 'live', credit: 'Local video' },
    { id: 'cam2', kind: 'cctv', name: 'CAM-02 · Subansiri Bazaar — Waterlogging camera', pos: [28.07, 95.33], status: 'live', credit: 'Northeast Live' },
    { id: 'cam3', kind: 'cctv', name: 'CAM-03 · Bomjir River — Bank overflow camera', pos: [28.07, 95.34], status: 'live', credit: 'Social media' },
    { id: 'cam4', kind: 'cctv', name: 'CAM-04 · Debris-laden river', pos: [28.1, 95.4], status: 'live', credit: 'Arunachal365 News' },
    { id: 's-drone-1', kind: 'drone', name: 'Drone — Pasighat ghat sweep', pos: [28.065, 95.33], status: 'live', reading: 'Sweep in progress' },
  ],
  settlements: [
    { id: 'v1', name: 'Boleng village (Siang riverbank)', pos: [28.3, 95.15], kind: 'village', population: 1400 },
    { id: 'v2', name: 'Dambuk village (Dibang riverbank)', pos: [28.0, 95.75], kind: 'village', population: 2200 },
    { id: 'v3', name: 'Wakro village (Lohit riverbank)', pos: [27.75, 96.05], kind: 'village', population: 1100 },
    { id: 't1', name: 'Pasighat town', pos: [28.07, 95.33], kind: 'town', population: 25000 },
    { id: 't2', name: 'Tezu town', pos: [27.92, 96.17], kind: 'town', population: 8500 },
    { id: 'h1', name: 'Bakin Pertin General Hospital (BPGH), Pasighat', pos: [28.065, 95.325], kind: 'hospital' },
    { id: 'sh1', name: 'Relief Camp — Pasighat Govt HS School', pos: [28.072, 95.335], kind: 'school-shelter', occupancy: 82 },
    { id: 'sh2', name: 'Relief Camp — Roing Community Hall', pos: [28.14, 95.84], kind: 'shelter', occupancy: 58 },
    { id: 'sh3', name: 'Relief Camp — Tezu Degree College', pos: [27.92, 96.17], kind: 'school-shelter', occupancy: 44 },
  ],
  roads: [
    { id: 'r1', kind: 'road', name: 'NH 13 Pasighat–Along section', path: [[28.07, 95.33], [28.15, 95.1], [28.17, 94.8]], status: 'blocked' },
    { id: 'r2', kind: 'road', name: 'Tezu–Namsai road', path: [[27.92, 96.17], [27.75, 95.95], [27.6, 95.76]], status: 'damaged' },
    { id: 'r3', kind: 'road', name: 'Roing–Pasighat link road', path: [[28.14, 95.84], [28.1, 95.6], [28.07, 95.33]], status: 'open' },
    { id: 'b1', kind: 'bridge', name: 'Siang suspension bridge near Boleng', path: [[28.3, 95.15], [28.31, 95.16]], status: 'damaged' },
  ],
  infraPoints: [
    { id: 'a1', kind: 'airstrip', name: 'Pasighat Advanced Landing Ground', pos: [28.07, 95.33], status: 'open' },
    { id: 'a2', kind: 'airstrip', name: 'Tezu Advanced Landing Ground', pos: [27.92, 96.17], status: 'open' },
    { id: 'hp1', kind: 'helipad', name: 'Helipad — Roing', pos: [28.14, 95.84], status: 'open' },
    { id: 'j1', kind: 'jetty', name: 'Ghat — Pasighat (Siang)', pos: [28.065, 95.33], status: 'open' },
    { id: 'j2', kind: 'jetty', name: 'Ghat — Dambuk (Dibang)', pos: [28.0, 95.75], status: 'damaged' },
  ],
  utilities: [
    { district: 'East Siang', power: 58, telecom: 50, water: 62 },
    { district: 'Upper Siang', power: 30, telecom: 25, water: 45 },
    { district: 'Lower Dibang Valley', power: 40, telecom: 35, water: 50 },
    { district: 'Lohit', power: 55, telecom: 48, water: 60 },
  ],
  movingAssets: [
    { id: 'm1', kind: 'boat', name: 'SDRF boat · Pasighat ghat evacuation', path: [[28.05, 95.3], [28.06, 95.32], [28.07, 95.33]] },
    { id: 'm2', kind: 'helicopter', name: 'IAF helicopter · Yingkiong airdrop', path: [[28.07, 95.33], [28.3, 95.2], [28.63, 95.05]] },
    { id: 'm3', kind: 'team', name: 'NDRF team · Roing riverbank rescue', path: [[28.1, 95.6], [28.12, 95.72], [28.14, 95.84]] },
  ],
  alerts: [
    { id: 'al1', severity: 'danger', title: 'Siang 1.8 m above danger mark at Pasighat', meaning: 'River water is 1.8 metres above the danger mark at the Pasighat gauge.', action: 'Keep riverbank wards within 500 m of the Siang evacuated.', time: '2026-07-07T05:00:00Z' },
    { id: 'al2', severity: 'danger', title: 'Possible landslide-dam upstream on the Siang', meaning: 'Field reports suggest a temporary landslide dam may have formed in the Upper Siang catchment.', action: 'Monitor the gauge for a sudden surge; keep downstream villages on alert for rapid evacuation.', time: '2026-07-07T06:10:00Z' },
    { id: 'al3', severity: 'warning', title: 'Subansiri sensor at Ziro offline', meaning: 'The river gauge at Ziro has stopped reporting.', action: 'Rely on Pasighat and Tezu readings until the sensor is restored.', time: '2026-07-07T04:20:00Z' },
    { id: 'al4', severity: 'info', title: 'Pasighat shelter near capacity', meaning: 'Pasighat Govt HS School shelter is at 82% occupancy.', action: 'Prepare overflow shelter at Roing Community Hall.', time: '2026-07-07T08:00:00Z' },
  ],
  timeline: [
    { hour: -24, text: 'River levels cross the warning mark at Pasighat and Tezu; flood watch issued for Siang and Lohit basins.' },
    { hour: -10, text: 'Evacuation of riverbank villages begins; boats pre-positioned at Pasighat ghat.' },
    { hour: -3, text: 'Field team flags a possible landslide-dam upstream on the Siang.' },
    { hour: 0, text: 'Water enters Boleng village and Pasighat low-lying wards.' },
    { hour: 6, text: 'NDRF and SDRF boats evacuate Pasighat ghat sector; shelter opens at 35% occupancy.' },
    { hour: 15, text: 'IAF sorties begin airdropping food packets to road-cut Yingkiong villages.' },
    { hour: 30, text: 'Water recedes slightly at Tezu; relief convoys reach Roing via the restored link road.' },
    { hour: 52, text: 'BRO begins repairing the damaged Boleng suspension bridge.' },
    { hour: 72, text: 'Focus shifts to disease surveillance in shelters and water-supply restoration.' },
  ],
  incidents: [
    { id: 'i1', time: '2026-07-07T05:30:00Z', location: 'Boleng village', text: 'Family of 4 rescued from rooftop by SDRF boat crew.' },
    { id: 'i2', time: '2026-07-07T06:15:00Z', location: 'Upper Siang catchment', text: 'Landslide-dam watch upstream reported by field survey team.' },
    { id: 'i3', time: '2026-07-07T09:15:00Z', location: 'Dambuk village', text: 'Livestock stranded on high ground; fodder airdrop requested.' },
  ],
  assets: [
    { id: 'as1', name: 'Rescue boats (fleet)', category: 'Boats', status: 'Deployed', pos: [28.07, 95.33], owner: 'SDRF', custodian: 'East Siang District Control Room', requestableBy: 'Deputy Commissioner', qty: 18 },
    { id: 'as2', name: 'High-capacity water pumps', category: 'Pumps', status: 'Available', pos: [27.1, 93.65], owner: 'Fire Services', custodian: 'Itanagar Fire HQ', requestableBy: 'District Administration', qty: 5 },
    { id: 'as3', name: 'Rescue kits', category: 'Equipment', status: 'Deployed', pos: [28.63, 95.05], owner: 'NDRF', custodian: 'Yingkiong forward base', requestableBy: 'NDRF Ops', qty: 32 },
    { id: 'as4', name: 'Mobile medical teams', category: 'Medical', status: 'En-route', pos: [28.07, 95.33], owner: 'Health Dept', custodian: 'CMO East Siang', requestableBy: 'District Administration', qty: 4 },
    { id: 'as5', name: 'Helicopters (IAF)', category: 'Air', status: 'Deployed', pos: [28.07, 95.33], owner: 'IAF', custodian: 'Pasighat ALG', requestableBy: 'State EOC', qty: 2 },
    { id: 'as6', name: 'Relief trucks', category: 'Transport', status: 'En-route', pos: [28.14, 95.84], owner: 'District Administration', custodian: 'District Supply Officer', requestableBy: 'Deputy Commissioner', qty: 11 },
    { id: 'as7', name: 'Food packets', category: 'Relief', status: 'Deployed', pos: [28.07, 95.33], owner: 'District Administration', custodian: 'District Supply Officer', requestableBy: 'Deputy Commissioner', qty: 19000 },
    { id: 'as8', name: 'Drinking water (tankers)', category: 'Relief', status: 'Deployed', pos: [27.92, 96.17], owner: 'District Administration', custodian: 'PHED', requestableBy: 'Deputy Commissioner', qty: 9 },
    { id: 'as9', name: 'Tarpaulins', category: 'Relief', status: 'Available', pos: [27.55, 93.83], owner: 'District Administration', custodian: 'Ziro Supply Office', requestableBy: 'Deputy Commissioner', qty: 3600 },
    { id: 'as10', name: 'Satellite phones', category: 'Comms', status: 'Deployed', pos: [28.07, 95.33], owner: 'State EOC', custodian: 'NDRF Pasighat base', requestableBy: 'EOC Duty Officer', qty: 26 },
    { id: 'as11', name: 'Mule & porter relay teams', category: 'Logistics', status: 'Deployed', pos: [28.3, 95.15], owner: 'District Administration', custodian: 'Boleng Block Office', requestableBy: 'District Administration', qty: 8 },
  ],
  stock: [
    { id: 'st1', name: 'Food packets', pct: 100, hoursLeft: 140, tone: 'success' },
    { id: 'st2', name: 'Drinking water', pct: 100, hoursLeft: 150, tone: 'success' },
    { id: 'st3', name: 'Tarpaulins', pct: 36, hoursLeft: 7, tone: 'danger' },
    { id: 'st4', name: 'Rescue boats', pct: 80, hoursLeft: 50, tone: 'success' },
    { id: 'st5', name: 'Medicines', pct: 100, hoursLeft: 120, tone: 'success' },
  ],
  ndrfTeams: [
    { id: 'nd1', battalion: '1st Battalion NDRF (forward-staged from Guwahati) · Pasighat det.', pos: [28.07, 95.33], responseHrs: 6.5, strength: 40, specialisation: 'Flood rescue', equipment: ['Inflatable boats', 'Rescue kits', 'Life jackets'], task: 'Pasighat ghat sector evacuation', status: 'On-site', rescues: 110 },
    { id: 'nd2', battalion: '1st Battalion NDRF (airlifted via Dibrugarh) · Yingkiong det.', pos: [28.63, 95.05], responseHrs: 9.0, strength: 24, specialisation: 'Flood rescue, medical first responder', equipment: ['Boats', 'Trauma kits'], task: 'Airdrop coordination and shelter triage', status: 'En-route', rescues: 12 },
    { id: 'nd3', battalion: 'Arunachal Pradesh SDRF · Roing det.', pos: [28.14, 95.84], responseHrs: 2.0, strength: 22, specialisation: 'Flood rescue', equipment: ['Boats', 'Pumps'], task: 'Dambuk riverbank evacuation', status: 'On-site', rescues: 58 },
  ],
  agencies: agencyListArunachal('the Arunachal Pradesh flood'),
  commsChannels: commsChannelListArunachal(),
  commsMessages: [
    { id: 'cm1', channelId: 'ch-command', time: '2026-07-07T06:00:00Z', from: 'State EOC', text: 'Possible landslide-dam upstream on the Siang — divert boats and alert downstream villages.', ack: true },
    { id: 'cm2', channelId: 'ch-ndrf', time: '2026-07-07T06:45:00Z', from: 'NDRF Ops', text: 'Pasighat detachment requesting two more boats for the ghat sector; satellite link only, mobile network down.', ack: true },
    { id: 'cm3', channelId: 'ch-tri', time: '2026-07-07T07:30:00Z', from: 'IAF Command Post', text: 'Airdrop sortie to Yingkiong scheduled for 14:00.', ack: false },
    { id: 'cm4', channelId: 'ch-district', time: '2026-07-07T08:15:00Z', from: 'Pasighat Control Room', text: 'Shelter occupancy at 82%; need overflow site confirmed.', ack: true },
  ],
  supplyRoutes: [
    { id: 'sr1', name: 'Pasighat → Along (NH 13)', path: [[28.07, 95.33], [28.15, 95.1], [28.17, 94.8]], status: 'blocked', alternatePath: [[28.07, 95.33], [28.2, 95.2], [28.17, 94.8]] },
    { id: 'sr2', name: 'Tezu → Namsai road', path: [[27.92, 96.17], [27.75, 95.95], [27.6, 95.76]], status: 'open' },
    { id: 'sr3', name: 'Roing → Pasighat link road', path: [[28.14, 95.84], [28.1, 95.6], [28.07, 95.33]], status: 'open' },
  ],
  stagingAreas: [
    { id: 'sa1', name: 'Staging Area — Pasighat ALG', kind: 'staging', pos: [28.07, 95.33] },
    { id: 'sa2', name: 'Relief Camp — Pasighat Govt HS School', kind: 'camp', pos: [28.072, 95.335] },
    { id: 'sa3', name: 'Distribution Point — Tezu town', kind: 'distribution', pos: [27.92, 96.17] },
    { id: 'sa4', name: 'Helipad — Roing', kind: 'helipad', pos: [28.14, 95.84] },
    { id: 'sa5', name: 'ALG — Along', kind: 'helipad', pos: [28.17, 94.8] },
    { id: 'sa6', name: 'ALG — Tuting', kind: 'helipad', pos: [29.13, 94.93] },
    { id: 'sa7', name: 'ALG — Ziro', kind: 'helipad', pos: [27.55, 93.83] },
    { id: 'sa8', name: 'Ghat — Pasighat (Siang)', kind: 'jetty', pos: [28.065, 95.33] },
  ],
  convoys: [
    { id: 'cv1', origin: 'Pasighat depot', destination: 'Yingkiong relief camp', eta: '2026-01-20T10:30:00Z', load: '4 boats + 1 helicopter sortie ferrying food & water', pos: [28.3, 95.2] },
    { id: 'cv2', origin: 'Tezu depot', destination: 'Namsai relief camp', eta: '2026-01-19T22:00:00Z', load: '3 trucks · medicines & tarpaulins', pos: [27.8, 96.0] },
  ],
  cutoffVillages: [
    { id: 'cv-v1', name: 'Boleng village', pos: [28.3, 95.15], people: 1400, access: 'boat', etaHrs: 3 },
    { id: 'cv-v2', name: 'Koyu village (Upper Siang)', pos: [28.55, 95.0], people: 560, access: 'air', etaHrs: 4 },
  ],
  reliefProgress: [
    { district: 'East Siang', familiesIdentified: 4100, familiesReached: 2300, gapSeverity: 'critical' },
    { district: 'Lower Dibang Valley', familiesIdentified: 1200, familiesReached: 740, gapSeverity: 'high' },
    { district: 'Lohit', familiesIdentified: 1700, familiesReached: 1350, gapSeverity: 'medium' },
    { district: 'Upper Siang', familiesIdentified: 900, familiesReached: 820, gapSeverity: 'low' },
  ],
  tempo: tempoTemplate(),
  outcomeKpis: [
    { id: 'o.saved', label: 'Lives saved (estimated)', value: 38, tone: 'success', fmt: 'count' },
    { id: 'o.evac', label: 'People evacuated', value: 15400, tone: 'accent', fmt: 'count' },
    { id: 'o.rtime', label: 'Avg. response time', value: 5.8, unit: 'hrs', tone: 'info', fmt: 'count' },
    { id: 'o.util', label: 'Resource utilisation', value: 69, unit: '%', tone: 'warning', fmt: 'pct' },
  ],
  execCharts: {
    responseTimeByDistrict: [
      { label: 'East Siang', value: 6.5 }, { label: 'Upper Siang', value: 9.0 }, { label: 'Lower Dibang Valley', value: 2.0 },
      { label: 'Lohit', value: 3.4 },
    ],
    rescuesPerHour: [
      { label: 'H+2', value: 6 }, { label: 'H+6', value: 18 }, { label: 'H+12', value: 15 },
      { label: 'H+24', value: 9 }, { label: 'H+48', value: 4 },
    ],
    evacuationProgress: [
      { label: 'T-24', value: 8 }, { label: 'T-12', value: 30 }, { label: 'T-4', value: 58 }, { label: 'T0', value: 78 },
    ],
    suppliesDeliveredVsPlanned: [
      { label: 'Food', delivered: 55, planned: 100 }, { label: 'Water', delivered: 62, planned: 100 },
      { label: 'Tarpaulins', delivered: 36, planned: 100 }, { label: 'Medicines', delivered: 47, planned: 100 },
    ],
    agencyWorkload: [
      { label: 'NDRF', value: 30 }, { label: 'SDRF', value: 26 }, { label: 'Army', value: 9 },
      { label: 'Health', value: 14 }, { label: 'BRO', value: 11 },
    ],
  },
  gaps: [
    { id: 'g1', title: 'Late road clearance delayed the Boleng relief convoy', location: 'Boleng suspension bridge', pos: [28.3, 95.15], impact: 'Relief convoy was held up 7 hours waiting for the bridge approach to be cleared', rootCause: 'BRO clearance team based only at Pasighat, not forward-positioned near Boleng', severity: 'critical' },
    { id: 'g2', title: 'Airlift limited by low cloud cover over Yingkiong', location: 'Upper Siang catchment', pos: [28.63, 95.05], impact: 'Airdrop sorties delayed 8 hours waiting for a weather window', rootCause: 'No alternate mule/porter relay activated while helicopters were grounded', severity: 'high' },
    { id: 'g3', title: 'Communication blackout at Pasighat ghat sector', location: 'Pasighat ghat', pos: [28.065, 95.33], impact: 'Field teams lost contact for 3 hours after the local mobile tower lost power', rootCause: 'No standing satellite-phone backup issued to the ghat-sector team', severity: 'high' },
    { id: 'g4', title: 'Shortage of local rescue volunteers at Dambuk', location: 'Dambuk village', pos: [28.0, 95.75], impact: 'Door-to-door evacuation checks were slower than planned', rootCause: 'No standing Aapda Mitra volunteer roster for Lower Dibang Valley villages', severity: 'medium' },
  ],
  training: [
    { gapId: 'g1', recommendation: 'Forward-position one BRO clearance team at Boleng in addition to Pasighat', kind: 'Drill' },
    { gapId: 'g2', recommendation: 'Pre-plan a mule/porter relay to activate automatically when helicopters are grounded by weather', kind: 'SOP update' },
    { gapId: 'g3', recommendation: 'Issue satellite phones as standard kit to every forward ghat-sector team, not only base camps', kind: 'SOP update' },
    { gapId: 'g4', recommendation: 'Build a standing Aapda Mitra volunteer roster for every riverbank village cluster', kind: 'Joint tri-service exercise' },
  ],
  readiness: (() => {
    const districts = ['East Siang', 'Upper Siang', 'Lower Dibang Valley', 'Lohit', 'Lower Subansiri', 'Papum Pare', 'West Kameng'];
    const agencies = ['NDRF', 'SDRF', 'Army', 'Health', 'District Admin'];
    const rag: ('normal' | 'warning' | 'critical')[] = ['warning', 'normal', 'critical', 'normal', 'warning'];
    const rows: { district: string; agency: string; rag: 'normal' | 'warning' | 'critical' }[] = [];
    districts.forEach((d, di) => agencies.forEach((a, ai) => rows.push({ district: d, agency: a, rag: rag[(di + ai) % rag.length] })));
    return rows;
  })(),
  trainingCalendar: trainingCalendarTemplate(),
  differentlyNextTime: [
    'Forward-position bridge and road clearance teams at more than one point along the Siang corridor.',
    'Pre-plan a mule/porter relay that activates automatically whenever helicopters are grounded by weather.',
    'Issue satellite phones as standard kit for every forward ghat-sector and riverbank team.',
    'Build a standing Aapda Mitra volunteer roster for every riverbank village cluster before monsoon.',
    'Pre-position one NDRF quick-reaction team within Arunachal Pradesh rather than relying solely on airlift from Assam.',
  ],
};
