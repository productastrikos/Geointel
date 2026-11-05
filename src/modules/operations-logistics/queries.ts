import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from '../../api/client';
import type { HazardMode } from '@shared';

export function useSendMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { channelId: string; text: string; hazard: HazardMode }) =>
      apiJson<{ id: string }>('/operations/messages', { method: 'POST', body: JSON.stringify({ channelId: vars.channelId, text: vars.text }) }),
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['scenario', vars.hazard] }),
  });
}

export function useAckMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { messageId: string; ack: boolean; hazard: HazardMode }) =>
      apiJson<{ id: string; ack: boolean }>(`/operations/messages/${vars.messageId}/ack`, { method: 'POST', body: JSON.stringify({ ack: vars.ack }) }),
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['scenario', vars.hazard] }),
  });
}

export interface PlanSuggestion {
  assetId: string; assetName: string; category: string; distanceKm: number; etaHours: number; routeName: string | null; pos: [number, number];
}

export function useBuildPlan() {
  return useMutation({
    mutationFn: (vars: { scenarioHazard: HazardMode; need: string; targetLat: number; targetLng: number }) =>
      apiJson<PlanSuggestion>('/operations/plans', { method: 'POST', body: JSON.stringify(vars) }),
  });
}

export interface ReliefGapPoint {
  id: string; name: string; pos: [number, number]; weight: number; occupancy: number | null; capacity: number | null;
}

export function useReliefGaps(hazard: HazardMode) {
  return useQuery({
    queryKey: ['reliefGaps', hazard],
    queryFn: () => apiJson<{ points: ReliefGapPoint[] }>(`/relief/gaps?scenarioHazard=${hazard}`),
  });
}
