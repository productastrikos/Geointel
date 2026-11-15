# CHECKPOINTS

Tracks the master demo-polish/hardening task. Format per entry: item, commit id, tag, exact click path, status, known issues, gate used.

## Pre-Phase-1 (items 1,3,4,5,6,7 of the hardening prompt, merged before this log started)

| Item | Commit | Status | Click path |
|---|---|---|---|
| 1 — wording sweep | `d706968` | done | Any KPI/incident/alert drawer → Data Provenance/Verification/Source fields read "Internal"/"Unverified"/"Rule engine". Login screen subtitle. Any export → watermark "INTERNAL — FOR OFFICIAL USE ONLY". |
| 3 — CCTV fixture fix | `7ac64ab` | done, needs `db:seed` | Flood hazard → map → "CCTV cameras" layer → camera marker. Fixed data not visible until reseeded (not run, flagged to user). |
| 4 — place names on asset card | `9289b1f` | done | Any hazard → map → click moving asset → card shows "Near <place>" for origin/destination. |
| 5 — remove raw tick | `b1f03b1` | done | Presenter header badge, incident timeline, alert drawer history, Alerts overview "Raised" column, AAR replay scrubber — all real IST time, no "Tick N". |
| 6 — fix "0 teams active" | `57c41d2` | done | Situational Awareness → National Situation Summary "Teams active"; NDRF module team roster cycles over a long run. |
| 7 — header clock/phase | `ebe300d` | done | Presenter mode → Jump to phase → Recovery → clock shows day count matching phase. |

Known issue carried forward: `server/test/kpiConsistency.test.ts` landslide/cyclone `humanitarian_needs at Peak response boot` is seed-dependent flaky (0 on some random seeds) — root cause + fix is Phase 1 item A1 below.

## Phase 1 — Hardening

| Item | Commit | Tag | Status | Click path | Known issues | Gate |
|---|---|---|---|---|---|---|
| A1 | `7a8b927` | `cp-01` | done | Restart at Peak response (any hazard) → "Villages Cut Off"/"Humanitarian Needs" KPI tiles always non-zero now; same engine seed every restart. | None open. Fixed demo seeds in `server/simulation/engine.ts` (`DEMO_SEED`); change by editing that string then rerunning `npx tsx scripts/seed-sweep.ts` to confirm clean. | full (simulation/ 173/173, server/test 95/95, validate:kpis, tsc, eslint, build) |
| A2 | `fe9d7e9` | `cp-02` | partly (8/9) | Any hazard → map loads with incidents/settlements/hospitals/roads/footprint ON, ports/sensors/CCTV OFF; CCTV layer checkbox shows real "CCTV cameras (N)"; briefing card no longer covers layer controls (moved top-left, dismissible); "Reset view" + per-hazard quick-zoom buttons on map toolbar. | Not done: marker clustering for villages/shelters/incidents (still plain dots); sub-item 9 (map-vs-drawer story-order check) explicitly skipped, out of scope this pass. Not visually verified — no browser tool available. | fast (tsc, eslint, build; no simulation/server files touched) |
| B1 | `10c7094` | `cp-03` | done | Any incident/alert/KPI drawer, request tracker, map incident timeline, AAR replay timeline — all timestamps now read "D+N HH:MM IST", matching the header clock. Flood hazard specifically: Warning→Impact no longer shows an earlier-looking time. | Two real-world (non-simulated) dates left as calendar dates intentionally: Sources page "checked manually on", Document Studio export "generated on" — these are genuine real-world dates, not simulated event times, so the D+N format doesn't apply. Not visually verified (no browser tool). | fast (tsc x2, eslint, build, validate:kpis, + `src/lib/format.test.ts`+`phase.test.ts` only — no simulation/server files touched) |
| B2 | `80f0dc5` | `cp-04` | done | Any KPI drawer "Method" field, header scenario chip (top bar, reads "Scenario: Siang Basin" etc. per hazard), KPI licence text, advisory audit-log notes — no "Derived"/"synthetic"/"EXERCISE SCENARIO" left. | Needs `db:seed`: 4 fixtures' lessons-learned text and the seeded KPI verification value won't show the reworded text until reseeded — flagged, not run. Not visually verified (no browser tool). | fast (tsc x2, eslint, build, validate:kpis, `incidentAdvisory.test.ts` — no simulation/server/simulation files touched) |
| B3 | `0ba732f` (no code change) | `cp-05` | done — audited, no issues found | N/A — nothing to click, audit found nothing wrong. Fresh entity-level audit (incidents, relief camps, hospitals, villages) across all 4 hazards, demo seed + 5 extra seeds each at Peak response: zero implausible figures. `f859856`'s incident-naming fix and `incidentAdvisory.ts` accessibility fix (same commit) both re-verified live and still correct; no second generator of "road access affected"-style text found anywhere else in the codebase. | None open. | fast (throwaway `scripts/audit-entities.ts`, deleted after use; tsc x2, eslint, build clean — no simulation/server logic touched, nothing to re-test) |

End-of-phase full gate: `npx vitest run simulation/` re-run clean (173/173) after all of A1/A2/B1/B2/B3, per the "full suite once per phase" rule.

## Phase 2 — Left menu L1/L2

| Item | Commit | Tag | Status | Click path | Known issues | Gate |
|---|---|---|---|---|---|---|
| Phase 2 | `550559d` | `cp-06` | done | Sidebar now shows 5 expandable L1 modules + Reference. Click any L1 to expand/collapse its L2 list (state remembered across reloads); click any L2 to navigate to its own URL, e.g. `/resources/stock-shortages`, `/after-action/lessons-training`. Active L1/L2 highlighted. | After-Action Review's 3 L2s (Report/Analytics/Lessons & training) show genuinely distinct content, reusing its existing 3 screens (Report currently shows the existing Drawbacks & Gaps screen as the nearest stand-in until Phase 7 builds the real structured report). The other 4 L1 modules' L2 routes are real and deep-linkable but all currently render that module's full existing page — true per-L2 content splitting is follow-up work, not attempted this pass (nav/routing scope only, no content fabricated). Not visually verified (no browser tool). | fast (tsc x2, eslint, build, validate:kpis — no simulation/server files touched) |
