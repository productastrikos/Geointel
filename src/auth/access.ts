import type { AuthUser, Role } from '@shared';

/** One table drives the sidebar, the route guard and the post-login landing page. */
export type NavKey = 'sa' | 'resources' | 'ndrf' | 'operations' | 'aar-report' | 'aar-analytics' | 'aar-lessons' | 'sources';

const ALL: NavKey[] = ['sa', 'resources', 'ndrf', 'operations', 'aar-report', 'aar-analytics', 'aar-lessons', 'sources'];

export const ROLE_ACCESS: Record<Role, NavKey[]> = {
  admin: ALL,
  commander: ALL,
  agency_officer: ['sa', 'resources', 'ndrf', 'operations'],
  analyst: ['sa', 'operations', 'aar-report', 'aar-analytics', 'aar-lessons', 'sources'],
  viewer: ['sa', 'aar-report', 'aar-analytics', 'sources'],
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Admin', commander: 'Commander', agency_officer: 'Agency Officer', analyst: 'Analyst', viewer: 'Viewer / Presentation',
};

export const READ_ONLY_ROLES: Role[] = ['analyst', 'viewer'];

export function pathToNavKey(pathname: string): NavKey | null {
  if (pathname === '/' || pathname.startsWith('/situational-awareness')) return 'sa';
  if (pathname.startsWith('/resources')) return 'resources';
  if (pathname.startsWith('/ndrf')) return 'ndrf';
  if (pathname.startsWith('/operations')) return 'operations';
  if (pathname.startsWith('/sources')) return 'sources';
  if (pathname.startsWith('/after-action')) {
    const tab = pathname.split('/')[2];
    if (tab === 'report') return 'aar-report';
    if (tab === 'lessons-training') return 'aar-lessons';
    return 'aar-analytics';
  }
  return null;
}

export function canAccessNav(role: Role | undefined, key: NavKey): boolean {
  return !!role && ROLE_ACCESS[role].includes(key);
}

export function canAccessPath(role: Role | undefined, pathname: string): boolean {
  const key = pathToNavKey(pathname);
  return key === null ? true : canAccessNav(role, key);
}

/** Where a role starts: officers land on their own agency's working page. */
export function landingPathFor(user: Pick<AuthUser, 'role' | 'agencyName'> | null | undefined): string {
  switch (user?.role) {
    case 'agency_officer':
      return /air force|iaf/i.test(user.agencyName ?? '') ? '/operations' : '/ndrf';
    case 'analyst':
      return '/after-action/analytics';
    default:
      return '/situational-awareness';
  }
}
