import { z } from 'zod';

export const hazardModeSchema = z.enum(['cyclone', 'flood', 'landslide', 'seismic']);
export const roleSchema = z.enum(['admin', 'commander', 'agency_officer', 'analyst', 'viewer']);
export const horizonSchema = z.enum(['12H', '24H', '7D', '30D', '90D', '180D', '1Y']);
export const exportFormatSchema = z.enum(['PDF', 'EXCEL', 'CSV', 'PNG']);
export const teamStatusSchema = z.enum(['Assigned', 'En-route', 'On-site', 'Completed']);
export const assetStatusSchema = z.enum(['Available', 'Deployed', 'En-route', 'Under repair']);
export const assetRequestStatusSchema = z.enum(['Pending', 'Approved', 'Rejected']);
export const kpiModuleSchema = z.enum(['situational_awareness', 'resources', 'ndrf', 'operations', 'after_action']);
export const alertSeveritySchema = z.enum(['info', 'medium', 'high', 'critical']);
export const alertStatusSchema = z.enum(['new', 'acknowledged', 'assigned', 'resolved']);

export const loginSchema = z.object({
  email: z.string().min(1),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

export const kpiQuerySchema = z.object({
  horizon: horizonSchema.optional().default('24H'),
  district: z.string().optional(),
  forecast: z.coerce.boolean().optional().default(true),
  compare: z.coerce.boolean().optional().default(true),
});
export type KpiQueryInput = z.infer<typeof kpiQuerySchema>;

export const assetRequestCreateSchema = z.object({
  scenarioHazard: hazardModeSchema,
  category: z.string().min(1),
  notes: z.string().max(500).optional(),
});
export type AssetRequestCreateInput = z.infer<typeof assetRequestCreateSchema>;

export const assetRequestDecisionSchema = z.object({
  decision: z.enum(['Approved', 'Rejected']),
  assetId: z.string().uuid().optional(),
});
export type AssetRequestDecisionInput = z.infer<typeof assetRequestDecisionSchema>;

export const teamStatusUpdateSchema = z.object({
  status: teamStatusSchema,
});
export type TeamStatusUpdateInput = z.infer<typeof teamStatusUpdateSchema>;

export const messageCreateSchema = z.object({
  channelId: z.string().uuid(),
  text: z.string().min(1).max(2000),
});
export type MessageCreateInput = z.infer<typeof messageCreateSchema>;

export const messageAckSchema = z.object({
  ack: z.boolean(),
});
export type MessageAckInput = z.infer<typeof messageAckSchema>;

export const planBuilderRequestSchema = z.object({
  scenarioHazard: hazardModeSchema,
  need: z.string().min(1),
  targetLat: z.number().min(-90).max(90),
  targetLng: z.number().min(-180).max(180),
});
export type PlanBuilderRequestInput = z.infer<typeof planBuilderRequestSchema>;

export const advisoryApplySchema = z.object({
  advisoryId: z.string().min(1),
  scenarioHazard: hazardModeSchema,
});
export type AdvisoryApplyInput = z.infer<typeof advisoryApplySchema>;

export const alertListQuerySchema = z.object({
  scenarioHazard: hazardModeSchema,
  severity: alertSeveritySchema.optional(),
  module: kpiModuleSchema.optional(),
  status: alertStatusSchema.optional(),
  agency: z.string().optional(),
});
export type AlertListQueryInput = z.infer<typeof alertListQuerySchema>;

export const alertActionSchema = z.object({ scenarioHazard: hazardModeSchema });
export type AlertActionInput = z.infer<typeof alertActionSchema>;

export const alertAssignSchema = z.object({ scenarioHazard: hazardModeSchema, agency: z.string().min(1).max(100) });
export type AlertAssignInput = z.infer<typeof alertAssignSchema>;

export const alertResolveSchema = z.object({ scenarioHazard: hazardModeSchema, note: z.string().min(1).max(500) });
export type AlertResolveInput = z.infer<typeof alertResolveSchema>;

export const alertSnoozeSchema = z.object({ scenarioHazard: hazardModeSchema, minutes: z.number().min(1).max(120).optional().default(15) });
export type AlertSnoozeInput = z.infer<typeof alertSnoozeSchema>;

export const alertApplyActionSchema = z.object({
  scenarioHazard: hazardModeSchema, actionText: z.string().min(1).max(300), ownerAgency: z.string().min(1).max(100),
});
export type AlertApplyActionInput = z.infer<typeof alertApplyActionSchema>;

export const assistanceRequestListQuerySchema = z.object({
  scenarioHazard: hazardModeSchema,
  incidentId: z.string().optional(),
  status: z.string().optional(),
});
export type AssistanceRequestListQueryInput = z.infer<typeof assistanceRequestListQuerySchema>;

export const assistanceRequestCreateSchema = z.object({
  scenarioHazard: hazardModeSchema,
  incidentId: z.string().min(1),
  assistanceType: z.string().min(1),
  reason: z.string().min(1).max(500),
  priority: alertSeveritySchema,
  requestingAgency: z.string().min(1).max(100),
});
export type AssistanceRequestCreateInput = z.infer<typeof assistanceRequestCreateSchema>;

export const responsePlanCreateSchema = z.object({
  scenarioHazard: hazardModeSchema,
  routeId: z.string().min(1).max(40),
  routeLabel: z.string().min(1).max(120),
  routeVia: z.string().max(160).default(''),
  etaH: z.number().min(0).max(240),
  trigger: z.string().min(1).max(240),
  agencies: z.array(z.string().min(1).max(60)).min(1).max(12),
});
export type ResponsePlanCreateInput = z.infer<typeof responsePlanCreateSchema>;

export const responsePlanDecisionSchema = z.object({
  scenarioHazard: hazardModeSchema,
  decision: z.enum(['approve', 'reject']),
  note: z.string().max(300).optional(),
  /** The mode the authority authorises — defaults to the one proposed; may be switched (e.g. helicopter → boat). */
  routeId: z.string().min(1).max(40).optional(),
  routeLabel: z.string().min(1).max(120).optional(),
  routeVia: z.string().max(160).optional(),
  etaH: z.number().min(0).max(240).optional(),
});
export type ResponsePlanDecisionInput = z.infer<typeof responsePlanDecisionSchema>;

export const assistanceRequestActionSchema = z.object({ scenarioHazard: hazardModeSchema });
export type AssistanceRequestActionInput = z.infer<typeof assistanceRequestActionSchema>;

/** The "Show rejected-request path" demo button — stages a scripted rejected request plus its
 * alternative on a chosen incident, so Demo Mode's walkthrough is repeatable on demand. */
export const assistanceDemoRejectedPathSchema = z.object({ scenarioHazard: hazardModeSchema, incidentId: z.string().min(1) });
export type AssistanceDemoRejectedPathInput = z.infer<typeof assistanceDemoRejectedPathSchema>;

export const operationalInsightQuerySchema = z.object({
  scenarioHazard: hazardModeSchema,
  kind: z.string().min(1),
  search: z.string().optional(),
  district: z.string().optional(),
  status: z.string().optional(),
  sortBy: z.string().optional(),
  sortDir: z.enum(['asc', 'desc']).optional().default('asc'),
});
export type OperationalInsightQueryInput = z.infer<typeof operationalInsightQuerySchema>;

export const exportCreateSchema = z.object({
  scenarioHazard: hazardModeSchema.optional(),
  format: exportFormatSchema,
  title: z.string().min(1).max(200),
  subtitle: z.string().max(300).optional(),
  sections: z.array(z.object({
    type: z.enum(['kpis', 'chart', 'table', 'ai', 'text', 'kv']),
    title: z.string(),
    include: z.boolean().optional(),
    data: z.unknown().optional(),
  })),
});
export type ExportCreateInput = z.infer<typeof exportCreateSchema>;

export const userCreateSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  role: roleSchema,
  agencyId: z.string().uuid().nullable().optional(),
});
export type UserCreateInput = z.infer<typeof userCreateSchema>;

/** The agency that operates a response mode — its officer accepts the tasking. Helicopters are the Air Force's; every
 * other mode (boat, bus, road convoy, foot team, vessel) is coordinated by NDRF as lead responder. */
export function planOwnerAgency(routeId: string): 'IAF' | 'NDRF' {
  return routeId === 'heli' ? 'IAF' : 'NDRF';
}
/** Does a user's agency name (e.g. "Indian Air Force", "NDRF") match a plan's owner agency code? */
export function agencyMatchesOwner(agencyName: string | null | undefined, owner: string): boolean {
  const a = (agencyName ?? '').toLowerCase();
  if (!a) return false;
  return owner === 'IAF' ? /air force|iaf/.test(a) : a.includes(owner.toLowerCase());
}
