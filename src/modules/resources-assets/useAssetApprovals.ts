import { useQueries } from '@tanstack/react-query';
import { apiJson } from '../../api/client';
import { useCan } from '../../auth/authStore';
import type { HazardMode } from '@shared';

export const HAZARDS: HazardMode[] = ['flood', 'cyclone', 'landslide', 'seismic'];

export interface AssetRequestRow {
  id: string; category: string; status: string; notes?: string | null;
  asset: { id: string; name: string; custodian: string } | null;
  requestedBy: string; decidedBy?: string | null; createdAt: string; decidedAt?: string | null;
}

/** Same query key as `useAssetRequests`, so the page, the sidebar and the popup all share one cache entry per hazard. */
export const assetRequestsKey = (hazard: HazardMode) => ['assetRequests', hazard] as const;

export function fetchAssetRequests(hazard: HazardMode) {
  return apiJson<AssetRequestRow[]>(`/assets/requests?scenarioHazard=${hazard}`);
}

/**
 * Asset requests still waiting for a decision, across every hazard (not just the one on screen) so a
 * request raised against another hazard still reaches the approver. Empty unless the user may approve.
 */
export function usePendingAssetApprovals(): Array<AssetRequestRow & { hazard: HazardMode }> {
  const canApprove = useCan('approveAssetRequests');
  const results = useQueries({
    queries: HAZARDS.map((h) => ({
      queryKey: assetRequestsKey(h),
      queryFn: () => fetchAssetRequests(h),
      refetchInterval: 5000,
      enabled: canApprove,
    })),
  });
  if (!canApprove) return [];
  return results.flatMap((r, i) => (r.data ?? []).filter((x) => x.status === 'Pending').map((x) => ({ ...x, hazard: HAZARDS[i] })));
}
