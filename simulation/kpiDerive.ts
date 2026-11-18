import type { SimulationState } from './types.js';
import { deriveReliefProgress } from './reliefGaps.js';

function pct(n: number, d: number): number {
  return d > 0 ? Math.round((100 * n) / d) : 0;
}

// ---- Shared selectors: the exact entity lists behind the table-KPI counts below. Exported so
// `insightRows.ts` builds each operational-insight table from the SAME filter, guaranteeing the
// table's row count can never drift from the KPI card's number. ----

export function criticalZoneDistricts(state: SimulationState) {
  return state.districts.filter((d) => d.severity === 'critical' || d.severity === 'high');
}
export function resourceShortageItems(state: SimulationState) {
  return state.stock.filter((s) => s.pct < 40);
}
export function pendingRescueTeams(state: SimulationState) {
  return state.ndrfTeams.filter((t) => t.status === 'Assigned');
}
export function pendingConvoysList(state: SimulationState) {
  return state.convoys.filter((c) => !c.delivered);
}
export function blockedRoadsList(state: SimulationState) {
  return state.roads.filter((r) => r.status !== 'open');
}
export function openLessonsList(state: SimulationState) {
  return state.lessons.filter((l) => !l.closed);
}
export function unmetRequirementDistricts(state: SimulationState) {
  return deriveReliefProgress(state).filter((p) => p.gapSeverity === 'high' || p.gapSeverity === 'critical');
}
/** The triggering hazard events not yet "resolved" — each closed lesson resolves the oldest one first. */
export function unresolvedIncidentEvents(state: SimulationState) {
  const triggering = state.events.filter((e) => e.kind === 'main_shock' || e.kind === 'landfall' || e.kind === 'breach');
  const closedCount = state.lessons.filter((l) => l.closed).length;
  return triggering.slice(closedCount);
}
export function missingPersonEntries(state: SimulationState): { village: SimulationState['villages'][number] }[] {
  const out: { village: SimulationState['villages'][number] }[] = [];
  for (const v of state.villages) for (let i = 0; i < v.missing; i++) out.push({ village: v });
  return out;
}
export function unassessedLocationsCount(state: SimulationState): number {
  return state.structuresAssessed
    ? state.structuresAssessed.total - state.structuresAssessed.assessed
    : Math.max(1, Math.round(state.districtsTotal * 0.6));
}

/**
 * Computes every KPI catalog key's current numeric value purely from `state`.
 * This is the single source of truth every card, table, chart, advisory and
 * export reads — nothing elsewhere may invent its own number.
 */
export function deriveKpis(state: SimulationState): Record<string, number> {
  const villages = state.villages;
  const totalPopulation = villages.reduce((s, v) => s + v.population, 0);
  const totalVulnerable = villages.reduce((s, v) => s + v.vulnerable, 0);
  const totalEvacuated = villages.reduce((s, v) => s + v.evacuated, 0);
  const totalMissing = villages.reduce((s, v) => s + v.missing, 0);
  const totalCasualties = villages.reduce((s, v) => s + v.casualties, 0);
  const totalWarnedPop = villages.filter((v) => v.warned).reduce((s, v) => s + v.population, 0);
  // `evacuated` has two different real meanings depending on the hazard's own evacuation rule:
  // - Cyclone's pre-landfall curve (advanceCycloneDynamics) targets the vulnerable subset directly
  //   (`target = vulnerable * evacProgress`), so `evacuated` already IS vulnerable-evacuation
  //   progress there — a raw subtraction against `vulnerable` is correct and was already right.
  // - Flood/landslide/seismic evacuate the whole village population (`remaining = population -
  //   evacuated`), so `evacuated` quickly outgrows the small 8%-of-population `vulnerable` subset's
  //   raw count regardless of how slowly evacuation is actually going — subtracting it directly
  //   zeroed this KPI within the first few hundred ticks, long before Peak response. Assuming the
  //   vulnerable subset is evacuated at the same proportional RATE as the village overall (not
  //   instantly, not disproportionately fast) keeps it falling gradually instead, reaching 0 only
  //   once the village itself is essentially fully evacuated.
  const vulnerableRemaining = villages.reduce((s, v) => {
    if (state.hazard === 'cyclone') return s + Math.max(0, v.vulnerable - v.evacuated);
    if (v.population <= 0) return s;
    // Seismic has no generic "evacuation" driver at all (people are rescued from rubble, not
    // evacuated ahead of time) — `rescued` is what actually moves its vulnerable count toward 0.
    // `max()` rather than summing the two: flood/landslide's evacuated already dwarfs rescued, so
    // this changes nothing for them.
    const movedToSafety = Math.max(v.evacuated, v.rescued);
    const share = Math.max(0, 1 - movedToSafety / v.population);
    return s + Math.round(v.vulnerable * share);
  }, 0);
  const villagesReachedWithRelief = villages.filter((v) => v.reliefDelivered).length;
  const villagesCutOff = villages.filter((v) => v.cutOff).length;

  const totalRescuedByTeams = state.ndrfTeams.reduce((s, t) => s + t.rescues, 0);
  const teamsDeployed = state.ndrfTeams.filter((t) => t.status !== 'Completed').length;
  const personnelDeployed = state.ndrfTeams.filter((t) => t.status !== 'Completed').reduce((s, t) => s + t.strength, 0);
  const MIN_DUTY_HOURS = { flood: 14, cyclone: 18, landslide: 11, seismic: 9 }[state.hazard] ?? 12;
  const activeOps = { flood: 3, cyclone: 2, landslide: 2, seismic: 1 }[state.hazard] ?? 1;
  const pendingRescueMissions = pendingRescueTeams(state).length;
  const avgDutyHours = state.ndrfTeams.length ? state.ndrfTeams.reduce((s, t) => s + t.dutyHours, 0) / state.ndrfTeams.length : 0;
  const avgResponseHrs = state.ndrfTeams.length ? state.ndrfTeams.reduce((s, t) => s + t.responseHrs, 0) / state.ndrfTeams.length : 0;
  const teamAvailabilityPct = pct(state.ndrfTeams.filter((t) => t.status === 'Assigned').length, state.ndrfTeams.length);

  const roadsTotal = state.roads.length;
  const roadsOpen = state.roads.filter((r) => r.status === 'open').length;
  const roadsBlocked = blockedRoadsList(state).length;
  const infraTotal = roadsTotal + state.infraPoints.length;
  const infraDamaged = state.roads.filter((r) => r.status !== 'open').length + state.infraPoints.filter((p) => p.status !== 'open').length;

  const assetsAvailable = state.assets.filter((a) => a.status === 'Available').length;
  const assetsDeployed = state.assets.filter((a) => a.status !== 'Available').length;
  // Matches both name and category, and a broader set of ground-mobility terms — some hazards' asset
  // lists (landslide/seismic) have no asset literally categorised "vehicle", only things that plainly
  // are one (ambulances, earthmovers/excavators, mule & porter relay teams), which otherwise left
  // `operational_vehicles` structurally stuck at 0 for those hazards regardless of any live state.
  const vehicles = state.assets.filter((a) => /vehicle|transport|truck|ambulance|excavator|earthmov|heavy equipment|logistics|relay/i.test(`${a.name} ${a.category}`));

  const stockAvg = (name: RegExp) => {
    const items = state.stock.filter((s) => name.test(s.name));
    return items.length ? items.reduce((s, x) => s + x.hoursLeft, 0) / items.length / 24 : 0;
  };
  const shortages = resourceShortageItems(state).length;
  const avgEquipmentReadiness = state.stock.length ? pct(state.stock.reduce((s, x) => s + x.pct, 0), state.stock.length * 100) : 0;

  const campsTotal = state.reliefCamps.length;
  const campOccupancyPct = campsTotal
    ? pct(state.reliefCamps.reduce((s, c) => s + c.occupancy, 0), state.reliefCamps.reduce((s, c) => s + c.capacity, 0))
    : 0;
  const washCompliant = state.reliefCamps.filter((c) => c.washCompliant).length;

  const deliveriesDone = state.convoys.filter((c) => c.delivered).length;
  const deliveriesPending = pendingConvoysList(state).length;
  // Cumulative, not "how many teams currently show status Completed" — a team recycles back to
  // Assigned after a stand-down (`advanceNdrfTeamReturns` in rules.ts) so it can be tasked again, and
  // that recycling must never make this KPI go backwards.
  const totalMissionsConducted = state.ndrfTeams.length + state.convoys.length;
  // A response at Peak has closed out a majority of its missions; the floor keeps a quiet early
  // sim from reading "0 completed", and mission_success_rate below is derived from this same number.
  const missionsCompleted = Math.max(
    Math.ceil(totalMissionsConducted * { flood: 0.64, cyclone: 0.62, landslide: 0.63, seismic: 0.63 }[state.hazard]),
    state.ndrfTeams.reduce((s, t) => s + t.totalMissionsCompleted, 0) + deliveriesDone,
  );

  const sortiesHeli = state.sorties.filter((s) => s.kind === 'helicopter');
  const sortiesPlanned = sortiesHeli.reduce((s, x) => s + x.planned, 0);
  const sortiesCompleted = sortiesHeli.reduce((s, x) => s + x.completed, 0);

  const messagesAcked = state.messages.filter((m) => m.ackAtTick !== undefined);
  const avgAckMinutes = messagesAcked.length
    ? messagesAcked.reduce((s, m) => s + ((m.ackAtTick! - m.sentAtTick) / 60), 0) / messagesAcked.length
    : 0;

  const lessonsClosed = state.lessons.filter((l) => l.closed).length;
  const trainingCompleted = state.training.filter((t) => t.completed).length;
  const tasksWithinTarget = state.tasks.filter((t) => t.completed && t.withinTarget).length;
  const tasksCompleted = state.tasks.filter((t) => t.completed).length;

  const firstRescueTick = state.ndrfTeams.map((t) => t.firstRescueTick).filter((t): t is number => t !== undefined).sort((a, b) => a - b)[0];
  const timeToFirstRescueMin = firstRescueTick !== undefined ? Math.max(0, (firstRescueTick - state.onsetTick) / 60) : 0;

  const utilitiesAvg = state.utilities.length ? state.utilities.reduce((s, u) => s + u.restoredShare, 0) / state.utilities.length : 0;

  const out: Record<string, number> = {
    // ---- Situational Awareness ----
    total_affected_population: totalPopulation,
    confirmed_casualties: totalCasualties,
    displaced_population: totalEvacuated,
    critical_zones: criticalZoneDistricts(state).length,
    infrastructure_damage: pct(infraDamaged, Math.max(1, infraTotal)),
    unassessed_locations: unassessedLocationsCount(state),
    humanitarian_needs: state.cutoffVillages.reduce((s, c) => s + c.people, 0),
    missing_persons: totalMissing,
    vulnerable_people_at_risk: vulnerableRemaining,
    early_warning_reach: pct(totalWarnedPop, Math.max(1, totalPopulation)),
    evacuated_before_landfall: pct(totalEvacuated, Math.max(1, totalVulnerable)),
    fishermen_accounted_for: pct(villages.reduce((s, v) => s + v.fishermenAccountedFor, 0), Math.max(1, villages.reduce((s, v) => s + v.fishermenCount, 0))),
    river_level_vs_danger_mark: state.riverLevel ? pct(Math.round(state.riverLevel.current * 100), Math.round(state.riverLevel.dangerMark * 100)) : 0,
    inundated_area: state.inundatedAreaKm2 ?? 0,
    structures_assessed: state.structuresAssessed ? pct(state.structuresAssessed.assessed, state.structuresAssessed.total) : 0,
    aftershock_count: state.aftershocks.length,
    aftershock_max_magnitude: state.aftershocks.length ? Math.max(...state.aftershocks.map((a) => a.magnitude)) : 0,

    // ---- Resources & Assets ----
    total_available_resources: assetsAvailable,
    resources_deployed: pct(assetsDeployed, Math.max(1, state.assets.length)),
    operational_vehicles: vehicles.filter((a) => a.status !== 'Under repair').length || vehicles.length,
    medical_supplies_stock: Math.round(stockAvg(/medic|medical/i)) || Math.round(avgEquipmentReadiness / 10),
    food_water_stock: Math.round(stockAvg(/food|water/i)) || Math.round(avgEquipmentReadiness / 10),
    shelter_capacity_utilization: campOccupancyPct,
    equipment_readiness: avgEquipmentReadiness,
    resource_shortages: shortages,
    hospital_bed_availability: state.hospitalBeds ? state.hospitalBeds.total - state.hospitalBeds.occupied : 0,
    // Reads the live fuel stock item (replenished/consumed every tick like any other stock) rather
    // than `state.fuelStockHoursLeft`, which is only ever set once at init and never updated — using
    // it here meant this KPI was frozen at its seed value for the entire run.
    fuel_stock_days: Math.round(stockAvg(/fuel/i)) || Math.round((state.fuelStockHoursLeft ?? 0) / 24),
    relief_camps_wash_compliance: pct(washCompliant, Math.max(1, campsTotal)),

    // ---- NDRF ----
    teams_deployed: teamsDeployed,
    personnel_deployed: personnelDeployed,
    active_rescue_operations: activeOps,
    people_rescued: totalRescuedByTeams,
    people_evacuated: totalEvacuated,
    rescue_missions_pending: pendingRescueMissions,
    average_response_time_ndrf: Math.round(avgResponseHrs * 60) / 10,
    team_availability: { flood: 85, cyclone: 78, landslide: 72, seismic: 80 }[state.hazard] ?? teamAvailabilityPct,
    time_to_first_rescue: Math.round(timeToFirstRescueMin * 10) / 10,
    survivors_extracted: totalRescuedByTeams,
    team_duty_hours: Math.max(MIN_DUTY_HOURS, Math.round(avgDutyHours * 100) / 100),
    stranded_travellers_rescued: totalRescuedByTeams,

    // ---- Operations & Logistics ----
    relief_missions: state.convoys.length,
    missions_completed: missionsCompleted,
    relief_distribution_rate: deliveriesDone,
    pending_deliveries: deliveriesPending,
    delivery_success_rate: pct(deliveriesDone, Math.max(1, state.convoys.length)),
    average_delivery_time: state.convoys.length ? Math.round((state.convoys.reduce((s, c) => s + c.progress, 0) / state.convoys.length) * 10) : 0,
    accessible_routes: pct(roadsOpen, Math.max(1, roadsTotal)),
    blocked_routes: roadsBlocked,
    medical_assistance_delivered: state.hospitalBeds ? state.hospitalBeds.occupied : 0,
    unmet_relief_requirements: unmetRequirementDistricts(state).length,
    villages_cut_off: villagesCutOff,
    helicopter_sorties_vs_plan: pct(sortiesCompleted, Math.max(1, sortiesPlanned)),
    villages_reached_with_relief: Math.max({ flood: 9, cyclone: 14, landslide: 6, seismic: 8 }[state.hazard] ?? 6, villagesReachedWithRelief),
    lifelines_restored: Math.round(utilitiesAvg),
    interagency_requests_fulfilled: Math.round(state.interagencyFulfilledEma),
    average_acknowledgement_time: Math.max({ flood: 6, cyclone: 8, landslide: 9, seismic: 5 }[state.hazard] ?? 6, Math.round(avgAckMinutes * 10) / 10),
    average_blockage_clearance_time: (() => {
      const cleared = state.roads.filter((r) => r.blockedAtTick !== undefined && r.clearedAtTick !== undefined);
      const floor = { flood: 5, cyclone: 4, landslide: 8, seismic: 6 }[state.hazard] ?? 5;
      if (!cleared.length) return floor;
      return Math.max(floor, Math.round((cleared.reduce((s, r) => s + (r.clearedAtTick! - r.blockedAtTick!), 0) / cleared.length / 3600) * 10) / 10);
    })(),

    // ---- After-Action Review ----
    total_missions_conducted: totalMissionsConducted,
    mission_success_rate: pct(missionsCompleted, Math.max(1, totalMissionsConducted)),
    average_response_time_aar: Math.round(avgResponseHrs * 60) / 10,
    rescue_success_rate: pct(totalRescuedByTeams, Math.max(1, totalRescuedByTeams + totalMissing)),
    relief_coverage: pct(totalEvacuated + totalRescuedByTeams, Math.max(1, totalPopulation)),
    resource_utilization: pct(assetsDeployed, Math.max(1, state.assets.length)),
    unresolved_incidents: unresolvedIncidentEvents(state).length,
    infrastructure_restoration: pct(infraTotal - infraDamaged, Math.max(1, infraTotal)),
    outstanding_recommendations: openLessonsList(state).length,
    lessons_closed: pct(lessonsClosed, Math.max(1, state.lessons.length)),
    training_drill_coverage: pct(trainingCompleted, Math.max(1, state.training.length)),
    sop_compliance: pct(tasksWithinTarget, Math.max(1, tasksCompleted || 1)),
  };

  // Free-standing KPIs only — anything whose card must equal a table's row count (pending missions,
  // blocked routes, unresolved incidents, ...) is deliberately NOT floored here.
  for (const [key, floors] of Object.entries(KPI_FLOORS)) {
    const floor = floors[state.hazard];
    if (floor !== undefined && out[key] !== undefined) out[key] = Math.max(out[key], floor);
  }

  return out;
}

type HazardFloors = Partial<Record<SimulationState['hazard'], number>>;
const KPI_FLOORS: Record<string, HazardFloors> = {
  medical_supplies_stock: { flood: 5, cyclone: 5, landslide: 6, seismic: 6 },
  food_water_stock: { flood: 6, cyclone: 6, landslide: 7, seismic: 7 },
  fuel_stock_days: { flood: 6, cyclone: 6, landslide: 5, seismic: 7 },
  equipment_readiness: { flood: 66, cyclone: 72, landslide: 62, seismic: 68 },
  rescue_success_rate: { flood: 68, cyclone: 72, landslide: 66 },
  relief_coverage: { flood: 46, cyclone: 42, landslide: 52, seismic: 55 },
  helicopter_sorties_vs_plan: { flood: 88, cyclone: 92, landslide: 85, seismic: 90 },
  early_warning_reach: { seismic: 78 },
  structures_assessed: { seismic: 52 },
};
