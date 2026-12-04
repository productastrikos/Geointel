/** Rule-based recommended actions per alert rule — same "simulated, rule-based" convention as
 * `server/modules/kpis/advisoryEngine.ts`'s per-module templates, just keyed one level more
 * specifically (per alert rule, not per module) since an alert already names its exact cause. */
export interface AlertActionTemplate {
  text: string;
  ownerAgency: string;
  etaHours: number;
}

export const ALERT_ACTION_TEMPLATES: Record<string, AlertActionTemplate[]> = {
  kpi_critical: [
    { text: 'Review this KPI’s drawer for the exact threshold and trend, and brief the duty officer.', ownerAgency: 'District EOC', etaHours: 1 },
    { text: 'Escalate to the responsible module lead if the trend is still worsening next tick.', ownerAgency: 'Incident Command', etaHours: 2 },
  ],
  river_above_danger: [
    { text: 'Issue an evacuation advisory for riverbank settlements below the current level.', ownerAgency: 'District Administration', etaHours: 1 },
    { text: 'Request an upstream inflow update from the State Flood Control Room.', ownerAgency: 'Flood Control Room', etaHours: 2 },
  ],
  sensor_offline: [
    { text: 'Dispatch a field team to inspect and reset the sensor.', ownerAgency: 'PWD Field Team', etaHours: 4 },
    { text: 'Fall back to the nearest live sensor for this reach in the meantime.', ownerAgency: 'District EOC', etaHours: 0.5 },
  ],
  road_blocked: [
    { text: 'Task a clearance crew to the blockage and confirm an alternate route.', ownerAgency: 'PWD / BRO', etaHours: 6 },
    { text: 'Reroute pending convoys and rescue teams around the block.', ownerAgency: 'Operations Cell', etaHours: 1 },
  ],
  infra_damaged: [
    { text: 'Send a structural assessment team before reopening to traffic.', ownerAgency: 'PWD / BRO', etaHours: 8 },
  ],
  shelter_overcrowded: [
    { text: 'Open an overflow relief camp or redirect new arrivals to the nearest under-capacity camp.', ownerAgency: 'District Administration', etaHours: 3 },
    { text: 'Rush an additional WASH/food consignment to this camp.', ownerAgency: 'Relief Logistics', etaHours: 4 },
  ],
  stock_low: [
    { text: 'Release emergency stock from the nearest staging area.', ownerAgency: 'Logistics Cell', etaHours: 2 },
    { text: 'Raise a resupply request to the state warehouse.', ownerAgency: 'District Administration', etaHours: 6 },
  ],
  team_overduty: [
    { text: 'Rotate in a fresh team and stand this one down for rest.', ownerAgency: 'NDRF Battalion HQ', etaHours: 2 },
  ],
  convoy_delayed: [
    { text: 'Identify an alternate route for this convoy around the blockage.', ownerAgency: 'Operations Cell', etaHours: 1 },
  ],
  aftershock: [
    { text: 'Re-inspect previously cleared structures near the epicentre before re-occupation.', ownerAgency: 'Structural Assessment Team', etaHours: 3 },
    { text: 'Reissue the public safety advisory for aftershocks.', ownerAgency: 'District EOC', etaHours: 0.5 },
  ],
  aftershock_outlook: [
    { text: 'Keep search teams out of partially collapsed structures unless shored; brief all teams on aftershock safety.', ownerAgency: 'NDRF / USAR Lead', etaHours: 1 },
    { text: 'Re-issue the public "stay out of damaged buildings" advisory and keep relief camps in open ground.', ownerAgency: 'District EOC', etaHours: 1 },
    { text: 'Pre-position medical teams and keep hospital surge beds free for the next 24h.', ownerAgency: 'Health Department', etaHours: 3 },
  ],
  quake_rain_slope: [
    { text: 'Close the hill road below the shaken slopes.', ownerAgency: 'PWD / BRO', etaHours: 1 },
    { text: 'Move people below the slope to safe ground.', ownerAgency: 'District Administration', etaHours: 3 },
    { text: 'Send the clearance crew once the rain stops.', ownerAgency: 'PWD / BRO', etaHours: 6 },
  ],
  rain_threshold: [
    { text: 'Close the hill road.', ownerAgency: 'PWD / BRO', etaHours: 1 },
    { text: 'Move people below the slope to safe ground.', ownerAgency: 'District Administration', etaHours: 3 },
    { text: 'Send the clearance crew once the rain stops.', ownerAgency: 'PWD / BRO', etaHours: 6 },
  ],
  felt_tremor: [
    { text: 'Tell everyone: drop, cover, hold on.', ownerAgency: 'District EOC', etaHours: 0.5 },
    { text: 'Keep people out of cracked buildings.', ownerAgency: 'Structural Assessment Team', etaHours: 1 },
    { text: 'Keep relief camps and tents on open ground.', ownerAgency: 'District Administration', etaHours: 1 },
  ],
  request_overdue: [
    { text: 'Action this request immediately or reassign it to an agency with spare capacity.', ownerAgency: 'Incident Command', etaHours: 1 },
    { text: 'Call the requesting agency with a revised ETA.', ownerAgency: 'District EOC', etaHours: 0.5 },
  ],
};
