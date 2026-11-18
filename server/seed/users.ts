/**
 * Roles and demo user accounts — hardcoded, no database. Loaded into the in-memory store at start-up
 * (`run.ts → seedRolesAndUsers`); login and JWT auth read them from there.
 *
 * DEMO credentials: change the passwords (and hide the demo-login block in `src/auth/Login.tsx`)
 * before exposing the site publicly — see Deploy.md.
 */
export const DEMO_PASSWORD = 'Demo1234!';
export const ADMIN_PASSWORD = 'Astrikos2026';

export const ROLE_DEFS = [
  { key: 'ADMIN', label: 'Admin', description: 'Manages users, agencies and platform settings.' },
  { key: 'COMMANDER', label: 'Commander', description: 'Full operational control and approvals (NDRF / Army / State).' },
  { key: 'AGENCY_OFFICER', label: 'Agency Officer', description: "Sees and updates only their own agency's assets, teams and tasks." },
  { key: 'ANALYST', label: 'Analyst', description: 'Read-only, plus analytics and exports.' },
  { key: 'VIEWER', label: 'Viewer / Presentation', description: 'Read-only demo account for presentations.' },
] as const;

export type RoleKey = (typeof ROLE_DEFS)[number]['key'];

export interface DemoUser {
  email: string;
  name: string;
  role: RoleKey;
  /** Name of the agency the user belongs to (must match a fixture agency), or null. */
  agency: string | null;
  password: string;
}

export const DEMO_USERS: DemoUser[] = [
  { email: 'admin', name: 'Admin', role: 'ADMIN', agency: null, password: ADMIN_PASSWORD },
  { email: 'commander@geointel.demo', name: 'Commander (Demo)', role: 'COMMANDER', agency: null, password: DEMO_PASSWORD },
  { email: 'officer.ndrf@geointel.demo', name: 'NDRF Agency Officer (Demo)', role: 'AGENCY_OFFICER', agency: 'NDRF', password: DEMO_PASSWORD },
  { email: 'officer.iaf@geointel.demo', name: 'IAF Agency Officer (Demo)', role: 'AGENCY_OFFICER', agency: 'Indian Air Force', password: DEMO_PASSWORD },
  { email: 'analyst@geointel.demo', name: 'Analyst (Demo)', role: 'ANALYST', agency: null, password: DEMO_PASSWORD },
  { email: 'viewer@geointel.demo', name: 'Viewer (Demo)', role: 'VIEWER', agency: null, password: DEMO_PASSWORD },
];
