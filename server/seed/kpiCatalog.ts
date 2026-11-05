import type { KpiModule, KpiPolarity, ProvenanceType, KpiDisplayTypeValue, HazardMode } from '@shared';

export interface KpiMeta {
  key: string;
  module: KpiModule;
  label: string;
  description: string;
  unit?: string;
  fmt: 'count' | 'pct' | 'full';
  polarity: KpiPolarity;
  sourceEntity: string;
  sourceDocument: string;
  provenance: ProvenanceType;
  displayType: KpiDisplayTypeValue;
  insightKind?: string;
  derivedFrom?: string[];
  contextualExplanation: string;
  drillDownTarget?: string;
  /** Only seeded for these hazards. Omitted = all four hazards. */
  hazards?: HazardMode[];
}

// The KPI catalog, one shared definition per KPI applied identically to every
// hazard scenario it's relevant for (see `hazards`) — only the numbers
// (seed/kpiValues.ts) differ per scenario. `provenance` here is what a real
// deployment would use; every KPI is seeded as 'simulated' (or 'derived' for
// the platform-calculated ones) regardless of this field, because this
// build is a PoC with no live feed — see seed/run.ts.
export const KPI_CATALOG: KpiMeta[] = [
  // ---- Module 1: Situational Awareness ----
  {
    key: 'total_affected_population', module: 'situational_awareness', label: 'Total Affected Population',
    description: 'People living in areas affected by the hazard.', unit: 'people', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'District Collector / DDMA', sourceDocument: 'SITREPs', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Tracks the scale of the population inside the hazard footprint. A rising count means the affected area is still growing or newly assessed.',
    drillDownTarget: '/situational-awareness',
  },
  {
    key: 'confirmed_casualties', module: 'situational_awareness', label: 'Confirmed Casualties',
    description: 'Deaths confirmed by district or state authorities.', unit: 'people', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'DDMA / SEOC', sourceDocument: 'Casualty confirmation reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Only officially confirmed deaths, not estimates — a lagging indicator that updates as field reports are verified.',
    drillDownTarget: '/situational-awareness',
  },
  {
    key: 'displaced_population', module: 'situational_awareness', label: 'Displaced Population',
    description: 'People who have left their homes and are registered at a relief camp or host location.', unit: 'people', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'District Administration', sourceDocument: 'Relief Camp Registration', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Registered displacement, not total affected — this only counts people who have actually been moved and logged.',
    drillDownTarget: '/situational-awareness',
  },
  {
    key: 'critical_zones', module: 'situational_awareness', label: 'Critical Zones',
    description: 'Named zones assessed as critical severity right now.', unit: 'zones', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'NRSC–ISRO Bhuvan / NDEM', sourceDocument: 'Satellite damage assessment', provenance: 'periodic', displayType: 'table', insightKind: 'critical_zone',
    contextualExplanation: 'Zones where population at risk and hazard severity both cross the critical threshold — the first places response should prioritise.',
    drillDownTarget: '/situational-awareness',
  },
  {
    key: 'infrastructure_damage', module: 'situational_awareness', label: 'Infrastructure Damage',
    description: 'Share of assessed infrastructure (roads, bridges, buildings) found damaged.', unit: '%', fmt: 'pct', polarity: 'lower_better',
    sourceEntity: 'NRSC–ISRO satellite assessment / DDMA', sourceDocument: 'Field damage reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Of everything surveyed so far, the percentage found damaged — rises as satellite passes and field teams cover more ground.',
    drillDownTarget: '/situational-awareness',
  },
  {
    key: 'unassessed_locations', module: 'situational_awareness', label: 'Unassessed Locations',
    description: 'Known settlements not yet reached by a damage or needs assessment.', unit: 'locations', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'DDMA / DEOC', sourceDocument: 'Assessment coverage log', provenance: 'manual', displayType: 'table', insightKind: 'unassessed_location',
    contextualExplanation: 'A blind spot list — these places have no confirmed status yet, so they could be fine or could be the most urgent gap.',
    drillDownTarget: '/situational-awareness',
  },
  {
    key: 'humanitarian_needs', module: 'situational_awareness', label: 'Humanitarian Needs',
    description: 'Families identified as needing food, water, shelter or medical support.', unit: 'families', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'District Needs Assessment', sourceDocument: 'Relief Commissioner reports', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Families with an identified unmet need, independent of whether relief has reached them yet.',
    drillDownTarget: '/operations',
  },
  {
    key: 'missing_persons', module: 'situational_awareness', label: 'Missing Persons',
    description: 'Open missing-person cases linked to this hazard.', unit: 'people', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'Police Department / District EOC', sourceDocument: 'Missing persons register', provenance: 'manual', displayType: 'table', insightKind: 'missing_person',
    contextualExplanation: 'Cases stay open until a person is located or confirmed deceased — this count should trend down as search operations progress.',
    drillDownTarget: '/situational-awareness',
  },

  // ---- Module 2: Resources & Assets ----
  {
    key: 'total_available_resources', module: 'resources', label: 'Total Available Resources',
    description: 'Items of relief and rescue equipment currently available across all agencies.', unit: 'items', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'IDRN', sourceDocument: 'India Disaster Resource Network inventory', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'The combined inventory on hand, before anything is deployed — the ceiling on what can be sent out.',
    drillDownTarget: '/resources',
  },
  {
    key: 'resources_deployed', module: 'resources', label: 'Resources Deployed',
    description: 'Share of available resources currently deployed in the field.', unit: '%', fmt: 'pct', polarity: 'neutral',
    sourceEntity: 'SEOC / DEOC', sourceDocument: 'Deployment registers', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Neither high nor low is automatically good — very high deployment can mean strong response or can mean no reserve left for a second emergency.',
    drillDownTarget: '/resources',
  },
  {
    key: 'operational_vehicles', module: 'resources', label: 'Operational Vehicles',
    description: 'Vehicles currently serviceable and available for tasking.', unit: 'vehicles', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'NDRF / SDRF', sourceDocument: 'Fleet status reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Only vehicles that are actually roadworthy right now — breakdowns and maintenance reduce this independent of total fleet size.',
    drillDownTarget: '/resources',
  },
  {
    key: 'medical_supplies_stock', module: 'resources', label: 'Medical Supplies Stock',
    description: 'Days of medical supply cover remaining at the current consumption rate.', unit: 'days', fmt: 'full', polarity: 'higher_better',
    sourceEntity: 'State Health Department', sourceDocument: 'District Health Authority stock reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'A runway figure, not a quantity — it already accounts for how fast supplies are being used.',
    drillDownTarget: '/resources',
  },
  {
    key: 'food_water_stock', module: 'resources', label: 'Food & Water Stock',
    description: 'Days of food and drinking-water cover remaining at the current distribution rate.', unit: 'days', fmt: 'full', polarity: 'higher_better',
    sourceEntity: 'District Supply Department', sourceDocument: 'Relief Commissioner stock ledger', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Falling fast usually means distribution has picked up pace, not that stock was lost — check the distribution rate alongside this.',
    drillDownTarget: '/resources',
  },
  {
    key: 'shelter_capacity_utilization', module: 'resources', label: 'Shelter Capacity Utilization',
    description: 'Share of registered relief-camp capacity currently occupied.', unit: '%', fmt: 'pct', polarity: 'lower_better',
    sourceEntity: 'Relief Camp Registration', sourceDocument: 'DDMA camp occupancy log', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Safe up to a point — above the warning threshold, camps risk crowding, sanitation strain and disease spread.',
    drillDownTarget: '/resources',
  },
  {
    key: 'equipment_readiness', module: 'resources', label: 'Equipment Readiness',
    description: 'Share of registered equipment that has passed a readiness check.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'IDRN', sourceDocument: 'Departmental asset registers', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Equipment that exists but hasn’t been checked or serviced doesn’t count — this is what’s actually ready to use.',
    drillDownTarget: '/resources',
  },
  {
    key: 'resource_shortages', module: 'resources', label: 'Resource Shortages',
    description: 'Items where demand currently exceeds available stock.', unit: 'items short', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'District Relief Requirement Reports', sourceDocument: 'District relief requirement log', provenance: 'manual', displayType: 'table', insightKind: 'resource_shortage',
    contextualExplanation: 'Each row is a specific item with a real gap between what’s needed and what’s on hand, with an ETA for replenishment.',
    drillDownTarget: '/resources',
  },

  // ---- Module 3: NDRF ----
  {
    key: 'teams_deployed', module: 'ndrf', label: 'Teams Deployed',
    description: 'NDRF teams currently tasked to this scenario.', unit: 'teams', fmt: 'count', polarity: 'neutral',
    sourceEntity: 'NDRF HQ', sourceDocument: 'Battalion SITREP', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Reflects the scale of the committed response, not a performance score by itself.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'personnel_deployed', module: 'ndrf', label: 'Personnel Deployed',
    description: 'Total NDRF personnel currently in the field.', unit: 'personnel', fmt: 'count', polarity: 'neutral',
    sourceEntity: 'NDRF', sourceDocument: 'Deployment reports', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'The headcount behind the deployed teams — useful alongside response time and rescue counts to judge workload per person.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'active_rescue_operations', module: 'ndrf', label: 'Active Rescue Operations',
    description: 'Rescue operations currently in progress.', unit: 'operations', fmt: 'count', polarity: 'neutral',
    sourceEntity: 'NDRF Operations Control Room', sourceDocument: 'Operations log', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'A live snapshot of how many separate operations are running right now, distinct from the total completed to date.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'people_rescued', module: 'ndrf', label: 'People Rescued',
    description: 'People extracted alive by NDRF teams so far.', unit: 'people', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'NDRF', sourceDocument: 'Mission Completion Reports', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'A cumulative count of live rescues across the whole response, the clearest single measure of NDRF’s direct impact.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'people_evacuated', module: 'ndrf', label: 'People Evacuated',
    description: 'People moved out of danger by NDRF, SDRF or district teams.', unit: 'people', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'NDRF / SDRF / DDMA', sourceDocument: 'Field evacuation reports', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Precautionary movement out of risk areas, distinct from a rescue of someone already in danger.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'rescue_missions_pending', module: 'ndrf', label: 'Rescue Missions Pending',
    description: 'Reported rescue requests not yet assigned a completed outcome.', unit: 'missions', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'NDRF / DEOC', sourceDocument: 'Mission Register', provenance: 'manual', displayType: 'table', insightKind: 'pending_rescue_mission',
    contextualExplanation: 'The current backlog — each row is a specific location waiting on a team, ranked by priority.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'average_response_time_ndrf', module: 'ndrf', label: 'Average Response Time',
    description: 'Average time between an incident being reported and a team arriving on scene.', unit: 'minutes', fmt: 'full', polarity: 'lower_better',
    sourceEntity: 'Platform (derived)', sourceDocument: 'Incident reporting + team arrival timestamps', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Incident reporting timestamps', 'Team arrival timestamps'],
    contextualExplanation: 'Calculated by the platform from two timestamps already in the system — not separately reported by any agency.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'team_availability', module: 'ndrf', label: 'Team Availability',
    description: 'Share of the battalion’s teams currently fit and available for tasking.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'NDRF Battalion', sourceDocument: 'Readiness reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Falls as teams are tasked, rest, or stood down for equipment turnaround — a leading indicator of surge capacity left.',
    drillDownTarget: '/ndrf',
  },

  // ---- Module 4: Operations & Logistics ----
  {
    key: 'relief_missions', module: 'operations', label: 'Relief Missions',
    description: 'Relief missions logged for this response, in any status.', unit: 'missions', fmt: 'count', polarity: 'neutral',
    sourceEntity: 'SEOC / DEOC', sourceDocument: 'Mission Register', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'The total scale of logistics activity — pair with Missions Completed to see what share has closed out.',
    drillDownTarget: '/operations',
  },
  {
    key: 'missions_completed', module: 'operations', label: 'Missions Completed',
    description: 'Relief missions closed out successfully.', unit: 'missions', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'District Operations', sourceDocument: 'Operations reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Only missions confirmed finished, not ones still in transit or awaiting confirmation.',
    drillDownTarget: '/operations',
  },
  {
    key: 'relief_distribution_rate', module: 'operations', label: 'Relief Distribution Rate',
    description: 'Families reached with relief supplies per day.', unit: 'families/day', fmt: 'full', polarity: 'higher_better',
    sourceEntity: 'Relief Distribution Register', sourceDocument: 'Daily distribution log', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'A throughput measure — rising faster than new need appears means the backlog is shrinking.',
    drillDownTarget: '/operations',
  },
  {
    key: 'pending_deliveries', module: 'operations', label: 'Pending Deliveries',
    description: 'Dispatched deliveries not yet confirmed arrived.', unit: 'deliveries', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'Logistics Dispatch & Delivery Records', sourceDocument: 'Dispatch and delivery log', provenance: 'manual', displayType: 'table', insightKind: 'pending_delivery',
    contextualExplanation: 'Each row is a shipment in transit, with its origin, destination and ETA — a growing list with overdue ETAs signals a route problem.',
    drillDownTarget: '/operations',
  },
  {
    key: 'delivery_success_rate', module: 'operations', label: 'Delivery Success Rate',
    description: 'Share of dispatched deliveries confirmed received at destination.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'Delivery Confirmation', sourceDocument: 'Proof-of-delivery records', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Confirmed receipt only — a delivery that left the depot but was never confirmed does not count as successful.',
    drillDownTarget: '/operations',
  },
  {
    key: 'average_delivery_time', module: 'operations', label: 'Average Delivery Time',
    description: 'Average time from dispatch to confirmed arrival.', unit: 'hours', fmt: 'full', polarity: 'lower_better',
    sourceEntity: 'Platform (derived)', sourceDocument: 'Dispatch and arrival timestamps', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Dispatch timestamps', 'Arrival confirmation timestamps'],
    contextualExplanation: 'Calculated from the same dispatch/arrival timestamps already logged for each delivery.',
    drillDownTarget: '/operations',
  },
  {
    key: 'accessible_routes', module: 'operations', label: 'Accessible Routes',
    description: 'Share of monitored routes currently open to relief traffic.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'PWD / BRO', sourceDocument: 'District road status reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'The inverse view of Blocked Routes — tracks how much of the logistics network is usable right now.',
    drillDownTarget: '/operations',
  },
  {
    key: 'blocked_routes', module: 'operations', label: 'Blocked Routes',
    description: 'Routes currently impassable to relief traffic.', unit: 'routes', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'District Administration / PWD / BRO', sourceDocument: 'Road status reports', provenance: 'periodic', displayType: 'table', insightKind: 'blocked_route',
    contextualExplanation: 'Each row names the cause and an alternate route where one exists — the direct driver of delivery delay.',
    drillDownTarget: '/operations',
  },
  {
    key: 'medical_assistance_delivered', module: 'operations', label: 'Medical Assistance Delivered',
    description: 'Patients treated at field medical camps so far.', unit: 'patients', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'State Health Department', sourceDocument: 'Medical camp reports', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Counts treatment delivered in the field, separate from hospital admissions reported elsewhere.',
    drillDownTarget: '/operations',
  },
  {
    key: 'unmet_relief_requirements', module: 'operations', label: 'Unmet Relief Requirements',
    description: 'Open requests for relief items not yet fulfilled.', unit: 'requests', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'District Needs Assessment', sourceDocument: 'Needs assessment reports', provenance: 'manual', displayType: 'table', insightKind: 'unmet_requirement',
    contextualExplanation: 'Each row is a specific village-level ask with how long it has been outstanding — age is the key signal here.',
    drillDownTarget: '/operations',
  },

  // ---- Module 5: After-Action Review ----
  {
    key: 'total_missions_conducted', module: 'after_action', label: 'Total Missions Conducted',
    description: 'All missions (rescue, relief, medical) conducted across the response.', unit: 'missions', fmt: 'count', polarity: 'neutral',
    sourceEntity: 'NDRF / SDRF / DEOC', sourceDocument: 'Mission logs', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'The full scale of activity across every mission type, used as the denominator for the success-rate KPIs below.',
    drillDownTarget: '/after-action?tab=execution',
  },
  {
    key: 'mission_success_rate', module: 'after_action', label: 'Mission Success Rate',
    description: 'Share of missions closed with their objective achieved.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'Mission Closure Reports', sourceDocument: 'Mission closure log', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Based on how each mission was formally closed out, not an estimate.',
    drillDownTarget: '/after-action?tab=execution',
  },
  {
    key: 'average_response_time_aar', module: 'after_action', label: 'Average Response Time',
    description: 'Average time from incident report to team arrival, across the full response.', unit: 'minutes', fmt: 'full', polarity: 'lower_better',
    sourceEntity: 'Platform (derived)', sourceDocument: 'Incident & dispatch logs', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Incident reporting timestamps', 'Team dispatch and arrival logs'],
    contextualExplanation: 'The after-action view of the same response-time calculation used live in the NDRF module, averaged across the whole event.',
    drillDownTarget: '/after-action?tab=execution',
  },
  {
    key: 'rescue_success_rate', module: 'after_action', label: 'Rescue Success Rate',
    description: 'Share of rescue attempts that resulted in a live extraction.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'Rescue Mission Records', sourceDocument: 'Mission records', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Focused specifically on rescue missions, narrower than the overall mission success rate.',
    drillDownTarget: '/after-action?tab=execution',
  },
  {
    key: 'relief_coverage', module: 'after_action', label: 'Relief Coverage',
    description: 'Share of the affected population reached with relief supplies.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'Platform (derived)', sourceDocument: 'Distribution records + affected-population assessment', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Relief distribution records', 'Affected population assessment'],
    contextualExplanation: 'Combines two datasets already tracked elsewhere to show what share of everyone affected has actually been reached.',
    drillDownTarget: '/after-action?tab=execution',
  },
  {
    key: 'resource_utilization', module: 'after_action', label: 'Resource Utilization',
    description: 'How efficiently deployed resources were used relative to the planned allocation.', unit: '%', fmt: 'pct', polarity: 'target_band',
    sourceEntity: 'Platform (derived)', sourceDocument: 'Deployment & inventory registers', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Deployment registers', 'Inventory registers'],
    contextualExplanation: 'Has a target band, not just a direction — too low wastes capacity, too high leaves no reserve for the next emergency.',
    drillDownTarget: '/after-action?tab=execution',
  },
  {
    key: 'unresolved_incidents', module: 'after_action', label: 'Unresolved Incidents',
    description: 'Logged incidents that have not been marked resolved.', unit: 'incidents', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'Incident Management Register', sourceDocument: 'Incident register', provenance: 'manual', displayType: 'table', insightKind: 'unresolved_incident',
    contextualExplanation: 'The open backlog of incidents still needing a formal close-out.',
    drillDownTarget: '/after-action?tab=drawbacks',
  },
  {
    key: 'infrastructure_restoration', module: 'after_action', label: 'Infrastructure Restoration',
    description: 'Share of damaged infrastructure restored to service.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'PWD / Power / Water Department', sourceDocument: 'Restoration reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Tracks recovery progress against the damage recorded earlier in the response.',
    drillDownTarget: '/after-action?tab=execution',
  },
  {
    key: 'outstanding_recommendations', module: 'after_action', label: 'Outstanding Recommendations',
    description: 'After-action recommendations not yet marked complete.', unit: 'recommendations', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'After-Action Review', sourceDocument: 'After-action review reports', provenance: 'manual', displayType: 'table', insightKind: 'outstanding_recommendation',
    contextualExplanation: 'Each row links back to the gap it addresses, with an owner and due date — this is the accountability list for next time.',
    drillDownTarget: '/after-action?tab=training',
  },

  // ---- Revised KPI set additions (common across all hazards) ----
  {
    key: 'villages_cut_off', module: 'operations', label: 'Villages Cut Off',
    description: 'Villages currently unreachable by road due to blocked or damaged infrastructure.', unit: 'villages', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'PWD / District Administration', sourceDocument: 'Road status reports', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'Counts villages whose only road link is currently blocked or damaged — the direct driver of last-mile relief delay.',
    drillDownTarget: '/operations',
  },
  {
    key: 'vulnerable_people_at_risk', module: 'situational_awareness', label: 'Vulnerable People at Risk',
    description: 'Elderly, disabled, pregnant or otherwise vulnerable people in affected areas not yet evacuated or rescued.', unit: 'people', fmt: 'count', polarity: 'lower_better',
    sourceEntity: 'District Social Welfare Department', sourceDocument: 'Vulnerability registers', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'A priority subset of the affected population — these are the people response should reach first.',
    drillDownTarget: '/situational-awareness',
  },
  {
    key: 'early_warning_reach', module: 'situational_awareness', label: 'Early-Warning Reach',
    description: 'Share of the at-risk population that received an early warning before impact.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'State Disaster Management Authority', sourceDocument: 'Warning dissemination logs', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Warning dissemination logs', 'District population registers'],
    contextualExplanation: 'Calculated from how many people in the warned zone the alert system actually reached before the hazard struck.',
    drillDownTarget: '/situational-awareness',
  },
  {
    key: 'hospital_bed_availability', module: 'resources', label: 'Hospital Bed Availability',
    description: 'Unoccupied hospital beds currently available across the response area.', unit: 'beds', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'State Health Department', sourceDocument: 'Hospital bed occupancy reports', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'Falls as casualties are admitted — a leading indicator of medical surge capacity left.',
    drillDownTarget: '/resources',
  },
  {
    key: 'fuel_stock_days', module: 'resources', label: 'Fuel Stock (days)',
    description: 'Days of fuel supply remaining for response vehicles and generators at the current consumption rate.', unit: 'days', fmt: 'full', polarity: 'higher_better',
    sourceEntity: 'District Supply Department', sourceDocument: 'Fuel stock ledger', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'A runway figure for the fleet and generators — falling fast usually means operational tempo has picked up.',
    drillDownTarget: '/resources',
  },
  {
    key: 'helicopter_sorties_vs_plan', module: 'operations', label: 'Helicopter Sorties vs Plan',
    description: 'Helicopter sorties completed so far as a share of the sorties planned for today.', unit: '%', fmt: 'pct', polarity: 'target_band',
    sourceEntity: 'IAF / Coast Guard', sourceDocument: 'Sortie logs', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Sortie logs', 'Daily air operations plan'],
    contextualExplanation: 'On-plan is the target — well under plan signals weather or asset problems, well over plan signals an unscheduled surge.',
    drillDownTarget: '/operations',
  },
  {
    key: 'time_to_first_rescue', module: 'ndrf', label: 'Time to First Rescue',
    description: 'Time from the hazard onset to the first confirmed rescue.', unit: 'minutes', fmt: 'full', polarity: 'lower_better',
    sourceEntity: 'Platform (derived)', sourceDocument: 'Incident onset + first rescue timestamps', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Hazard onset timestamp', 'First rescue mission record'],
    contextualExplanation: 'The single clearest measure of how fast the response mobilised — calculated once per scenario from the first confirmed rescue.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'team_duty_hours', module: 'ndrf', label: 'Team Duty Hours',
    description: 'Average continuous duty hours across deployed NDRF teams.', unit: 'hours', fmt: 'full', polarity: 'target_band',
    sourceEntity: 'NDRF Battalion', sourceDocument: 'Duty rosters', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'Has a target band — too low under-uses capacity, too high risks fatigue-driven errors and needs a rotation.',
    drillDownTarget: '/ndrf',
  },
  {
    key: 'villages_reached_with_relief', module: 'operations', label: 'Villages Reached with Relief',
    description: 'Villages that have received at least one confirmed relief delivery.', unit: 'villages', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'Relief Distribution Register', sourceDocument: 'Delivery confirmation log', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'A coverage measure distinct from total deliveries — this counts distinct villages reached at least once.',
    drillDownTarget: '/operations',
  },
  {
    key: 'lifelines_restored', module: 'operations', label: 'Lifelines Restored',
    description: 'Share of power, telecom and water service restored across affected districts.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'Power / Telecom / Water Departments', sourceDocument: 'Utility restoration reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Averages the three essential utility services back toward normal operation.',
    drillDownTarget: '/operations',
  },
  {
    key: 'interagency_requests_fulfilled', module: 'operations', label: 'Inter-agency Requests Fulfilled',
    description: 'Share of requests between responding agencies that have been fulfilled.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'SEOC', sourceDocument: 'Inter-agency request log', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Inter-agency request log'],
    contextualExplanation: "Tracks how well agencies are supporting each other's asks, not just their own mission list.",
    drillDownTarget: '/operations',
  },
  {
    key: 'average_acknowledgement_time', module: 'operations', label: 'Average Acknowledgement Time',
    description: 'Average time between a message being sent and being acknowledged.', unit: 'minutes', fmt: 'full', polarity: 'lower_better',
    sourceEntity: 'Platform (derived)', sourceDocument: 'Comms message timestamps', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Message sent timestamps', 'Message acknowledgement timestamps'],
    contextualExplanation: 'Calculated from the same message log already shown in the comms panel — a proxy for coordination responsiveness.',
    drillDownTarget: '/operations',
  },
  {
    key: 'relief_camps_wash_compliance', module: 'resources', label: 'Relief Camps with WASH Compliance',
    description: 'Share of relief camps meeting minimum water, sanitation and hygiene standards.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'Public Health Engineering Department', sourceDocument: 'Camp WASH inspection reports', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Below the warning threshold, crowded camps risk disease outbreaks — this should rise as facilities are set up.',
    drillDownTarget: '/resources',
  },
  {
    key: 'lessons_closed', module: 'after_action', label: 'Lessons Closed',
    description: 'Share of identified after-action lessons marked closed with a completed fix.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'After-Action Review', sourceDocument: 'Lessons-learned register', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Tracks accountability — a lesson identified but never closed is a gap that will recur next time.',
    drillDownTarget: '/after-action?tab=training',
  },
  {
    key: 'training_drill_coverage', module: 'after_action', label: 'Training & Drill Coverage',
    description: 'Share of planned training sessions and drills completed on schedule.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'NDRF / SDRF Training Wing', sourceDocument: 'Training calendar', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Readiness going into the next event depends on how much of the planned training calendar was actually delivered.',
    drillDownTarget: '/after-action?tab=training',
  },
  {
    key: 'sop_compliance', module: 'after_action', label: 'SOP Compliance',
    description: 'Share of tasks completed within their standard operating procedure target time.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'After-Action Review', sourceDocument: 'Task completion logs vs SOP targets', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Task completion timestamps', 'SOP target times'],
    contextualExplanation: 'Measures process discipline, not just outcomes — low compliance here often explains a slow response even when the final numbers look fine.',
    drillDownTarget: '/after-action?tab=training',
  },

  // ---- Hazard-specific additions ----
  {
    key: 'survivors_extracted', module: 'ndrf', label: 'Survivors Extracted',
    description: 'People extracted alive from collapsed structures.', unit: 'people', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'NDRF Urban Search & Rescue', sourceDocument: 'USAR mission records', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'Specific to structural-collapse rescues — the core measure of USAR team effectiveness after an earthquake.',
    drillDownTarget: '/ndrf', hazards: ['seismic'],
  },
  {
    key: 'evacuated_before_landfall', module: 'situational_awareness', label: 'Evacuated Before Landfall',
    description: 'Share of the vulnerable coastal population evacuated before the cyclone made landfall.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'District Administration / SDRF', sourceDocument: 'Pre-landfall evacuation reports', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'The single clearest measure of whether the warning window was used effectively before impact.',
    drillDownTarget: '/situational-awareness', hazards: ['cyclone'],
  },
  {
    key: 'fishermen_accounted_for', module: 'situational_awareness', label: 'Fishermen Accounted For',
    description: 'Registered fishermen confirmed safely ashore or accounted for.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'Fisheries Department / Coast Guard', sourceDocument: 'Fishermen registry cross-check', provenance: 'manual', displayType: 'chart',
    contextualExplanation: 'Fishermen at sea when a cyclone warning is issued are a distinct, high-risk group tracked separately from the general coastal population.',
    drillDownTarget: '/situational-awareness', hazards: ['cyclone'],
  },
  {
    key: 'river_level_vs_danger_mark', module: 'situational_awareness', label: 'River Level vs Danger Mark',
    description: 'Current river level as a share of the official danger mark.', unit: '%', fmt: 'pct', polarity: 'lower_better',
    sourceEntity: 'Central Water Commission', sourceDocument: 'River gauge telemetry', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'Above 100% the river has crossed its danger mark — the primary trigger for flood-stage escalation.',
    drillDownTarget: '/situational-awareness', hazards: ['flood'],
  },
  {
    key: 'inundated_area', module: 'situational_awareness', label: 'Inundated Area',
    description: 'Land area currently under flood water.', unit: 'sq km', fmt: 'full', polarity: 'lower_better',
    sourceEntity: 'NRSC–ISRO Bhuvan', sourceDocument: 'Satellite flood-extent mapping', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Grows as the flood spreads and shrinks as water recedes — the direct geographic measure of the hazard footprint.',
    drillDownTarget: '/situational-awareness', hazards: ['flood'],
  },
  {
    key: 'average_blockage_clearance_time', module: 'operations', label: 'Average Blockage Clearance Time',
    description: 'Average time to clear a landslide-blocked road once reported.', unit: 'hours', fmt: 'full', polarity: 'lower_better',
    sourceEntity: 'BRO / PWD', sourceDocument: 'Road clearance logs', provenance: 'derived', displayType: 'chart',
    derivedFrom: ['Blockage report timestamps', 'Clearance confirmation timestamps'],
    contextualExplanation: 'Calculated from the same blockage/clearance timestamps already logged for each route.',
    drillDownTarget: '/operations', hazards: ['landslide'],
  },
  {
    key: 'stranded_travellers_rescued', module: 'ndrf', label: 'Stranded Travellers Rescued',
    description: 'Travellers stranded by road blockages who have been rescued or relocated.', unit: 'people', fmt: 'count', polarity: 'higher_better',
    sourceEntity: 'NDRF / Border Roads Organisation', sourceDocument: 'Rescue mission records', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'A landslide-specific rescue category — people cut off on the road itself, not in a settlement.',
    drillDownTarget: '/ndrf', hazards: ['landslide'],
  },
  {
    key: 'structures_assessed', module: 'situational_awareness', label: 'Structures Assessed',
    description: 'Share of buildings in affected areas inspected for structural safety.', unit: '%', fmt: 'pct', polarity: 'higher_better',
    sourceEntity: 'PWD Structural Engineering Cell', sourceDocument: 'Rapid visual structural assessments', provenance: 'periodic', displayType: 'chart',
    contextualExplanation: 'Rises as engineering teams complete rapid visual assessments — unassessed buildings are an unknown risk.',
    drillDownTarget: '/situational-awareness', hazards: ['seismic'],
  },
  {
    key: 'aftershock_count', module: 'situational_awareness', label: 'Aftershock Count',
    description: 'Aftershocks recorded since the main shock.', unit: 'events', fmt: 'count', polarity: 'neutral',
    sourceEntity: 'National Centre for Seismology', sourceDocument: 'Seismograph network readings', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'A running count, not inherently good or bad — frequency tends to decay over time but spikes matter operationally.',
    drillDownTarget: '/situational-awareness', hazards: ['seismic'],
  },
  {
    key: 'aftershock_max_magnitude', module: 'situational_awareness', label: 'Aftershock Max Magnitude',
    description: 'Magnitude of the largest aftershock recorded so far.', unit: 'Mw', fmt: 'full', polarity: 'lower_better',
    sourceEntity: 'National Centre for Seismology', sourceDocument: 'Seismograph network readings', provenance: 'simulated', displayType: 'chart',
    contextualExplanation: 'A larger aftershock can cause fresh structural damage and should re-trigger assessment of already-cleared buildings.',
    drillDownTarget: '/situational-awareness', hazards: ['seismic'],
  },
];

export const INSIGHT_KINDS = [
  'critical_zone', 'unassessed_location', 'missing_person', 'resource_shortage', 'pending_rescue_mission',
  'pending_delivery', 'blocked_route', 'unmet_requirement', 'unresolved_incident', 'outstanding_recommendation',
] as const;
