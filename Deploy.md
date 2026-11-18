# Deploying GEOINTEL to geointel.astrikos.xyz

Frontend on **3361**, backend on **4361**. Quick reference: `deployment_context.md` (same commands, same order).

## 1. Secrets & external services audit

The app needs **no third-party API keys**. Everything it calls is either keyless or its own backend.

| Item | Where | Needs a key? | Action |
|---|---|---|---|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | `server/config.ts` | Yes — set in `.env.production` | The server **refuses to start** in production with the built-in dev defaults. The provided values are guessable — replace with `openssl rand -hex 48` for a public site |
| `DATABASE_URL` / `POSTGRES_*` | `.env`, `prisma/schema.prisma` | Yes — DB credentials | Provided as `postgres` / `postgres`; change for a public site |
| Seed logins `admin / Astrikos2026`, `*@geointel.demo / Demo1234!` | `server/seed/run.ts`, shown on the login page | Demo credentials | Change/remove before going public (§7) |
| Esri / ArcGIS basemap tiles | `src/components/map/MapPanel.tsx` | **No** (public tile endpoints) | None. Optional `VITE_MAP_TILE_URL` to use another provider |
| NASA GIBS imagery (MODIS, IMERG) | `src/modules/situational-awareness/index.tsx` | **No** (public WMTS) | None |
| Google Fonts (Lexend Deca, Lato) | `src/styles/theme.css` | No | None (the browser needs internet access) |
| Weather / hazard APIs, analytics, email, SMS | — | — | **None exist.** All hazard, sensor and KPI data is simulated by the in-process engine |
| Government links (cwc.gov.in, imd.gov.in, …) | `server/seed/sources.ts` | No | Outbound hyperlinks only |

**No features were removed for lack of keys.**

## 2. Server prerequisites

- Linux host with Node.js 20+, npm, git (or the project zip), Docker (for the database below).
- DNS: `geointel.astrikos.xyz` → the server's IP. Open ports **3361** and **4361**.

## 3. Database (PostGIS required)

```bash
docker run -d --name geointel-pg --restart unless-stopped \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=geointel \
  -p 127.0.0.1:5432:5432 -v geointel_pgdata:/var/lib/postgresql/data postgis/postgis:16-3.4-alpine
```

(Native Postgres instead? Create the `geointel` database, then `CREATE EXTENSION postgis;` as a superuser in it.)

## 4. Commands, in order

```bash
# 1. Code
git clone <repo-url> geointel && cd geointel        # or: unzip geointel.zip && cd geointel
npm install

# 2. Environment — copy .env.production to .env BEFORE building
cp .env.production .env

# 3. Database schema + seed data
npx prisma generate
npm run db:migrate          # prisma migrate deploy
npm run db:seed

# 4. Build the frontend (reads VITE_* from .env)
npm run build

# 5. Run (pm2 shown; any process manager works)
npm i -g pm2
PORT=4361 NODE_ENV=production pm2 start npm --name geointel-api -- run start:api
pm2 start npm --name geointel-web -- run start:web
pm2 save && pm2 startup
```

**Copy `.env.production` to `.env` before running anything.** `npm install` includes dev dependencies on
purpose — `tsx` (API) and `vite` (build, preview) are needed on the server. Re-run `npm run build` whenever a
`VITE_*` value changes; re-run `npm run db:seed` to reset the demo data.

Foreground test instead of pm2: `npm run start:api &` then `npm run start:web`.

## 5. Environment variables (`.env.production` → `.env`)

```ini
NODE_ENV=production
PORT=4361
HOST=0.0.0.0
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=geointel
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/geointel
JWT_ACCESS_SECRET=astrikos-geointel-access-secret-2024
JWT_REFRESH_SECRET=astrikos-geointel-refresh-secret-2024
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d
CORS_ORIGIN=http://geointel.astrikos.xyz:3361
RATE_LIMIT_MAX=1000
RATE_LIMIT_WINDOW="1 minute"
SIM_CLOCK_ENABLED=true
SIM_CLOCK_TICK_MS=4000
VITE_API_URL=http://geointel.astrikos.xyz:4361
VITE_WS_URL=ws://geointel.astrikos.xyz:4361/ws
```

- `CORS_ORIGIN` must equal the page origin exactly (scheme + host + port). If you put a proxy in front so the
  site loads on port 80/443, change it to that origin.
- `VITE_WS_URL` must end in `/ws` (the API's WebSocket path).

## 6. HTTPS (optional)

The setup above is plain http. If you later serve the site over **https**, browsers block a plain-http API
(mixed content): terminate TLS in front of both ports (e.g. nginx + certbot), switch the three URLs
(`CORS_ORIGIN`, `VITE_API_URL`, `VITE_WS_URL` → `https://` / `wss://`), and rebuild. Proxy `/ws` with
`proxy_http_version 1.1` and `Upgrade`/`Connection "upgrade"` headers.

## 7. Before exposing it publicly

- Demo passwords (`Astrikos2026`, `Demo1234!`) are on the login page and in `server/seed/run.ts` — change them
  there, hide the "Demo logins" block in `src/auth/Login.tsx`, re-seed and rebuild.
- Replace the JWT secrets and DB password with random values.
- Keep Postgres bound to `127.0.0.1` (as above) — never publish 5432.
- `/docs` (Swagger) is public; block it at the proxy if not wanted.

## 8. Verify

```bash
curl http://localhost:4361/health            # {"status":"ok"}
curl -I http://localhost:3361/               # HTTP 200
```

Open `http://geointel.astrikos.xyz:3361`, sign in (`admin` / `Astrikos2026`), switch hazards, and check the
browser console shows a connected `/ws` socket (no CORS errors).

## 9. Update / troubleshooting

```bash
git pull && npm install && npm run db:migrate && npm run build
pm2 restart geointel-api geointel-web
```

| Symptom | Fix |
|---|---|
| "Blocked request. This host is not allowed" on :3361 | Add the host to `preview.allowedHosts` in `vite.config.ts`, rebuild/restart |
| Browser CORS error | `CORS_ORIGIN` must match the page origin exactly |
| Page calls `localhost:4000` | `.env` was missing at build time → copy `.env.production` to `.env`, `npm run build` |
| Live socket never connects | `VITE_WS_URL` missing the `/ws` suffix |
| API exits: "still the development defaults" | Set `JWT_*` secrets that are not the dev defaults |
| `extension "postgis" is not available` | Use the PostGIS image / install the PostGIS package |
| Port already in use | `strictPort` is on — free 3361/4361 or change the script/`PORT` |
