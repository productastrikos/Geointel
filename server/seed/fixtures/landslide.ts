import type { ScenarioData } from '@shared';
import { agencyListArunachal, commsChannelListArunachal, tempoTemplate, trainingCalendarTemplate } from './common.js';

export const landslide: Omit<ScenarioData, 'kpis'> = {
  hazard: 'landslide',
  title: 'Monsoon Landslides — Sela Pass & Trans-Arunachal Highway Corridor',
  region: 'Arunachal Pradesh · Tawang, West Kameng, Dibang Valley, Kamle & Lower Subansiri hill roads',
  narrative:
    'Heavy monsoon rainfall has triggered multiple slope failures along the Sela Pass corridor and the Trans-Arunachal Highway (NH-13), cutting off Tawang and hill villages between West Kameng, Dibang Valley and the Kamle hill roads under rock and mud.',
  lessonsLearned:
    'Lessons-learned context only (not this exercise\'s data): Arunachal\'s single-road hill corridors have repeatedly shown that slope-failure risk peaks a few hours after the heaviest rainfall, and that villages beyond the last mobile tower need a standing air or mule-track evacuation option, not just road clearance. All figures on this screen are exercise estimates.',
  districts: [
    { name: 'Tawang', center: [27.59, 91.86], populationAffected: 4200, severity: 'critical' },
    { name: 'West Kameng (Bomdila / Sela Pass)', center: [27.27, 92.42], populationAffected: 5600, severity: 'critical' },
    { name: 'Dibang Valley (Anini)', center: [28.8, 95.85], populationAffected: 1800, severity: 'high' },
    { name: 'Kamle (Raga)', center: [27.9, 93.75], populationAffected: 2100, severity: 'medium' },
    { name: 'Lower Subansiri hill roads', center: [27.55, 93.83], populationAffected: 2600, severity: 'medium' },
  ],
  center: [28.0, 94.5],
  zoom: 7,
  footprint: {
    kind: 'landslide',
    zones: [
      { center: [27.5, 92.11], radiusKm: 6, label: 'Active slide zone — Sela Pass corridor' },
      { center: [27.35, 92.3], radiusKm: 5, label: 'Active slide zone — NH-13 near Bomdila' },
      { center: [28.75, 95.8], radiusKm: 5, label: 'Watch zone — Anini–Roing road' },
      { center: [27.9, 93.75], radiusKm: 4, label: 'Watch zone — Kamle hill road' },
    ],
  },
  sensors: [
    { id: 's-tilt-1', kind: 'tilt', name: 'Slope tilt sensor — Sela Pass km 18', pos: [27.5, 92.11], status: 'live', reading: 'Movement 2.8 mm/hr' },
    { id: 's-tilt-2', kind: 'tilt', name: 'Extensometer — NH-13 near Bomdila', pos: [27.3, 92.35], status: 'live', reading: 'Movement 1.4 mm/hr' },
    { id: 's-tilt-3', kind: 'tilt', name: 'Soil-moisture sensor — Anini–Roing road', pos: [28.75, 95.8], status: 'live', reading: '92% saturation' },
    { id: 's-rain-1', kind: 'rain', name: 'Tawang rain gauge', pos: [27.59, 91.86], status: 'live', reading: '156 mm/24h' },
    { id: 's-rain-2', kind: 'rain', name: 'Bomdila rain gauge', pos: [27.27, 92.42], status: 'offline' },
    { id: 'cam1', kind: 'cctv', name: 'CAM-01 · Sela Pass — Active rockfall camera', pos: [28.3, 94.8], status: 'live' },
    { id: 'cam2', kind: 'cctv', name: 'CAM-02 · NH-13 Bomdila — Debris cascade camera', pos: [27.3, 92.1], status: 'live', credit: '@NikhilReports via X' },
    { id: 'cam3', kind: 'cctv', name: 'CAM-03 · Dirang Valley — Bridge visibility camera', pos: [27.8, 94.2], status: 'live', credit: 'Social media' },
    { id: 's-drone-1', kind: 'drone', name: 'Drone — debris field survey, Sela Pass', pos: [27.5, 92.11], status: 'live', reading: 'Survey in progress' },
  ],
  settlements: [
    { id: 'v1', name: 'Jang village (Tawang approach)', pos: [27.52, 91.93], kind: 'village', population: 650 },
    { id: 'v2', name: 'Dirang village', pos: [27.36, 92.24], kind: 'village', population: 900 },
    { id: 't1', name: 'Tawang town', pos: [27.59, 91.86], kind: 'town', population: 11200 },
    { id: 't2', name: 'Bomdila town', pos: [27.27, 92.42], kind: 'town', population: 8500 },
    { id: 'h1', name: 'District Hospital, Bomdila', pos: [27.27, 92.42], kind: 'hospital' },
    { id: 'sh1', name: 'Relief Camp — Tawang Govt Higher Secondary School', pos: [27.59, 91.86], kind: 'school-shelter', occupancy: 55 },
    { id: 'sh2', name: 'Relief Camp — Dirang Community Hall', pos: [27.36, 92.24], kind: 'shelter', occupancy: 40 },
  ],
  roads: [
    { id: 'r1', kind: 'road', name: 'NH-13 Sela Pass section', path: [[27.45, 92.0], [27.5, 92.11], [27.55, 92.2]], status: 'blocked' },
    { id: 'r2', kind: 'road', name: 'Bomdila–Dirang road', path: [[27.27, 92.42], [27.31, 92.33], [27.36, 92.24]], status: 'damaged' },
    { id: 'r3', kind: 'road', name: 'Anini–Roing road', path: [[28.8, 95.85], [28.55, 95.85], [28.14, 95.84]], status: 'blocked' },
    { id: 'b1', kind: 'bridge', name: 'Suspension bridge near Dirang', path: [[27.36, 92.24], [27.37, 92.25]], status: 'damaged' },
  ],
  infraPoints: [
    { id: 'hp1', kind: 'helipad', name: 'Helipad — Tawang', pos: [27.59, 91.86], status: 'open' },
    { id: 'hp2', kind: 'helipad', name: 'Helipad — Bomdila', pos: [27.27, 92.42], status: 'open' },
  ],
  utilities: [
    { district: 'Tawang', power: 42, telecom: 30, water: 60 },
    { district: 'West Kameng', power: 50, telecom: 38, water: 65 },
    { district: 'Dibang Valley', power: 28, telecom: 18, water: 55 },
  ],
  movingAssets: [
    { id: 'm1', kind: 'helicopter', name: 'IAF helicopter · Tawang airdrop', path: [[27.3, 92.0], [27.4, 91.95], [27.59, 91.86]] },
    { id: 'm2', kind: 'team', name: 'NDRF/Army team · Sela Pass debris clearance', path: [[27.42, 91.98], [27.46, 92.04], [27.5, 92.11]] },
    { id: 'm3', kind: 'vehicle', name: 'BRO earthmover convoy · Bomdila', path: [[27.2, 92.38], [27.24, 92.4], [27.27, 92.42]] },
  ],
  alerts: [
    { id: 'al1', severity: 'danger', title: 'Active slope movement at Sela Pass km 18', meaning: 'The slope above NH-13 near Sela Pass is moving at 2.8 mm/hour — above the safe threshold.', action: 'Keep the 600 m stretch below the slope closed to all traffic and foot movement.', time: '2026-07-19T05:00:00Z' },
    { id: 'al2', severity: 'danger', title: 'NH-13 blocked by debris near Bomdila', meaning: 'A landslide has buried roughly 70 metres of NH-13 near Bomdila under rock and mud.', action: 'Divert all movement to the Dirang link road; deploy BRO earthmovers.', time: '2026-07-19T05:40:00Z' },
    { id: 'al3', severity: 'warning', title: 'Bomdila rain gauge offline', meaning: 'The Bomdila automatic rain gauge has stopped reporting.', action: 'Rely on Tawang readings; field team to inspect once conditions allow.', time: '2026-07-19T04:20:00Z' },
    { id: 'al4', severity: 'warning', title: 'VHF repeater down at Sela Pass', meaning: 'The Sela Pass VHF repeater has lost power, cutting radio contact with forward teams.', action: 'Switch forward teams to satellite phones until the repeater is restored.', time: '2026-07-19T06:50:00Z' },
    { id: 'al5', severity: 'info', title: 'Tawang shelter at 55% occupancy', meaning: 'The Tawang Govt HSS shelter has room for more evacuated families.', action: 'Continue routing Jang village evacuees here.', time: '2026-07-19T07:10:00Z' },
  ],
  timeline: [
    { hour: -24, text: 'Heavy rainfall warning issued for Tawang, West Kameng and Dibang Valley districts.' },
    { hour: -8, text: 'Slope tilt sensor at Sela Pass km 18 crosses the warning threshold.' },
    { hour: 0, text: 'Landslide buries NH-13 near Bomdila; Jang village cut off.' },
    { hour: 2, text: 'NDRF/Army team dispatched from Tawang forward base; BRO earthmovers mobilised.' },
    { hour: 7, text: 'Sela Pass VHF repeater goes down; forward teams switch to satellite phones.' },
    { hour: 11, text: 'Helicopter sortie airdrops food and medical supplies to Jang village.' },
    { hour: 26, text: 'Debris clearance on NH-13 roughly 35% complete.' },
    { hour: 50, text: 'Single-lane traffic restored on NH-13; convoys begin moving relief material.' },
    { hour: 72, text: 'Geological survey team assesses residual slope risk before reopening fully.' },
  ],
  incidents: [
    { id: 'i1', time: '2026-07-19T05:45:00Z', location: 'Sela Pass km 18', text: 'No casualties reported; one vehicle narrowly avoided the debris flow.' },
    { id: 'i2', time: '2026-07-19T06:30:00Z', location: 'Jang village', text: 'Village confirms 650 residents safe but without road access.' },
    { id: 'i3', time: '2026-07-19T11:00:00Z', location: 'Dirang', text: 'Minor secondary slip reported; road team pausing clearance work until assessed.' },
  ],
  assets: [
    { id: 'as1', name: 'Earthmovers / excavators', category: 'Heavy equipment', status: 'Deployed', pos: [27.3, 92.35], owner: 'Border Roads Org.', custodian: 'BRO Bomdila', requestableBy: 'District Administration', qty: 5 },
    { id: 'as2', name: 'Rescue kits', category: 'Equipment', status: 'Available', pos: [27.59, 91.86], owner: 'NDRF', custodian: 'Tawang forward base', requestableBy: 'NDRF Ops', qty: 22 },
    { id: 'as3', name: 'Mobile medical teams', category: 'Medical', status: 'En-route', pos: [27.5, 92.11], owner: 'Health Dept', custodian: 'CMO West Kameng', requestableBy: 'District Administration', qty: 3 },
    { id: 'as4', name: 'Helicopters (IAF)', category: 'Air', status: 'Deployed', pos: [27.59, 91.86], owner: 'IAF', custodian: 'Forward helipad Tawang', requestableBy: 'State EOC', qty: 2 },
    { id: 'as5', name: 'Satellite phones', category: 'Comms', status: 'Deployed', pos: [27.5, 92.11], owner: 'State EOC', custodian: 'NDRF Tawang base', requestableBy: 'EOC Duty Officer', qty: 16 },
    { id: 'as6', name: 'Food packets', category: 'Relief', status: 'Deployed', pos: [27.52, 91.93], owner: 'District Administration', custodian: 'District Supply Officer', requestableBy: 'District Administration', qty: 3200 },
    { id: 'as7', name: 'Tarpaulins', category: 'Relief', status: 'Available', pos: [27.27, 92.42], owner: 'District Administration', custodian: 'Bomdila Supply Office', requestableBy: 'District Administration', qty: 700 },
    { id: 'as8', name: 'Mule & porter relay teams', category: 'Logistics', status: 'Deployed', pos: [27.45, 92.0], owner: 'District Administration', custodian: 'Sela Pass Block Office', requestableBy: 'District Administration', qty: 6 },
  ],
  stock: [
    { id: 'st1', name: 'Food packets', pct: 100, hoursLeft: 240, tone: 'success' },
    { id: 'st2', name: 'Drinking water', pct: 100, hoursLeft: 250, tone: 'success' },
    { id: 'st3', name: 'Rescue kits', pct: 60, hoursLeft: 20, tone: 'warning' },
    { id: 'st4', name: 'Medicines', pct: 100, hoursLeft: 230, tone: 'success' },
  ],
  ndrfTeams: [
    { id: 'nd1', battalion: '1st Battalion NDRF (airlifted via Tezpur) · Tawang det.', pos: [27.59, 91.86], responseHrs: 8.0, strength: 32, specialisation: 'Collapsed-structure & debris search & rescue', equipment: ['Cutting tools', 'Search cameras', 'Rope rescue kit'], task: 'Sela Pass debris clearance support', status: 'En-route', rescues: 14 },
    { id: 'nd2', battalion: 'Arunachal Pradesh SDRF · Bomdila det.', pos: [27.27, 92.42], responseHrs: 2.5, strength: 20, specialisation: 'Medical first responder', equipment: ['Trauma kits', 'Stretchers'], task: 'Shelter medical support', status: 'On-site', rescues: 9 },
    { id: 'nd3', battalion: 'Assam Rifles (forward post) · Dirang det.', pos: [27.36, 92.24], responseHrs: 1.0, strength: 18, specialisation: 'First responder, route security', equipment: ['First-aid kits', 'Route-clearance tools'], task: 'Debris-site cordon and first aid', status: 'On-site', rescues: 6 },
  ],
  agencies: agencyListArunachal('the Arunachal Pradesh landslides'),
  commsChannels: commsChannelListArunachal(),
  commsMessages: [
    { id: 'cm1', channelId: 'ch-command', time: '2026-07-19T06:00:00Z', from: 'State EOC', text: 'NH-13 closed both directions near Bomdila. Confirm Jang village status.', ack: true },
    { id: 'cm2', channelId: 'ch-ndrf', time: '2026-07-19T06:40:00Z', from: 'NDRF Ops', text: 'Tawang detachment en-route to debris site with cutting tools; satellite link only.', ack: true },
    { id: 'cm3', channelId: 'ch-tri', time: '2026-07-19T09:00:00Z', from: 'IAF Command Post', text: 'Helicopter sortie scheduled for Jang village airdrop at 10:00.', ack: false },
  ],
  supplyRoutes: [
    { id: 'sr1', name: 'Tawang → Bomdila (NH-13 via Sela Pass)', path: [[27.59, 91.86], [27.5, 92.0], [27.27, 92.42]], status: 'blocked', alternatePath: [[27.59, 91.86], [27.55, 91.95], [27.4, 92.2], [27.27, 92.42]] },
    { id: 'sr2', name: 'Bomdila → Dirang road', path: [[27.27, 92.42], [27.31, 92.33], [27.36, 92.24]], status: 'open' },
  ],
  stagingAreas: [
    { id: 'sa1', name: 'Staging Area — Tawang', kind: 'staging', pos: [27.59, 91.86] },
    { id: 'sa2', name: 'Relief Camp — Tawang Govt HSS', kind: 'camp', pos: [27.59, 91.86] },
    { id: 'sa3', name: 'Helipad — Bomdila', kind: 'helipad', pos: [27.27, 92.42] },
    { id: 'sa4', name: 'ALG — Mechuka', kind: 'helipad', pos: [28.63, 94.26] },
  ],
  convoys: [
    { id: 'cv1', origin: 'Bomdila depot', destination: 'Jang village (airdrop)', eta: '2026-01-13T10:00:00Z', load: 'Helicopter · food & medical supplies', pos: [27.4, 91.95] },
  ],
  cutoffVillages: [
    { id: 'cv-v1', name: 'Jang village', pos: [27.52, 91.93], people: 650, access: 'air', etaHrs: 1 },
    { id: 'cv-v2', name: 'Dirang village', pos: [27.36, 92.24], people: 900, access: 'road', etaHrs: 6 },
  ],
  reliefProgress: [
    { district: 'Tawang', familiesIdentified: 1100, familiesReached: 700, gapSeverity: 'high' },
    { district: 'West Kameng', familiesIdentified: 1400, familiesReached: 1150, gapSeverity: 'medium' },
    { district: 'Dibang Valley', familiesIdentified: 400, familiesReached: 360, gapSeverity: 'low' },
  ],
  tempo: tempoTemplate(),
  outcomeKpis: [
    { id: 'o.saved', label: 'Lives saved (estimated)', value: 10, tone: 'success', fmt: 'count' },
    { id: 'o.evac', label: 'People evacuated', value: 2100, tone: 'accent', fmt: 'count' },
    { id: 'o.rtime', label: 'Avg. response time', value: 3.8, unit: 'hrs', tone: 'info', fmt: 'count' },
    { id: 'o.util', label: 'Resource utilisation', value: 64, unit: '%', tone: 'warning', fmt: 'pct' },
  ],
  execCharts: {
    responseTimeByDistrict: [
      { label: 'Tawang', value: 8.0 }, { label: 'West Kameng', value: 2.5 }, { label: 'Dibang Valley', value: 5.5 },
    ],
    rescuesPerHour: [
      { label: 'H+2', value: 2 }, { label: 'H+6', value: 7 }, { label: 'H+12', value: 5 }, { label: 'H+24', value: 2 },
    ],
    evacuationProgress: [
      { label: 'T-8', value: 15 }, { label: 'T0', value: 48 }, { label: 'T+12', value: 75 }, { label: 'T+24', value: 90 },
    ],
    suppliesDeliveredVsPlanned: [
      { label: 'Food', delivered: 70, planned: 100 }, { label: 'Water', delivered: 76, planned: 100 },
      { label: 'Rescue kits', delivered: 60, planned: 100 }, { label: 'Medicines', delivered: 52, planned: 100 },
    ],
    agencyWorkload: [
      { label: 'NDRF', value: 24 }, { label: 'BRO', value: 22 }, { label: 'Assam Rifles', value: 16 },
      { label: 'SDRF', value: 14 }, { label: 'Health', value: 10 },
    ],
  },
  gaps: [
    { id: 'g1', title: 'No standing air-evacuation plan for single-road hamlets', location: 'Jang village', pos: [27.52, 91.93], impact: 'First airdrop took 11 hours to arrange', rootCause: 'Helicopter tasking requested ad hoc rather than pre-planned for single-road villages', severity: 'high' },
    { id: 'g2', title: 'Debris clearance equipment arrived late at Sela Pass', location: 'NH-13, Sela Pass', pos: [27.5, 92.11], impact: 'BRO earthmovers took over 3 hours to reach the site from Bomdila', rootCause: 'Heavy equipment based at one depot instead of two forward points', severity: 'high' },
    { id: 'g3', title: 'Communication blackout at Sela Pass VHF repeater', location: 'Sela Pass', pos: [27.5, 92.11], impact: 'Field teams lost contact for 3 hours when the repeater lost power', rootCause: 'No backup power on the Sela Pass VHF repeater', severity: 'critical' },
    { id: 'g4', title: 'Slope sensor coverage gap in Dibang Valley', location: 'Anini–Roing road', pos: [28.8, 95.85], impact: 'No tilt-sensor data available for the Anini–Roing watch zone', rootCause: 'Sensor network concentrated on NH-13, not extended to all watch zones', severity: 'medium' },
  ],
  training: [
    { gapId: 'g1', recommendation: 'Pre-plan a standing air-evacuation roster for every single-road hill hamlet', kind: 'SOP update' },
    { gapId: 'g2', recommendation: 'Forward-position one earthmover team at Dirang in addition to Bomdila', kind: 'Drill' },
    { gapId: 'g3', recommendation: 'Put backup power on every forward VHF repeater along the Sela Pass corridor', kind: 'SOP update' },
    { gapId: 'g4', recommendation: 'Extend slope tilt-sensor coverage to all watch zones, not only active slide zones', kind: 'Early-warning drill' },
  ],
  readiness: (() => {
    const districts = ['Tawang', 'West Kameng', 'Dibang Valley', 'Kamle', 'Lower Subansiri'];
    const agencies = ['NDRF', 'Assam Rifles', 'BRO', 'Health', 'District Admin'];
    const rag: ('normal' | 'warning' | 'critical')[] = ['normal', 'warning', 'normal', 'critical', 'normal'];
    const rows: { district: string; agency: string; rag: 'normal' | 'warning' | 'critical' }[] = [];
    districts.forEach((d, di) => agencies.forEach((a, ai) => rows.push({ district: d, agency: a, rag: rag[(di + ai) % rag.length] })));
    return rows;
  })(),
  trainingCalendar: trainingCalendarTemplate(),
  differentlyNextTime: [
    'Pre-plan standing air-evacuation for every single-road hill hamlet before monsoon.',
    'Forward-position heavy clearance equipment at two points along the corridor, not one central depot.',
    'Put backup power on every forward VHF repeater so blackouts do not follow every power cut.',
    'Extend slope tilt-sensor coverage to all watch zones, not only the busiest highway stretch.',
    'Keep a satellite-phone-equipped liaison in every hamlet beyond the last mobile tower.',
  ],
};
