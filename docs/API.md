# API

Full interactive reference at **`/docs`** (Swagger UI) once the server is running. Summary:

- `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`
- `GET /scenarios`, `/scenarios/:hazard`, `/scenarios/:hazard/map-layers` (GeoJSON)
- `GET /kpis?scenarioHazard=&module=` (one module's card row), `GET /kpis/:id?scenarioHazard=&horizon=&district=&forecast=&compare=` (full contract + drawer payload)
- `GET /operational-insights?scenarioHazard=&kind=&search=&district=&status=&sortBy=&sortDir=` (table-KPI rows)
- `GET /sources?scenarioHazard=`
- `GET/POST /assets/requests`, `POST /assets/requests/:id/decision`
- `PATCH /ndrf/tasks/:teamId`, `GET /ndrf/audit`
- `GET/POST /operations/messages`, `POST /operations/messages/:id/ack`, `POST /operations/plans`
- `GET /relief/distributions`, `/relief/gaps`
- `GET /after-action/analytics`, `/gaps`, `/readiness`, `/replay` (real event-log replay — response times, dispatch records)
- `GET /advisories` (legacy gap-count summary), `/advisories/detailed`, `/advisories/module/:module` (top-3 strip), `/advisories/kpi/:kpiId` (drawer), `POST /advisories/apply` (also nudges live simulation state)
- `GET /simulation/status?scenarioHazard=`, `POST /simulation/control` (`{scenarioHazard, action: pause|resume|freeze|unfreeze|speed|reset, speed?}`) — admin/commander only
- `POST /exports` (streams the generated file), `GET /exports` (audit list)
- `GET /admin/users`, `POST /admin/users`, `GET/POST /admin/agencies`
- `GET /health`, `/ready`
- `GET /ws?hazard=&token=` — WebSocket, event types: `snapshot` (full state, on connect/reconnect), `tick` (every second — kpis/positions/paused/frozen/speed), `task.updated`, `message.new`

Every write route validates its body with Zod (`src/types/schemas.ts`, imported by the server as `@shared`), is rate-limited, and logs through Fastify's structured Pino logger with `authorization`/password/token fields redacted. Errors come back as `{ error: string, message: string }` with the appropriate status code.

## Route → module map

| Routes | Module file |
|---|---|
| `/auth/*` | `server/modules/auth/routes.ts` |
| `/admin/*` | `server/modules/auth/admin.routes.ts` |
| `/scenarios/*` | `server/modules/situational-awareness/routes.ts` |
| `/assets/*` | `server/modules/resources-assets/routes.ts` |
| `/ndrf/*` | `server/modules/ndrf/routes.ts` |
| `/operations/*` | `server/modules/operations-logistics/routes.ts` |
| `/relief/*` | `server/modules/operations-logistics/relief.routes.ts` |
| `/after-action/*` | `server/modules/after-action-review/routes.ts` |
| `/kpis/*` | `server/modules/kpis/routes.ts` |
| `/operational-insights` | `server/modules/kpis/operationalInsights.routes.ts` |
| `/advisories/*` | `server/modules/kpis/advisories.routes.ts` |
| `/sources` | `server/modules/kpis/sources.routes.ts` |
| `/simulation/*` | `server/modules/simulation/routes.ts` |
| `/exports` | `server/modules/exports/routes.ts` |
| `/health`, `/ready` | `server/health.ts` |
| `/ws` | `server/plugins/websocket.ts` |
