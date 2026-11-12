import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from '../../api/client';
import type { HazardMode } from '@shared';
import type { SectorNeed, SPHERE_STANDARDS } from '@simulation';

export function useHumanitarianNeeds(hazard: HazardMode) {
  return useQuery({
    queryKey: ['humanitarianNeeds', hazard],
    queryFn: () => apiJson<{ assumptions: typeof SPHERE_STANDARDS; needs: SectorNeed[] }>(`/assets/humanitarian-needs?scenarioHazard=${hazard}`),
    refetchInterval: 5000,
  });
}

export function useCreateAssetRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { scenarioHazard: HazardMode; category: string; notes?: string }) =>
      apiJson<{ id: string; status: string; suggestedAssetId: string | null }>('/assets/requests', { method: 'POST', body: JSON.stringify(vars) }),
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['assetRequests', vars.scenarioHazard] }),
  });
}

export function useAssetRequests(hazard: HazardMode) {
  return useQuery({
    queryKey: ['assetRequests', hazard],
    queryFn: () => apiJson<Array<{ id: string; category: string; status: string; asset: { id: string; name: string; custodian: string } | null; requestedBy: string; createdAt: string }>>(`/assets/requests?scenarioHazard=${hazard}`),
  });
}

export function useDecideAssetRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { requestId: string; decision: 'Approved' | 'Rejected'; hazard: HazardMode }) =>
      apiJson<{ id: string; status: string }>(`/assets/requests/${vars.requestId}/decision`, { method: 'POST', body: JSON.stringify({ decision: vars.decision }) }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['assetRequests', vars.hazard] });
      qc.invalidateQueries({ queryKey: ['scenario', vars.hazard] });
    },
  });
}
