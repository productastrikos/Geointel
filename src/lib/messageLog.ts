import type { AssistanceRequest } from '@shared';
import { fmtSimTime } from './format';

/**
 * Inter-agency message log (brief Phase 5b) — every entry is derived from a REAL
 * AssistanceRequest.history transition, never fabricated chatter. The free-text "Inter-agency
 * communication" panel already on this module (scenario.commsMessages, user-typed) is a separate,
 * pre-existing feature and is untouched by this.
 */

export type MessageType = 'SITREP' | 'LOGSTAT' | 'RFI' | 'RFA' | 'MEDEVAC';
export type Precedence = 'Flash' | 'Immediate' | 'Priority' | 'Routine';

export interface DerivedMessage {
  id: string;
  requestId: string;
  from: string;
  to: string;
  type: MessageType;
  precedence: Precedence;
  time: string;
  atIso: string;
  status: string;
}

const TYPE_FOR_ASSISTANCE: Record<string, MessageType> = {
  RFA: 'RFA', RFI: 'RFI', MEDEVAC: 'MEDEVAC', 'Air lift': 'LOGSTAT', Boats: 'LOGSTAT', 'Engineer equipment': 'LOGSTAT',
};

const PRECEDENCE_FOR_PRIORITY: Record<string, Precedence> = {
  critical: 'Flash', high: 'Immediate', medium: 'Priority', info: 'Routine',
};

/** Every request's own status history becomes one message each: the initial `requested` entry is
 * the real RFA/RFI/MEDEVAC/LOGSTAT (classified from the request's own assistanceType), everything
 * after it is a SITREP-style status confirmation back to the requesting agency. */
export function deriveMessageLog(requests: AssistanceRequest[]): DerivedMessage[] {
  const out: DerivedMessage[] = [];
  for (const req of requests) {
    const baseType = TYPE_FOR_ASSISTANCE[req.assistanceType] ?? 'LOGSTAT';
    const precedence = PRECEDENCE_FOR_PRIORITY[req.priority] ?? 'Routine';
    for (const h of req.history) {
      const isInitial = h.status === 'requested';
      out.push({
        id: `${req.id}-${h.tick}-${h.status}`,
        requestId: req.id,
        from: isInitial ? req.requestingAgency : 'State EOC',
        to: isInitial ? 'State EOC' : req.requestingAgency,
        type: isInitial ? baseType : 'SITREP',
        precedence,
        time: fmtSimTime(h.at),
        atIso: h.at,
        status: h.status,
      });
    }
  }
  return out.sort((a, b) => (a.atIso < b.atIso ? 1 : -1));
}
