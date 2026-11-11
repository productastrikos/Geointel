# ASTRIKOS GEOINTEL

Multi-Hazard Intelligence & Disaster Response Platform — a map-first command-centre for HADR (Humanitarian Assistance & Disaster Relief) operations, built on the Astrikos UI design system. A React client talks to a real Node/Fastify API backed by PostgreSQL + PostGIS, with JWT auth, role-based access control, and live WebSocket updates. All domain data is **seeded as simulated** and clearly labelled as such in the UI (the "SIMULATED DATA" badge) — see [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) for how to point it at a real feed.

This is a **single flat repository** — one `package.json` at the root, no npm workspaces, no `/client` package. The frontend lives at `src/`, the API at `server/`, both run from the same root `npm run dev`.

## Folder map

```
GEOINTEL/
├── package.json, package-lock.json       one package, no workspaces
├── index.html, vite.config.ts, tailwind.config.js, postcss.config.js
├── tsconfig.json (frontend), tsconfig.server.json (server), eslint.config.js
├── .env.example, .env, .gitignore, README.md
├── Dockerfile.client, Dockerfile.server, docker-compose.yml
├── prisma/                 schema.prisma, migrations/
├── public/                 favicon, logo, static images
├── simulation/              the isomorphic simulation core (rng, types, state, events, rules, kpiDerive) —
│                            pure TypeScript, no Prisma/Fastify/DOM, imported by both server/ and src/
├── scripts/                 validate-kpis.ts, check-env.ts
├── docs/                    KPI_CONTRACT.md, DATA_SOURCES.md, API.md, Astrikos_UI_Theme_26oct26.md
├── src/
│   ├── main.tsx, App.tsx, routes.tsx
│   ├── modules/                        one folder per sidebar module
│   │   ├── situational-awareness/      module 1 — index.tsx
│   │   ├── resources-assets/           module 2 — index.tsx, queries.ts
│   │   ├── ndrf/                       module 3 — index.tsx, queries.ts
│   │   ├── operations-logistics/       module 4 — index.tsx, queries.ts
│   │   ├── after-action-review/        module 5 — index.tsx + 3 tabs
│   │   │   ├── execution-analytics.tsx
│   │   │   ├── drawbacks-gaps.tsx
│   │   │   └── training-readiness.tsx
│   │   └── sources/                    data sources & provenance screen
│   ├── auth/                           Login.tsx, authStore.ts, RequireAuth.tsx
│   ├── components/
│   │   ├── layout/                     Shell, Header, Sidebar, HazardSwitcher, PresentationMode…
│   │   ├── map/                        MapPanel, HeatLayer, MovingMarker, useMapTokens
│   │   ├── kpi/                        KpiCard, KpiDrawer, TrendChart, BreakdownChart, badges.tsx
│   │   ├── tables/                     OperationalInsightsTable
│   │   ├── advisory/                   AdvisoryStrip, AdvisoryPopover, OverviewAdvisoryPanel
│   │   ├── studio/                     DocumentStudio, PaperChart, sheets
│   │   └── ui/                         Primitives, Modal, Toasts — design-system primitives
│   ├── api/                            client.ts, queryClient.ts, queries.ts (cross-module queries)
│   ├── hooks/                          useLiveUpdates (WebSocket + static-mode fallback), useAnimatedNumber, useThrottledValue
│   ├── simulation/                     staticRunner.ts — runs the `simulation/` core in the browser (no backend)
│   ├── store/                          uiStore.ts (UI/hazard-mode state), simulationStore.ts (live tick/snapshot data)
│   ├── lib/                            format.ts, hazardLabels.ts, theme.ts, tokens.ts, kpiTiers.ts
│   ├── styles/                         theme.css
│   └── types/                          shared types + Zod schemas, imported by src/ and server/ as `@shared`
└── server/
    ├── index.ts, app.ts, config.ts, db.ts, health.ts
    ├── plugins/                         auth (JWT), rbac, security (helmet+cors+rate-limit), websocket
    ├── lib/                             geo.ts, scenarioRepo.ts — cross-module server services
    ├── simulation/                      engine.ts (the tick loop, per-hazard instances, control primitives),
    │                                    persistence.ts (KpiSnapshot/SimulationSnapshot/SimulationEvent writes),
    │                                    mappers.ts (live state → wire types)
    ├── modules/                         mirrors the front end, one folder per module
    │   ├── situational-awareness/       routes.ts
    │   ├── resources-assets/            routes.ts
    │   ├── ndrf/                        routes.ts
    │   ├── operations-logistics/        routes.ts, relief.routes.ts, planBuilder.ts
    │   ├── after-action-review/         routes.ts (incl. GET /replay — real event-log replay)
    │   ├── kpis/                        routes.ts, kpiStatus.ts, kpiInsight.ts, advisoryEngine.ts,
    │   │                                advisoryRules.ts, validateKpiContract.ts, operationalInsights.routes.ts,
    │   │                                advisories.routes.ts, sources.routes.ts
    │   ├── auth/                        routes.ts, admin.routes.ts
    │   ├── simulation/                  routes.ts — pause/resume/speed/freeze/reset controls
    │   └── exports/                     routes.ts, exporters.ts (PDF, Excel, CSV, PNG)
    ├── seed/                            run.ts + fixtures/ (Gujarat cyclone; Arunachal flood, landslide, seismic) —
    │                                    the simulation engine's initial-state baseline, not live numbers
    ├── test/                            Vitest suite
    └── types/                           fastify.d.ts
```

## Where to find what

| I want to change… | Look in |
|---|---|
| Situational Awareness module (map, KPIs, alerts) | `src/modules/situational-awareness/`, `server/modules/situational-awareness/` |
| Resources & Asset Management | `src/modules/resources-assets/`, `server/modules/resources-assets/` |
| NDRF | `src/modules/ndrf/`, `server/modules/ndrf/` |
| Operations & Logistics (messaging, plan builder, relief heat layer) | `src/modules/operations-logistics/`, `server/modules/operations-logistics/` |
| After-Action Review (3 tabs) | `src/modules/after-action-review/`, `server/modules/after-action-review/` |
| KPI status/trend/advisory engine | `server/modules/kpis/` |
| KPI card / drawer / badges (client) | `src/components/kpi/` |
| The map itself (layers, markers, theming) | `src/components/map/` |
| Sidebar, header, hazard switcher, presentation mode | `src/components/layout/` |
| Login, auth store, role helpers (`useCan`), route guard | `src/auth/` |
| JWT signing/verification, RBAC capability matrix, WebSocket hub | `server/plugins/` |
| Export generation (PDF/Excel/CSV/PNG) | `server/modules/exports/`, UI trigger in `src/components/studio/` |
| Shared types/Zod schemas (both client and server, via `@shared`) | `src/types/` |
| Seed data / demo scenarios (the simulation's initial-state baseline) | `server/seed/` |
| The simulation engine itself — tick loop, consistency rules, KPI derivation | `simulation/` (isomorphic core), `server/simulation/engine.ts` (server wiring) |
| Pause/resume/speed/freeze/reset controls | `src/components/layout/SimulationControls.tsx`, `server/modules/simulation/routes.ts` |
| Live client store (what every page reads live numbers from) | `src/store/simulationStore.ts`, `src/hooks/useLiveUpdates.ts` |
| After-Action replay | `server/modules/after-action-review/routes.ts` (`GET /replay`), `src/modules/after-action-review/execution-analytics.tsx` |

### Deliberate deviations from a literal one-to-one file mapping

These are structural judgement calls made while flattening the repo — flagged here so they're easy to revisit:

- **`server/app.ts` is kept separate from `server/index.ts`.** `app.ts` exports `buildApp()` (builds and configures the Fastify instance but never calls `.listen()`); `index.ts` imports it and starts the real listener. This split exists because `server/test/*.test.ts` imports `buildApp` to test routes via Fastify's `app.inject()` without opening a real socket — collapsing the two into one `index.ts` would break that.
- **`cors`, `helmet` and `rate-limit` are consolidated into one `server/plugins/security.ts`** (`registerSecurity(app)`) rather than three near-empty wrapper files, since each is a single `app.register(...)` call with no logic of its own.
- **TanStack Query hooks stay in `src/api/queries.ts` / each module's `queries.ts`**, not under `src/hooks/`. `src/hooks/` holds only `useLiveUpdates` (the WebSocket subscription hook) — the data-fetching hooks are typed API wrappers, co-located with the API client they call.
- **The AI-advisory block is rendered inline inside `src/components/kpi/KpiDrawer.tsx`**, not as a separate `AdvisoryBlock` component — the current UI doesn't need it standalone, and extracting one that's never reused elsewhere would be speculative.
- **`ProvenanceChip`, `KpiStatusBadge` and `TrendArrow`** live in `src/components/kpi/badges.tsx` (KPI-specific badges), while generic design-system primitives (`Panel`, `StatusChip`, `RagLabel`, `Callout`, etc.) stay in `src/components/ui/Primitives.tsx`.

## Stack

- **Client**: React 18, TypeScript, Vite, Tailwind, `theme.css` (full Astrikos token/component system), `react-router-dom`, `zustand` (UI state) + `@tanstack/react-query` (server state), `react-leaflet` + `leaflet.heat`, `recharts`, `lucide-react`.
- **Server**: Fastify 4, TypeScript (strict, ESM/NodeNext), Zod validation, Prisma 5 + PostgreSQL/PostGIS, `jsonwebtoken` + `bcryptjs`, `@fastify/websocket`, `@fastify/helmet`/`cors`/`rate-limit`, `@fastify/swagger` + `swagger-ui` (API docs), `pdfkit` + `exceljs` + `sharp` (server-side export generation), Vitest for tests.
- **Shared**: `src/types/` — Zod + plain TypeScript types, imported by the client directly and by the server via the `@shared` path alias (configured in both `tsconfig.json`/`vite.config.ts` and `tsconfig.server.json`; `tsx` resolves it at runtime too).

## Setup

1. **Install Node.js** (v20+) from [nodejs.org](https://nodejs.org) and **Docker Desktop** from [docker.com](https://www.docker.com/products/docker-desktop/). Start Docker Desktop and wait for it to say "Engine running."
2. Clone/open this repo, then from the repo root:
   ```
   npm install
   ```
3. Copy the environment file:
   ```
   copy .env.example .env
   ```
   The defaults work out of the box for local dev. Note: the Postgres container listens on **port 5433**, not 5432 — many Windows machines already have a native PostgreSQL service on 5432, and a second service silently steals that port's traffic instead of erroring, which is a confusing failure to debug. If 5433 is also taken on your machine, change `POSTGRES_PORT` and `DATABASE_URL`'s port together in `.env`. Run `npm run check:env` any time to confirm every required variable is set.
4. Bring up the database:
   ```
   npm run db:up
   ```
5. Apply the schema (creates every table, enables PostGIS, adds GIST spatial indexes):
   ```
   npm run db:migrate
   ```
6. Seed the four scenarios, demo users, roles and agencies:
   ```
   npm run db:seed
   ```
7. Start both the API and the client:
   ```
   npm run dev
   ```
   Client: http://localhost:5173 · API: http://localhost:4000 · API docs (Swagger UI): http://localhost:4000/docs

Alternative one-command path: `npm run docker:up` builds and runs Postgres, the server and the client all as containers (slower to start, no local Node/npm needed for the app itself — you still need Node installed to run the root npm scripts).

### Other scripts

```
npm run dev          # API + client together
npm run dev:web       # client only (Vite)
npm run dev:api       # API only (tsx watch)
npm run build         # type-check server + production client build
npm run start         # run the compiled server (after npm run build)
npm run test          # Vitest suite (server/test)
npm run lint          # ESLint across src/ and server/
npm run validate:kpis # re-run the KPI contract validator standalone
npm run check:env     # confirm required env vars are set
npm run check:links    # re-check every Sources-screen external link (see "Sources link checking" below)
```

### Sources link checking

The Sources screen (`src/modules/sources/index.tsx`) lists every government/agency site a KPI or table's data is attributed to. A link is only ever rendered as clickable — never a dead or error-prone one — based on two files in `server/seed/`:

- **`linkCheckStatus.json`** — written by `npm run check:links` (`scripts/check-links.ts`). For every unique `externalUrl` in `server/seed/sources.ts`, it sends a browser-like request (HEAD, falling back to GET), retries up to 3 attempts with a 10s timeout each, and records `{ ok, httpStatus, reason, detail, checkedAt }` keyed by URL. `reason` is one of `blocked` (401/403), `dns`, `timeout`, `tls`, `http_error`, or `network` — so a dead link can be told apart from one that's merely restricted from wherever the check was run. This file is fully regenerated by every run; **never hand-edit it**.
- **`linkManualOverrides.json`** — optional, hand-maintained, never touched by `npm run check:links`. For a link the automated checker can't reach (a TLS quirk, geo-blocking, a slow government server) but a human has actually opened and confirmed themselves, add an entry keyed by the exact URL:
  ```json
  {
    "https://example.gov.in": { "verifiedBy": "manual", "verifiedAt": "2026-11-10", "note": "Opened directly in a browser on 10 Nov 2026 — resolves fine, just blocks automated clients." }
  }
  ```
  A manual override always wins over the automated result (`resolveLinkStatus()` in `server/seed/linkCheckStatus.ts`) — a failed automated re-check can never silently erase a human's confirmation. The Sources screen shows "Checked manually on `<verifiedAt>`" next to that link instead of the "Not confirmed from this network" note it would otherwise show.

Any link with neither a passing automated check nor a manual override renders as plain domain text with a copy-to-clipboard button, never a clickable `<a>`.

### Demo logins — **for demo purposes only, not real accounts**

All seeded with the password `Demo1234!`, except the admin account below.

| Email | Password | Role | What it can do |
|---|---|---|---|
| `admin` | `Astrikos2026` | Admin | Everything, plus user/agency management |
| `commander@geointel.demo` | `Demo1234!` | Commander | Full operational control: approve requests, build plans, update tasks |
| `officer.ndrf@geointel.demo` | `Demo1234!` | Agency Officer (NDRF) | Update NDRF's own assets/teams/tasks; request assets; cannot approve |
| `officer.iaf@geointel.demo` | `Demo1234!` | Agency Officer (IAF) | Same, scoped to Indian Air Force's own assets/teams |
| `analyst@geointel.demo` | `Demo1234!` | Analyst | Read-only, plus analytics and exports |
| `viewer@geointel.demo` | `Demo1234!` | Viewer / Presentation | Read-only demo account — everything hidden/disabled that a lower role can't do |

The login screen has one-click buttons that fill these in.

## Roles (RBAC)

Enforced **on the server** for every write route (`server/plugins/rbac.ts`'s `CAPABILITIES` matrix + `requireRole()` preHandler) — the client's `useCan()` hook (`src/auth/authStore.ts`) mirrors the same matrix purely to hide/disable the matching buttons, but a request to the API with the wrong role is rejected with `403` regardless of what the UI shows. Agency Officers are additionally scoped to their own agency's rows server-side (`assertOwnAgencyOrElevated()`) — e.g. an NDRF officer can update NDRF teams' tasks but not the Air Force's.

## Hazard modes

The top bar's **Flood / Cyclone / Landslide / Seismic** switcher changes `useStore().hazardMode`, which re-points every query at `GET /scenarios/:hazard`. Sidebar structure never changes. See [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) for each scenario's geography and sourcing.

## Simulation engine

One in-memory engine per hazard (`server/simulation/engine.ts`) ticks every real second, advancing a world of real entities — villages (population/evacuated/rescued/missing), sensors, roads, NDRF teams (position/task/duty hours/rescues), assets (position/status/stock), relief camps, convoys, sorties and more — using the isomorphic core in `simulation/` (`state.ts`, `events.ts`, `rules.ts`, `kpiDerive.ts`, `rng.ts`). Every one of the 246 seeded KPIs, every map marker and every table is derived from that one state by `kpiDerive.ts` — nothing invents its own number. A scripted timeline per hazard (`simulation/events.ts`) drives the big phase changes (warning → evacuation → landfall → roads blocked → rescue peak → relief → restoration, and the equivalent for flood/landslide/seismic); small per-second drift (duty hours, convoy progress, stock, sensor readings) happens every tick in between.

**Delivery:** one WebSocket connection per hazard (`server/plugins/websocket.ts`) sends a full `snapshot` on connect/reconnect and a `tick` message every second; the client's one store (`src/store/simulationStore.ts`) applies both identically, and every page reads live numbers from it via selectors. KPI card values ease toward each new reading (`useAnimatedNumber`) instead of snapping. If the socket can't reconnect after a few tries, the client falls back to running the exact same `simulation/` core locally in the browser (`src/simulation/staticRunner.ts`), seeded from the last data it had — the same engine, same seed, same rules, no backend required.

**Persistence:** the live state itself is in-memory only. Every 10 ticks the engine writes a `KpiSnapshot` row per KPI (trend charts, forecast and the KPI drawer's "previous value" all read this history); every 30 ticks — and on pause — it writes a full `SimulationSnapshot`; every meaningful state transition (a village's first rescue, a road blocking, an advisory being applied, a request being approved) is logged to `SimulationEvent`, which `GET /after-action/replay` reads back for the real response-time/dispatch-record replay in the After-Action Review tab.

**Controls** (header, admin/commander only): Pause/Resume, Speed 1x/10x/60x, Freeze for presentation, Reset — all via `POST /simulation/control`, reflected instantly back over the WebSocket to every connected client watching that hazard.

Approving an asset request, updating an NDRF team's task, or applying an AI advisory all mutate the live engine state in the same request — the map, KPIs and tables all reflect it on the next tick, not after a slower poll.

## The 5 modules

All five read and write through the API, backed by the live simulation state above:

1. **Situational Awareness Command Center** — KPI tiles (live), a layered map with live sensor readings and moving markers, server-computed AI advisory, alerts, timeline, incident feed.
2. **Resources & Asset Management** — asset map/table with live status, a real request → approval flow (`POST /assets/requests`, `POST /assets/requests/:id/decision`) that moves the asset in the live engine state too, visible to Commanders/Admins; stock levels drift live.
3. **NDRF** — battalion markers, team cards, a task board with optimistic updates (`PATCH /ndrf/tasks/:teamId`, mutating live engine state and broadcasting `task.updated`), tri-service coordination table.
4. **Operations & Logistics Planning** — real inter-agency messaging (`POST /operations/messages`, broadcasting `message.new`), a **plan builder** that queries the nearest *Available* asset in live engine state by great-circle distance (`POST /operations/plans`), and a real Leaflet heat layer (`leaflet.heat`) built from `GET /relief/gaps`.
5. **After-Action Review** — outcome KPIs/charts, gaps + training recommendations, readiness scorecard from `GET /after-action/*`, plus a **Replay** panel that scrubs through the real recorded event log (`GET /after-action/replay`) — actual response times and dispatch records, not pre-baked charts.

Every KPI card still opens the one shared KPI detail drawer; every Download still opens the one Document Studio — both backed by the server (`GET /kpis/:id`, `POST /exports`).

## KPI contract, data sources & API reference

Moved to their own docs, since each is long enough to need it:

- [docs/KPI_CONTRACT.md](docs/KPI_CONTRACT.md) — every KPI's mandatory fields, how status/trend are computed, chart vs. table KPIs, the validation script, how to add a new KPI.
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) — the Sources panel, each hazard scenario's geography/sourcing, provenance chips, and the full seeded data model.
- [docs/API.md](docs/API.md) — every route, grouped, plus a route → server module map.

## Tests

```
npm run test        # from the root — runs the server's Vitest suite
```

- `simulation/simulation.test.ts` — the engine's own consistency suite: 1000-tick conservation/monotonicity checks for all 4 hazards (rescued/evacuated/delivered/restored counters never decrease, sums match across entities, no asset double-booked), same-seed-same-result determinism, and sample-tick KPI-vs-entity-sum equality.
- `server/test/kpiStatus.test.ts` — unit tests for the status computation (every polarity × every threshold boundary) and the trend-direction/percentage helpers.
- `server/test/advisoryEngine.test.ts` — the per-KPI rule engine: only breaching KPIs produce an advisory, every one is labelled "Rule-based advisory (simulated)", results are ranked by severity, and `advisoryForKpi`/`topAdvisoriesForModule` behave correctly including the not-found case.
- `server/test/advisoryRules.test.ts`, `planBuilder.test.ts` — the legacy gap-count advisory summary, and the nearest-asset plan-builder logic.
- `server/test/auth.test.ts` — login success/failure, password hashes never leaked, every role's `/auth/me`, 401 with no/bad token, 403 for the wrong role on several write routes (viewer→approve, analyst→build-plan, non-admin→list-users), refresh-token rotation and reuse-rejection.
- `server/test/smoke.test.ts` — end-to-end: log in, fetch all four hazard scenarios + their GeoJSON map-layers, assert Gujarat for cyclone and Arunachal Pradesh for the other three.

These run via Fastify's `app.inject()` against the real seeded Postgres database (there's no mocking/fixture-DB layer in this project — see below). Run `npm run db:seed` again afterward before a demo, since a couple of write-path tests (refresh-token rotation) leave bookkeeping rows behind.

## Known simplifications (honest, not silently dropped)

- **No test database / mocking layer.** Server tests run as integration tests against the same seeded dev Postgres instance, not an isolated test DB. Fine for this project's scope; a real CI setup would spin up a disposable Postgres per run.
- **KPI forecast is a linear trend + fixed confidence band**, computed from the trailing snapshot window — not a real statistical/ML forecast model.
- **NDRF team and moving-asset (team/vehicle/boat/helicopter) positions are not animated by the engine itself** — teams keep their seeded position; only status/duty-hours/rescues are live. Moving-asset path interpolation still happens (ported from the old demo clock, now inside `server/simulation/engine.ts`), it just isn't driven by the entity-state rules.
- **Relief camps / `ReliefCamp` table for the `/relief/gaps` heat layer stay Postgres-sourced**, not yet re-pointed at the engine's live `reliefCamps` (which uses different, scenario-scoped ids from the fixture, not the separate `ReliefCamp` table's own uuids) — wiring that cleanly needs a shared id scheme between the two, left as a follow-up.
- **Operational-insight rows are seeded, not live-derived.** The ten table KPIs' rows (`OperationalInsightRow`) are still generated once at seed time, not recomputed every tick from engine state — the KPI *values* (the card itself) are live; the *table rows* behind `displayType: 'table'` KPIs are not, yet.
- **`SimulationEvent`/`SimulationSnapshot` history is cleared whenever a fresh engine instance starts** (server boot, or an explicit Reset) so tick numbers from different server lifetimes never collide in the replay log — but nothing prunes history *within* one long-running lifetime, so a demo left running for days would accumulate rows indefinitely. Fine for a dev/demo deployment; add a retention job before anything long-lived.
- **30-minute CPU/memory soak has been run end-to-end** against the real server process (all 4 hazard engines live): 5 min at 60x speed held ~17% of one core with working-set memory moving 222→267MB; 30 min at 1x held ~18% of one core with working-set memory moving ~305→582MB on a normal GC sawtooth (repeated drops to ~380-455MB), no crash, `/health` OK throughout. No runaway growth observed in either window, consistent with the existing in-process 24h-simulated memory-flatness test (`simulation/longRun.test.ts`) — but both windows are still short relative to a multi-day demo deployment; re-run a longer soak before trusting it at that scale.
- **Stock levels** now deplete/replenish live via `simulation/rules.ts`'s `consumeStock`/`deliverStock` ledger, but the *initial* values are still the original curated per-scenario numbers, not derived from `Asset` rows.
- **KPI targets/thresholds are still seed-time heuristics**, not officially sourced limits — `server/seed/kpiValues.ts` derives them from each KPI's polarity and an anchor value, not a real departmental SOP. The live *value* now comes from the simulation; the *threshold it's judged against* doesn't move. Treat every number as illustrative, exactly as its Verification status says.
- **The advisory engine's action text is template-based per module** (`MODULE_ACTION_TEMPLATES` in `advisoryEngine.ts`), parameterised by the specific KPI and its source entity — not a bespoke recommendation per KPI. Applying an advisory now also nudges live engine state (`simulation/rules.ts`'s `applyAdvisory`) in the direction the advisory recommends, keyed by a small per-module lookup, not a general-purpose planner.
- **Sortie table** exists in engine state (for `helicopter_sorties_vs_plan`) but isn't exposed via a dedicated route — ground convoys are the only logistics-tracking UI wired up to a map; air sorties are represented via the `movingAssets` helicopter entries instead.
- **Export formats render a simplified layout server-side** (PDF via `pdfkit`, PNG via a generated SVG rasterised with `sharp`) rather than pixel-matching the client's on-screen Document Studio preview exactly.
- **NDRF audit trail** (`GET /ndrf/audit`) and the general `AuditLog` table are populated on every write action but have no dedicated UI screen yet — query them directly or via `/docs`.
- **FieldReport table** exists in the schema for API completeness but has no dedicated submission screen in this build.
- **Static/offline mode's "no server" baseline still needs one initial REST fetch** to seed from (the already-cached `ScenarioData` for that hazard) — a true zero-backend static build would need that baseline bundled as a data file instead; `src/simulation/staticRunner.ts` itself has no server dependency once it has that starting data.
- **Rate limiting / CORS / Helmet** are configured with permissive dev-friendly defaults (`.env`) — tighten `RATE_LIMIT_MAX`, `CORS_ORIGIN` and review Helmet's CSP before any real deployment.
- **`CORS_ORIGIN` defaults to `http://localhost:5173`** (the `npm run dev` web port) and currently takes a single origin string (`server/plugins/security.ts`). If you build the client (`npm run build`) and serve `dist/` from any other origin or port (e.g. `vite preview`, a static host, a CDN), the backend will reject its requests with a CORS error — set `CORS_ORIGIN` to that exact origin before pointing a built client at this API.
- Map tiles default to Esri's free, no-API-key basemaps — World Street Map (light theme) and Dark Gray Canvas (dark theme, base + a separate labels/boundaries "reference" layer) — both label places in English everywhere, including India (verified against real tiles: "Panipat", "Rohtak", "Gurgaon", never local script). CARTO's free basemaps now require an API key (every CARTO tile came back as an "API key required" placeholder once tested) — `VITE_MAP_TILE_URL` overrides the light-theme layer for a production tile provider with its own key before any real deployment at scale; Esri's free tier is rate-limited and not meant for high-traffic production use either.
- Arunachal Pradesh's and Gujarat's district boundaries (`src/data/geo/*.geojson`, used by Situational Awareness's India national overview) come from the community-curated `udit-001/india-maps-data` GitHub repository (2011 census district lines, coordinates rounded to ~11m precision to keep the bundle small) — that repository carries no explicit license and is not an official government source, so treat these boundaries as illustrative, not survey-grade, and re-source them from an authoritative dataset (e.g. Survey of India) before any real deployment.
- Moving-asset motion on the map (boats/helicopters/vehicles/teams) is a client-side visual glide, deliberately faster than the real simulation tick rate, so it reads clearly at 1x — see `src/components/map/MovingMarker.tsx`. The real per-tick position logic in `simulation/rules.ts` (`advanceMovers`) is untouched; only the on-screen rendering is exaggerated for legibility.
- The Docker images (`Dockerfile.client`, `Dockerfile.server`) run in **dev mode** (`npm run dev:web` / `npm run dev:api` inside the container) for fast local iteration — a real deployment needs proper multi-stage production Dockerfiles.
