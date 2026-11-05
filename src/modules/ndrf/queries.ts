import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiJson } from '../../api/client';
import type { ScenarioData, HazardMode } from '@shared';

export function useUpdateTeamStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { teamId: string; status: string; hazard: HazardMode }) =>
      apiJson<{ id: string; status: string }>(`/ndrf/tasks/${vars.teamId}`, { method: 'PATCH', body: JSON.stringify({ status: vars.status }) }),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: ['scenario', vars.hazard] });
      const prev = qc.getQueryData<ScenarioData>(['scenario', vars.hazard]);
      if (prev) {
        qc.setQueryData<ScenarioData>(['scenario', vars.hazard], {
          ...prev,
          ndrfTeams: prev.ndrfTeams.map((t) => (t.id === vars.teamId ? { ...t, status: vars.status as never } : t)),
        });
      }
      return { prev };
    },
    onError: (_err, vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(['scenario', vars.hazard], ctx.prev);
    },
    onSettled: (_data, _err, vars) => qc.invalidateQueries({ queryKey: ['scenario', vars.hazard] }),
  });
}
