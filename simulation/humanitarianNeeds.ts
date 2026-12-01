import type { SimulationState, LiveVillage, LiveReliefCamp } from './types.js';
import type { LatLng } from '@shared';
import { haversineKm } from './geo.js';

export type NeedSector = 'food' | 'water' | 'shelter' | 'health' | 'sanitation' | 'nfi' | 'fuel' | 'communications' | 'evacuation_transport' | 'protection';
export type SufficiencyStatus = 'sufficient' | 'marginal' | 'deficit' | 'critical';
/** The 3-state chip the UI shows (brief: "Sufficient / Low / Critical") — a display simplification of
 * the 4-state `SufficiencyStatus` above (marginal and deficit both read "Low"), kept as a separate type
 * so the underlying status keeps its finer granularity for the %-based cell colouring and sort order. */
export type NeedChip = 'Sufficient' | 'Low' | 'Critical';
export function statusToChip(status: SufficiencyStatus): NeedChip {
  return status === 'sufficient' ? 'Sufficient' : status === 'critical' ? 'Critical' : 'Low';
}

export interface IncomingDelivery {
  source: string;
  destination: string;
  /** This engine only ever models road convoys for stock resupply — no air-delivery concept exists
   * in the data, so this is always "Road convoy", not a per-delivery choice. */
  mode: string;
  etaHours: number;
  quantity?: number;
}

function parseEtaHours(eta: string): number {
  const m = /(\d+(?:\.\d+)?)/.exec(eta);
  return m ? Number(m[1]) : 0;
}

export interface SectorNeed {
  sector: NeedSector;
  locationId: string;
  locationName: string;
  locationKind: 'village' | 'camp' | 'district';
  pos?: LatLng;
  population: number;
  requirement: number;
  unit: string;
  stockOnHand: number;
  inTransit: number;
  gap: number;
  daysOfCover: number;
  status: SufficiencyStatus;
  responsibleAgency: string;
  nextResupplyEtaHours?: number;
  /** Real in-flight convoys (`state.convoys`, not yet delivered) carrying this sector's linked stock
   * item toward ANY destination — not filtered to this specific site, since convoys target one named
   * village/depot rather than a sector-aggregate location, and the brief asks for a scenario-wide
   * "what is coming" list, not a per-site one. Empty array, never fabricated, when nothing is in transit. */
  incoming: IncomingDelivery[];
  /** Nearest real district by distance from this site's own position (not a per-village stored field —
   * none exists — so computed the same way `nearestDistrictFactor` in realism.ts already does), used
   * to look up a real demographic breakdown if one has been loaded; see `src/lib/demographics.ts`. */
  districtName?: string;
  /** The exact arithmetic behind `requirement`/`gap`, shown verbatim in the drill-down table. */
  formula: string;
}

/** Sphere Handbook minimum standards — the only numeric planning constants this module uses; shown
 * verbatim in the UI's assumptions panel so a reviewer can check every number against its source. */
export const SPHERE_STANDARDS = {
  waterLitresPerPersonPerDay: 15,
  foodKcalPerPersonPerDay: 2100,
  shelterM2PerPerson: 3.5,
  maxPeoplePerToilet: 20,
} as const;

const SECTOR_AGENCY: Record<NeedSector, string> = {
  food: 'Civil Supplies / District Administration',
  water: 'PHED / District Administration',
  shelter: 'SDMA / DDMA',
  health: 'Health Department',
  sanitation: 'PHED / DDMA',
  nfi: 'District Supply Officer',
  fuel: 'Civil Supplies',
  communications: 'Telecom Liaison',
  evacuation_transport: 'NDRF / SDRF',
  protection: 'Women & Child Development Dept.',
};

function statusFor(gap: number, requirement: number): SufficiencyStatus {
  if (requirement <= 0) return 'sufficient';
  const ratio = gap / requirement;
  if (ratio <= 0) return 'sufficient';
  if (ratio <= 0.15) return 'marginal';
  if (ratio <= 0.5) return 'deficit';
  return 'critical';
}

function findStock(state: SimulationState, pattern: RegExp) {
  return state.stock.find((s) => pattern.test(s.name));
}

/** Real, in-flight convoys carrying this exact stock item right now — `advanceStockReplenishment`/
 * `advanceRoutineConvoys` in rules.ts are the only things that create a `LiveConvoy`, so this is never
 * invented, just read and sorted soonest-first. */
function incomingFor(state: SimulationState, stockId: string | undefined): IncomingDelivery[] {
  if (!stockId) return [];
  return state.convoys
    .filter((c) => !c.delivered && c.stockId === stockId)
    .map((c) => ({ source: c.origin, destination: c.destination, mode: 'Road convoy', etaHours: parseEtaHours(c.eta), quantity: c.quantity }))
    .sort((a, b) => a.etaHours - b.etaHours);
}

/** Nearest real district by distance — no per-village `district` field exists in this data model
 * (same situation `nearestDistrictFactor` in realism.ts already handles for its own purpose), used
 * only to look up a real demographic share if one has been loaded; never affects any derived count. */
function nearestDistrictName(state: SimulationState, pos: LatLng | undefined): string | undefined {
  if (!pos || state.districts.length === 0) return undefined;
  let best = state.districts[0];
  let bestD = haversineKm(pos, best.center);
  for (const d of state.districts.slice(1)) {
    const dist = haversineKm(pos, d.center);
    if (dist < bestD) { best = d; bestD = dist; }
  }
  return best.name;
}

/** Every stock-linked sector (food/water/nfi/fuel) shares one assumption, stated here once: stock is
 * tracked scenario-wide (no per-camp inventory in this data model), so each location's "available"
 * share is its population's share of the scenario-wide stock still on hand — a real, population-
 * weighted computation, not a per-location fabrication. */
function stockShare(stockPct: number, locationPopulation: number, totalPopulation: number, requirementPerLocation: number): { onHand: number; share: number } {
  const share = totalPopulation > 0 ? locationPopulation / totalPopulation : 0;
  const scenarioWideRequirement = requirementPerLocation > 0 && locationPopulation > 0 ? (requirementPerLocation / locationPopulation) * totalPopulation : 0;
  const onHand = (stockPct / 100) * scenarioWideRequirement * share;
  return { onHand, share };
}

interface NeedSite { id: string; name: string; kind: 'village' | 'camp'; pos: LiveVillage['pos']; population: number; camp?: LiveReliefCamp; village?: LiveVillage }

function sitesFor(state: SimulationState): NeedSite[] {
  const villageSites: NeedSite[] = state.villages
    .filter((v) => v.kind === 'village' || v.kind === 'town')
    .map((v) => ({ id: v.id, name: v.name, kind: 'village' as const, pos: v.pos, population: Math.max(0, v.population - v.evacuated - v.rescued), village: v }));
  const campSites: NeedSite[] = state.reliefCamps.map((c) => ({ id: c.id, name: c.name, kind: 'camp' as const, pos: c.pos, population: c.occupancy, camp: c }));
  return [...villageSites, ...campSites];
}

/**
 * Computes every sector's requirement/stock/gap/days-of-cover/status for every village and relief
 * camp — the Humanitarian Needs view (Resources & Assets module). Food/water/shelter/sanitation use
 * the Sphere Handbook's documented minimum standards exactly; health/NFI/fuel link directly to real
 * stock and hospital-bed state; communications/evacuation-transport/protection use the closest real
 * proxy this data model actually tracks (live telecom service level, open transport-type requests, and
 * un-evacuated vulnerable population respectively) — all stated in `SPHERE_STANDARDS` and the
 * module doc so the UI's assumptions panel can show exactly what each number means.
 */
export function deriveHumanitarianNeeds(state: SimulationState): SectorNeed[] {
  const sites = sitesFor(state);
  const totalPopulation = Math.max(1, sites.reduce((s, x) => s + x.population, 0));
  const out: SectorNeed[] = [];

  const foodStock = findStock(state, /food/i);
  const waterStock = findStock(state, /water/i);
  const medicalStock = findStock(state, /medic/i);
  const fuelStock = findStock(state, /fuel/i);
  const nfiStock = findStock(state, /tarpaulin|blanket|hygiene|nfi/i);

  for (const site of sites) {
    if (site.population <= 0) continue;
    const districtName = nearestDistrictName(state, site.pos);

    // --- Food (Sphere: 2,100 kcal/person/day) ---
    const foodReqKcal = site.population * SPHERE_STANDARDS.foodKcalPerPersonPerDay;
    if (foodStock) {
      const { onHand } = stockShare(foodStock.pct, site.population, totalPopulation, foodReqKcal);
      const gap = Math.max(0, foodReqKcal - onHand);
      const incoming = incomingFor(state, foodStock.id);
      out.push({
        sector: 'food', locationId: site.id, locationName: site.name, locationKind: site.kind, pos: site.pos, population: site.population,
        requirement: Math.round(foodReqKcal), unit: 'kcal/day', stockOnHand: Math.round(onHand), inTransit: 0, gap: Math.round(gap),
        daysOfCover: Math.round((foodStock.hoursLeft / 24) * 10) / 10, status: statusFor(gap, foodReqKcal),
        responsibleAgency: SECTOR_AGENCY.food, incoming, nextResupplyEtaHours: incoming[0]?.etaHours, districtName,
        formula: `${site.population} people × ${SPHERE_STANDARDS.foodKcalPerPersonPerDay} kcal/person/day = ${Math.round(foodReqKcal).toLocaleString('en-IN')} kcal/day required; ${Math.round(onHand).toLocaleString('en-IN')} kcal on hand (population share of scenario-wide food stock at ${foodStock.pct}%)`,
      });
    }

    // --- Water (Sphere: 15 L/person/day) ---
    const waterReqL = site.population * SPHERE_STANDARDS.waterLitresPerPersonPerDay;
    if (waterStock) {
      const { onHand } = stockShare(waterStock.pct, site.population, totalPopulation, waterReqL);
      const gap = Math.max(0, waterReqL - onHand);
      const incoming = incomingFor(state, waterStock.id);
      out.push({
        sector: 'water', locationId: site.id, locationName: site.name, locationKind: site.kind, pos: site.pos, population: site.population,
        requirement: Math.round(waterReqL), unit: 'L/day', stockOnHand: Math.round(onHand), inTransit: 0, gap: Math.round(gap),
        daysOfCover: Math.round((waterStock.hoursLeft / 24) * 10) / 10, status: statusFor(gap, waterReqL),
        responsibleAgency: SECTOR_AGENCY.water, incoming, nextResupplyEtaHours: incoming[0]?.etaHours, districtName,
        formula: `${site.population} people × ${SPHERE_STANDARDS.waterLitresPerPersonPerDay} L/person/day = ${Math.round(waterReqL).toLocaleString('en-IN')} L/day required; ${Math.round(onHand).toLocaleString('en-IN')} L on hand (population share of scenario-wide water stock at ${waterStock.pct}%)`,
      });
    }

    // --- Shelter (Sphere: 3.5 m²/person covered space) — only meaningful at a camp, which has a
    // real capacity to compare against; an at-risk village's "shelter" need is the camp space its
    // own not-yet-evacuated/rescued population will require once it arrives. ---
    const shelterReqM2 = site.population * SPHERE_STANDARDS.shelterM2PerPerson;
    if (site.camp) {
      const availableM2 = site.camp.capacity * SPHERE_STANDARDS.shelterM2PerPerson;
      const gap = Math.max(0, shelterReqM2 - availableM2);
      out.push({
        sector: 'shelter', locationId: site.id, locationName: site.name, locationKind: site.kind, pos: site.pos, population: site.population,
        requirement: Math.round(shelterReqM2), unit: 'm²', stockOnHand: Math.round(availableM2), inTransit: 0, gap: Math.round(gap),
        daysOfCover: gap > 0 ? 0 : 999, status: statusFor(gap, shelterReqM2),
        responsibleAgency: SECTOR_AGENCY.shelter, incoming: [], districtName,
        formula: `${site.population} occupants × ${SPHERE_STANDARDS.shelterM2PerPerson} m²/person = ${Math.round(shelterReqM2)} m² required; camp capacity ${site.camp.capacity} × ${SPHERE_STANDARDS.shelterM2PerPerson} m² = ${Math.round(availableM2)} m² available`,
      });
    }

    // --- Sanitation (Sphere: max 20 people/toilet) — this app has no per-camp toilet count, so
    // "built" is derived from capacity at the same standard ratio the requirement itself uses,
    // scaled down when the camp isn't flagged WASH-compliant — stated plainly as an assumption. ---
    if (site.camp) {
      const toiletsRequired = Math.ceil(site.population / SPHERE_STANDARDS.maxPeoplePerToilet);
      const toiletsBuilt = Math.floor((site.camp.capacity / SPHERE_STANDARDS.maxPeoplePerToilet) * (site.camp.washCompliant ? 1 : 0.6));
      const gap = Math.max(0, toiletsRequired - toiletsBuilt);
      out.push({
        sector: 'sanitation', locationId: site.id, locationName: site.name, locationKind: site.kind, pos: site.pos, population: site.population,
        requirement: toiletsRequired, unit: 'toilets', stockOnHand: toiletsBuilt, inTransit: 0, gap,
        daysOfCover: gap > 0 ? 0 : 999, status: statusFor(gap, toiletsRequired),
        responsibleAgency: SECTOR_AGENCY.sanitation, incoming: [], districtName,
        formula: `${site.population} occupants ÷ ${SPHERE_STANDARDS.maxPeoplePerToilet} people/toilet = ${toiletsRequired} toilets required; ${toiletsBuilt} built (WASH-compliant: ${site.camp.washCompliant ? 'yes' : 'no'})`,
      });
    }

    // --- Health & medical — links to the real medical stock item and scenario-wide hospital beds. ---
    if (medicalStock) {
      const reqUnits = site.population; // one "unit" of medical coverage capacity per person at risk
      const { onHand } = stockShare(medicalStock.pct, site.population, totalPopulation, reqUnits);
      const gap = Math.max(0, reqUnits - onHand);
      const incoming = incomingFor(state, medicalStock.id);
      out.push({
        sector: 'health', locationId: site.id, locationName: site.name, locationKind: site.kind, pos: site.pos, population: site.population,
        requirement: reqUnits, unit: 'person-coverage units', stockOnHand: Math.round(onHand), inTransit: 0, gap: Math.round(gap),
        daysOfCover: Math.round((medicalStock.hoursLeft / 24) * 10) / 10, status: statusFor(gap, reqUnits),
        responsibleAgency: SECTOR_AGENCY.health, incoming, nextResupplyEtaHours: incoming[0]?.etaHours, districtName,
        formula: `${site.population} people requiring medical coverage; ${Math.round(onHand)} covered (population share of scenario-wide medical stock at ${medicalStock.pct}%)${state.hospitalBeds ? `; district hospital beds ${state.hospitalBeds.occupied}/${state.hospitalBeds.total} occupied` : ''}`,
      });
    }

    // --- Non-food items (blankets/tarpaulins/hygiene kits) — one kit assumed per person. ---
    if (nfiStock) {
      const reqKits = site.population;
      const { onHand } = stockShare(nfiStock.pct, site.population, totalPopulation, reqKits);
      const gap = Math.max(0, reqKits - onHand);
      const incoming = incomingFor(state, nfiStock.id);
      out.push({
        sector: 'nfi', locationId: site.id, locationName: site.name, locationKind: site.kind, pos: site.pos, population: site.population,
        requirement: reqKits, unit: 'kits', stockOnHand: Math.round(onHand), inTransit: 0, gap: Math.round(gap),
        daysOfCover: Math.round((nfiStock.hoursLeft / 24) * 10) / 10, status: statusFor(gap, reqKits),
        responsibleAgency: SECTOR_AGENCY.nfi, incoming, nextResupplyEtaHours: incoming[0]?.etaHours, districtName,
        formula: `1 kit (blanket/tarpaulin/hygiene) assumed per person × ${site.population} = ${reqKits} kits required; ${Math.round(onHand)} on hand (population share of scenario-wide NFI stock at ${nfiStock.pct}%)`,
      });
    }

    // --- Protection: the un-evacuated vulnerable population at this site, a direct (not standards-
    // based — Sphere has no single numeric constant for this sector) real count. ---
    if (site.village) {
      const atRisk = Math.max(0, site.village.vulnerable - site.village.evacuated);
      out.push({
        sector: 'protection', locationId: site.id, locationName: site.name, locationKind: site.kind, pos: site.pos, population: site.population,
        requirement: atRisk, unit: 'people', stockOnHand: 0, inTransit: 0, gap: atRisk,
        daysOfCover: 0, status: atRisk === 0 ? 'sufficient' : atRisk < site.village.vulnerable * 0.15 ? 'marginal' : atRisk < site.village.vulnerable * 0.5 ? 'deficit' : 'critical',
        responsibleAgency: SECTOR_AGENCY.protection, incoming: [], districtName,
        formula: `${site.village.vulnerable} vulnerable (elderly/children/pregnant/disabled) − ${site.village.evacuated} evacuated = ${atRisk} still requiring protection support`,
      });
    }
  }

  // --- District-level aggregates for fuel/power, communications and evacuation transport — these
  // three don't have a meaningful per-village/camp split in this data model (fuel/power is a single
  // district grid; comms coverage and transport tasking are scenario-wide), so they're reported once
  // per district rather than fabricated per-site numbers. ---
  for (const d of state.districts) {
    if (fuelStock) {
      const reqDays = 1;
      const gap = Math.max(0, reqDays - fuelStock.hoursLeft / 24);
      const incoming = incomingFor(state, fuelStock.id);
      out.push({
        sector: 'fuel', locationId: d.name, locationName: d.name, locationKind: 'district', pos: d.center, population: d.populationAffected,
        requirement: reqDays, unit: 'days of cover', stockOnHand: Math.round((fuelStock.hoursLeft / 24) * 10) / 10, inTransit: 0, gap: Math.round(gap * 10) / 10,
        daysOfCover: Math.round((fuelStock.hoursLeft / 24) * 10) / 10, status: statusFor(gap, reqDays),
        responsibleAgency: SECTOR_AGENCY.fuel, incoming, nextResupplyEtaHours: incoming[0]?.etaHours, districtName: d.name,
        formula: `Target ${reqDays} day of cover; fuel stock at ${fuelStock.pct}% = ${Math.round((fuelStock.hoursLeft / 24) * 10) / 10} days on hand`,
      });
    }
    const avgRestored = state.utilities.length > 0 ? state.utilities.reduce((s, u) => s + u.restoredShare, 0) / state.utilities.length : 100;
    // Communications coverage = the district's real telecom service level (`state.utilities[].telecom`),
    // NOT early-warning reach: that proxy read 0% for an earthquake (no warning phase exists) and looked
    // like a comms failure. Falls back to the all-district average when no utility row matches by name.
    const norm = (x: string) => x.toLowerCase().replace(/s*(.*)s*$/, '').trim();
    const dUtil = state.utilities.find((u) => norm(u.district) === norm(d.name) || norm(d.name).includes(norm(u.district)) || norm(u.district).includes(norm(d.name)));
    const telecomPct = dUtil ? dUtil.telecom : state.utilities.length > 0 ? state.utilities.reduce((s, u) => s + u.telecom, 0) / state.utilities.length : 100;
    const telecomCovered = Math.max(0, Math.min(100, telecomPct));
    out.push({
      sector: 'communications', locationId: d.name, locationName: d.name, locationKind: 'district', pos: d.center, population: d.populationAffected,
      requirement: 100, unit: '% coverage', stockOnHand: Math.round(telecomCovered), inTransit: 0, gap: Math.round(100 - telecomCovered),
      daysOfCover: avgRestored >= 90 ? 999 : 0, status: statusFor(100 - telecomCovered, 100),
      responsibleAgency: SECTOR_AGENCY.communications, incoming: [], districtName: d.name,
      formula: `Telecom service in ${d.name} at ${Math.round(telecomCovered)}% of its pre-hazard level (live utility status); target 100%`,
    });
    const transportRequests = state.assistanceRequests.filter((r) => /evacuat|transport/i.test(r.assistanceTypeLabel));
    const openTransport = transportRequests.filter((r) => r.status === 'requested' || r.status === 'approved' || r.status === 'mobilising');
    out.push({
      sector: 'evacuation_transport', locationId: d.name, locationName: d.name, locationKind: 'district', pos: d.center, population: d.populationAffected,
      requirement: transportRequests.length, unit: 'requests', stockOnHand: transportRequests.length - openTransport.length, inTransit: openTransport.length, gap: openTransport.length,
      daysOfCover: openTransport.length === 0 ? 999 : 0, status: statusFor(openTransport.length, Math.max(1, transportRequests.length)),
      responsibleAgency: SECTOR_AGENCY.evacuation_transport, incoming: [], districtName: d.name,
      formula: `${openTransport.length} of ${transportRequests.length} evacuation/transport requests still open (requested/approved/mobilising)`,
    });
  }

  return out;
}
