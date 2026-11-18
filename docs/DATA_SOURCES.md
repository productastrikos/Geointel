# Data sources, provenance & seeding

## Sources panel

The Sources panel (`/sources`, under "Reference" in the sidebar — kept separate from the fixed 5-module list) lists every reporting agency referenced anywhere in the catalog: nine platform-wide sources (NDRF, DDMA, SEOC, IDRN, NRSC–ISRO, etc.) plus each hazard's own primary sources (CWC + NRSC flood monitoring for Flood; IMD + NRSC for Cyclone; APSAC/SILAAS + the Bhuvan Landslide Portal for Landslide; the National Centre for Seismology for Seismic), each tagged with its provenance type and an external link marked **[VERIFY]** until a human confirms it (`server/seed/sources.ts`).

## Hazard scenarios and their sources

| Mode | Scenario |
|---|---|
| Cyclone | Very severe cyclone landfall, Saurashtra–Kutch coast, Gujarat (10 districts) |
| Flood | Monsoon flash floods across the Siang, Lohit, Subansiri, Kameng & Dibang basins, Arunachal Pradesh |
| Landslide | Monsoon slope failures on the Sela Pass corridor and Trans-Arunachal Highway (NH-13), Arunachal Pradesh |
| Seismic | Himalayan earthquake, Itanagar–Naharlagun capital region, Arunachal Pradesh (Seismic Zone V `[VERIFY]`) |

2021 Tauktae / 2023 Biparjoy (cyclone), the 2000 Siang flood (flood), and the 1950 Assam–Tibet earthquake (seismic) are referenced only as narrative lessons-learned text — never as this simulation's numbers. Anything needing official confirmation (NDRF staging distances, liaison contacts, exact thresholds, the seismic zone rating, the Advanced Landing Ground list) is tagged `[VERIFY]` in the seeded data.

## Provenance on every KPI/row

Every KPI and operational-insight row carries a provenance type — Live / Periodic / Manual / Simulated / Derived — rendered everywhere as a `ProvenanceChip` (`src/components/kpi/badges.tsx`). In this build every chip reads **Simulated** or **Derived**; nothing is ever labelled Live. See [KPI_CONTRACT.md](./KPI_CONTRACT.md) for the full per-KPI field contract this feeds into.

## Data model & seeding

The in-memory store (`server/memdb/`, metadata in `schema.generated.ts`) models ~50 tables: users/roles/agencies, scenarios, districts/villages, sensors/sensor_readings (time series), hazard_footprints, infrastructure, assets/asset_requests, ndrf_teams/team_assignments, incidents/field_reports, alerts, channels/messages, logistics_routes/staging_areas/convoys/sorties/cutoff_villages, relief_camps/relief_distributions, `ScenarioKpi`/`KpiSnapshot` (the full KPI contract + its time series — see [KPI_CONTRACT.md](./KPI_CONTRACT.md)), `OperationalInsightRow` (the ten table-KPIs' rows), `Source` (the Sources panel), `Advisory` (structured, applied advisories) and `OperationsPlanItem` (a real persisted task an advisory's "Apply" or the plan builder can create), gaps/training_recommendations/readiness_scores, exports, and a generic audit_log. Point geometries (district/village/sensor/asset/NDRF-team/gap/etc. positions) are real `geometry(Point,4326)` PostGIS columns with GIST indexes, added via raw SQL in the first migration since Prisma's schema only supports them as `Unsupported(...)` — all reads/writes of those columns go through `server/lib/geo.ts`'s raw-SQL helpers. The plan builder's "nearest available asset" query (`server/modules/operations-logistics/planBuilder.ts`) is a genuine `ST_Distance(...::geography)` query, not a straight-line approximation.

`server/seed/run.ts` (run automatically at every API start-up — there is no database) loads everything from `server/seed/fixtures/{cyclone,flood,landslide,seismic,common}.ts` — these are the **original hand-authored scenario data** from the front-end-only build, moved here as the canonical seed source rather than being read directly by the client. It also generates ~14 days of hourly KPI-snapshot history per KPI (deterministic, seeded by hazard+KPI key, so re-seeding reproduces the same charts) so the KPI drawer's trend chart has real historical rows to query instead of client-side randomness, and sets a `simClockStart`. With `SIM_CLOCK_ENABLED=true` (the default), the server also runs a background "simulation clock" (`server/simClock.ts`) that, every `SIM_CLOCK_TICK_MS`, advances each moving asset along its path and broadcasts its new position over WebSocket, occasionally nudges a sensor reading, and occasionally posts a clearly-marked `[SIMULATED]` incident — this is what makes the map move during a live demo.

To point this at a real data platform: replace the bodies of `server/lib/scenarioRepo.ts` (reads) and the write routes with real integrations, keeping the `ScenarioData`/`KpiInsight` shapes from `src/types/types.ts` — the client doesn't need to change, since it only consumes those typed API responses.
