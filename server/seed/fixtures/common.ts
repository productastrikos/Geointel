import type { AgencyRow, CommsChannel, TempoItem } from '@shared';

export function agencyList(hazardLabel: string): AgencyRow[] {
  return [
    { name: 'NDRF', role: 'Lead HADR coordination, search & rescue, flood/collapse rescue', tasks: `Commanding ${hazardLabel} rescue operations across affected districts`, liaison: 'DIG Ops, NDRF HQ · [VERIFY]' },
    { name: 'Indian Army', role: 'Mass rescue, engineering support, column deployment', tasks: 'Column movement to cut-off areas, bridging and route clearance', liaison: 'Col GS, nearest Command HQ · [VERIFY]' },
    { name: 'Indian Navy', role: 'Coastal rescue, diving teams, ship-borne relief', tasks: 'Ships on standby for coastal evacuation and relief supply', liaison: 'Staff Officer (Ops), Naval Command · [VERIFY]' },
    { name: 'Indian Air Force', role: 'Air evacuation, airdrop of relief material, helicopter rescue', tasks: 'Helicopter sorties for casualty evacuation and airdrops to cut-off villages', liaison: 'Command Post, nearest Air Force Station · [VERIFY]' },
    { name: 'Indian Coast Guard', role: 'Search and rescue at sea, coastal patrol', tasks: 'Patrol and rescue along the coastline, fishermen safety advisory', liaison: 'Regional Commander, Coast Guard · [VERIFY]' },
    { name: 'SDRF', role: 'State-level first response, local search and rescue', tasks: 'First responders in district headquarters, shelter management support', liaison: 'Commandant, SDRF · [VERIFY]' },
    { name: 'State Police', role: 'Law and order, evacuation enforcement, traffic control', tasks: 'Evacuation enforcement in vulnerable zones, security at relief camps', liaison: 'SP Control Room · [VERIFY]' },
    { name: 'Home Guards', role: 'Local volunteer support for evacuation and shelters', tasks: 'Shelter management, crowd control, local guidance', liaison: 'District Home Guard Commandant · [VERIFY]' },
    { name: 'Fire Services', role: 'Fire and rescue, debris and structural hazards', tasks: 'Structural fire risk mitigation, debris cutting support', liaison: 'Chief Fire Officer · [VERIFY]' },
    { name: 'Health Department', role: 'Medical response, trauma care, disease surveillance', tasks: 'Mobile medical units, trauma stabilisation, epidemic watch in shelters', liaison: 'CMO, District Health Office · [VERIFY]' },
    { name: 'Civil Administration', role: 'Overall command, resource mobilisation, public communication', tasks: 'District Collector chairing the Emergency Operations Centre', liaison: 'District Collector / DM · [VERIFY]' },
  ];
}

export function commsChannelList(): CommsChannel[] {
  return [
    { id: 'ch-command', name: 'Command — State EOC', fallback: 'Satellite', priority: 'Flash' },
    { id: 'ch-ndrf', name: 'NDRF Operations', fallback: 'VHF', priority: 'Flash' },
    { id: 'ch-tri', name: 'Army / Navy / IAF / Coast Guard', fallback: 'Satellite', priority: 'Priority' },
    { id: 'ch-district', name: 'District Control Rooms', fallback: 'VHF', priority: 'Priority' },
    { id: 'ch-health', name: 'Health Department', fallback: 'Mobile', priority: 'Priority' },
    { id: 'ch-utilities', name: 'Power / Telecom / Water Utilities', fallback: 'HAM', priority: 'Routine' },
  ];
}

export function agencyListArunachal(hazardLabel: string): AgencyRow[] {
  return [
    { name: 'NDRF', role: 'Lead HADR coordination, search & rescue — staged and airlifted into the state', tasks: `Commanding ${hazardLabel} rescue operations; teams flown or driven in from the nearest mainland battalion`, liaison: 'DIG Ops, NDRF HQ · [VERIFY]' },
    { name: 'Arunachal Pradesh SDRF', role: 'State-level first response, local search and rescue', tasks: 'First responders at district headquarters, shelter management support', liaison: 'Commandant, Arunachal SDRF · [VERIFY]' },
    { name: 'Indian Army', role: 'Mass rescue, engineering support, column and air-tasking support in mountain terrain', tasks: 'Column movement on hill roads, bridging, helicopter tasking support', liaison: 'Col GS, nearest Command HQ · [VERIFY]' },
    { name: 'Assam Rifles', role: 'Border-area first responder, local area familiarity, route security', tasks: 'First-responder support from forward posts and border-adjacent villages', liaison: 'Sector HQ, Assam Rifles · [VERIFY]' },
    { name: 'ITBP', role: 'High-altitude search and rescue, border-post evacuation support', tasks: 'High-altitude rescue support near the international border', liaison: 'Sector HQ, ITBP · [VERIFY]' },
    { name: 'Indian Air Force', role: 'Air evacuation, relief airdrop, helicopter rescue to remote ALGs', tasks: 'Helicopter sorties and fixed-wing airdrops to Advanced Landing Grounds and cut-off villages', liaison: 'Command Post, nearest Air Force Station · [VERIFY]' },
    { name: 'Border Roads Organisation (BRO)', role: 'Road and bridge clearance, debris removal on hill highways', tasks: 'Heavy-machinery debris clearance and emergency road/bridge repair', liaison: 'Chief Engineer, BRO Project · [VERIFY]' },
    { name: 'State Police', role: 'Law and order, evacuation enforcement, traffic control', tasks: 'Evacuation enforcement, security at relief camps and staging areas', liaison: 'SP Control Room · [VERIFY]' },
    { name: 'Health Department', role: 'Medical response, trauma care, disease surveillance', tasks: 'Mobile medical teams, trauma stabilisation, epidemic watch in shelters', liaison: 'CMO, District Health Office · [VERIFY]' },
    { name: 'District Administration', role: 'Overall command, resource mobilisation, public communication', tasks: 'District Deputy Commissioner chairing the Emergency Operations Centre', liaison: 'Deputy Commissioner · [VERIFY]' },
  ];
}

export function commsChannelListArunachal(): CommsChannel[] {
  return [
    { id: 'ch-command', name: 'Command — State EOC', fallback: 'Satellite', priority: 'Flash' },
    { id: 'ch-ndrf', name: 'NDRF / Army Operations', fallback: 'Satellite', priority: 'Flash' },
    { id: 'ch-tri', name: 'Army / Assam Rifles / ITBP / IAF', fallback: 'VHF', priority: 'Priority' },
    { id: 'ch-district', name: 'District Control Rooms', fallback: 'VHF', priority: 'Priority' },
    { id: 'ch-health', name: 'Health Department', fallback: 'Satellite', priority: 'Priority' },
    { id: 'ch-utilities', name: 'Power / Telecom / Water Utilities', fallback: 'HAM', priority: 'Routine' },
  ];
}

export function tempoTemplate(): TempoItem[] {
  return [
    { phase: 'Search & Rescue', startHr: -24, endHr: 24, tone: 'danger' },
    { phase: 'Relief', startHr: 6, endHr: 48, tone: 'warning' },
    { phase: 'Restoration', startHr: 24, endHr: 60, tone: 'info' },
    { phase: 'Recovery', startHr: 48, endHr: 72, tone: 'success' },
  ];
}

export function trainingCalendarTemplate(): { month: string; activity: string }[] {
  return [
    { month: 'Jan', activity: 'District-level tabletop exercise with Civil Administration and NDRF' },
    { month: 'Mar', activity: 'Joint tri-service HADR drill (Army / Navy / IAF / Coast Guard)' },
    { month: 'May', activity: 'Pre-season early-warning dissemination drill (coastal/riverine districts)' },
    { month: 'Jul', activity: 'Aapda Mitra and village volunteer refresher training' },
    { month: 'Sep', activity: 'Shelter management and WASH training for Home Guards and SDRF' },
    { month: 'Nov', activity: 'Comms-failure drill: VHF / satellite / HAM fallback exercise' },
  ];
}
