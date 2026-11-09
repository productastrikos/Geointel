import { create } from 'zustand';
import type { AuthUser } from '@shared';
import { loadSession, login as apiLogin, logout as apiLogout, type Session } from '../api/client';

interface AuthState {
  user: AuthUser | null;
  status: 'idle' | 'authenticating' | 'authenticated' | 'error';
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  restore: () => void;
}

// Read synchronously at store creation, not in a useEffect: a useEffect runs
// after the first render, but route guards (RequireAuth) check `user` during
// that first render. On a hard reload of a deep link (e.g. /ndrf), that race
// would bounce a valid session to /login before the effect ever ran.
const initialSession = loadSession();

export const useAuthStore = create<AuthState>((set) => ({
  user: initialSession?.user ?? null,
  status: initialSession ? 'authenticated' : 'idle',
  error: null,

  restore: () => {
    const session = loadSession();
    if (session) set({ user: session.user, status: 'authenticated' });
  },

  login: async (email, password) => {
    set({ status: 'authenticating', error: null });
    try {
      const session: Session = await apiLogin(email, password);
      set({ user: session.user, status: 'authenticated', error: null });
    } catch (err) {
      set({ status: 'error', error: err instanceof Error ? err.message : 'Login failed.' });
      throw err;
    }
  },

  logout: async () => {
    await apiLogout();
    set({ user: null, status: 'idle' });
  },
}));

const CAN_SEE: Record<string, AuthUser['role'][]> = {
  approveAssetRequests: ['admin', 'commander'],
  createAssetRequest: ['admin', 'commander', 'agency_officer'],
  updateTeamTask: ['admin', 'commander', 'agency_officer'],
  sendMessage: ['admin', 'commander', 'agency_officer'],
  buildPlan: ['admin', 'commander'],
  controlSimulation: ['admin', 'commander'],
  applyAdvisory: ['admin', 'commander', 'agency_officer'],
  manageAlerts: ['admin', 'commander', 'agency_officer'],
  createAssistanceRequest: ['admin', 'commander', 'agency_officer'],
  approveAssistanceRequest: ['admin', 'commander'],
  manageUsers: ['admin'],
};

/** Mirrors server/plugins/rbac.ts's capability matrix, for hiding actions the server would reject anyway. */
export function useCan(capability: keyof typeof CAN_SEE): boolean {
  const role = useAuthStore((s) => s.user?.role);
  if (!role) return false;
  return CAN_SEE[capability]?.includes(role) ?? false;
}
