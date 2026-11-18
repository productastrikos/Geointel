# Deploying GEOINTEL to geointel.astrikos.xyz

Frontend on **3361**, backend on **4361**. Quick reference: `deployment_context.md`.

## 1. Secrets & external services audit

The app needs **no third-party API keys**. Everything it calls is either keyless or its own backend.

| Item | Where | Needs a key? | Action |
|---|---|---|---|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | `server/config.ts` (falls back to a dev default) | **Yes — you generate them** | `openssl rand -hex 48` (twice, different). In production the server **refuses to start** with the dev defaults |
| `DATABASE_URL` / `POSTGRES_*` | `.env`, `docker-compose.yml`, `prisma/schema.prisma` | Yes — DB credentials | Choose a strong DB password |
| Seed logins `admin / Astrikos2026`, `*@geointel.demo / Demo1234!` | `server/seed/run.ts`, shown on the login page | Demo credentials | Change/remove before going public (§7) |
| Esri / ArcGIS basemap tiles | `src/components/map/MapPanel.tsx` (`server.arcgisonline.com`, `services.arcgisonline.com`) | **No** (free public tile endpoints, attribution shown) | None. For heavy public traffic use your own provider: set `VITE_MAP_TILE_URL` (put the provider key inside the URL) and rebuild |
| NASA GIBS imagery (MODIS, IMERG) | `src/modules/situational-awareness/index.tsx` (`gibs.earthdata.nasa.gov/wmts/...`) | **No** (public WMTS) | None |
| Google Fonts (Lexend Deca, Lato) | `src/styles/theme.css` | No | None (the browser needs internet access) |
| Weather / hazard APIs, analytics, email, SMS, maps SDKs | — | — | **None exist.** All hazard, sensor and KPI data is simulated by the in-process engine; the `fetch()` calls in the frontend only hit its own API and `/data/demographics.json` |
| Government links (cwc.gov.in, imd.gov.in, ndrf.gov.in, …) | `server/seed/sources.ts`, Sources page | No | Outbound hyperlinks only, nothing fetched at runtime (`npm run check:links` is an optional dev tool) |

**No features were removed for lack of keys.** The `.env` file is git-ignored; do not commit it.

## 2. Server prerequisites

- Linux host with Node.js 20+ and npm, git (or the project zip).
- PostgreSQL 16 **with the PostGIS extension** (Docker command below, or install `postgresql-16-postgis-3`).
- DNS: `geointel.astrikos.xyz` → the server's IP. Open ports **3361** and **4361** (or put a reverse proxy in front, §6).

## 3. Database

```bash
docker run -d --name geointel-pg --restart unless-stopped \
  -e POSTGRES_USER=geointel -e POSTGRES_PASSWORD='<strong-password>' -e POSTGRES_DB=geointel \
  -p 127.0.0.1:5433:5432 -v geointel_pgdata:/var/lib/postgresql/data \
  postgis/postgis:16-3.4-alpine
```

(Native Postgres instead? Create the DB/user, then `CREATE EXTENSION postgis;` as a superuser in that DB.)

## 4. Commands, in order

```bash
git clone <repo-url> geointel && cd geointel     # or: unzip geointel.zip && cd geointel
npm install                                      # includes dev deps — tsx and vite are needed at runtime/build

cp .env.example .env
nano .env                                        # §5 — set BEFORE building
npm run check:env                                # optional: confirms required vars are set

npx prisma generate
npm run db:migrate                               # prisma migrate deploy (creates tables + PostGIS columns)
npm run db:seed                                  # loads the four hazard scenarios + demo users

npm run build                                    # vite build -> dist/ (VITE_* baked in here)

# serve (foreground test):
npm run start:api &                              # backend  :4361  (tsx server/index.ts)
npm run start:web                                # frontend :3361  (vite preview dist/)
```

Re-run `npm run build` whenever a `VITE_*` value changes. Re-run `db:seed` to reset the demo data.

Run it permanently with pm2:

```bash
npm i -g pm2
PORT=4361 NODE_ENV=production pm2 start npm --name geointel-api -- run start:api
pm2 start npm --name geointel-web -- run start:web
pm2 save && pm2 startup        # run the command it prints
```

## 5. Environment variables (`.env`)

```ini
NODE_ENV=production
PORT=4361
HOST=0.0.0.0
DATABASE_URL="postgresql://geointel:<strong-password>@localhost:5433/geointel?schema=public"

JWT_ACCESS_SECRET=<openssl rand -hex 48>
JWT_REFRESH_SECRET=<openssl rand -hex 48, different>
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d

# Exact origin the browser loads the site from (CORS allows ONE origin).
CORS_ORIGIN=https://geointel.astrikos.xyz

RATE_LIMIT_MAX=200
RATE_LIMIT_WINDOW=1 minute
SIM_CLOCK_ENABLED=true
SIM_CLOCK_TICK_MS=4000

# Frontend -> backend (baked at build time). Use http/ws if there is no TLS.
VITE_API_URL=https://geointel.astrikos.xyz:4361
VITE_WS_URL=wss://geointel.astrikos.xyz:4361/ws
# VITE_MAP_TILE_URL=   # optional, only to replace the light-theme basemap
```

Note: `RATE_LIMIT_MAX=200` is per IP per minute, and the app polls a few endpoints. A room full of people
behind one NAT/IP may hit it — raise it (e.g. 1000) for events.

## 6. HTTPS (important)

If the site is opened over **https**, the browser blocks calls to a plain `http://…:4361` API
(mixed content). Terminate TLS in front of both ports, e.g. nginx with a certificate for
`geointel.astrikos.xyz` (certbot):

```nginx
server {                                   # frontend: public 443 -> 3361
  listen 443 ssl http2;  server_name geointel.astrikos.xyz;
  ssl_certificate     /etc/letsencrypt/live/geointel.astrikos.xyz/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/geointel.astrikos.xyz/privkey.pem;
  location / { proxy_pass http://127.0.0.1:3361; proxy_set_header Host $host; }
}
server {                                   # backend: public 4361 (TLS) -> app on 127.0.0.1:4361
  listen <PUBLIC_IP>:4361 ssl;  server_name geointel.astrikos.xyz;
  ssl_certificate     /etc/letsencrypt/live/geointel.astrikos.xyz/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/geointel.astrikos.xyz/privkey.pem;
  location / {
    proxy_pass http://127.0.0.1:4361;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;  proxy_set_header Connection "upgrade";   # WebSocket /ws
    proxy_set_header Host $host;  proxy_set_header X-Forwarded-For $remote_addr;
  }
}
```

For this layout run the API with `HOST=127.0.0.1` so nginx (bound to the public IP) and the app can both use
4361, and the frontend with `npm run start:web` (it already listens on 3361). Plain-http deployments need none of this.

## 7. Before exposing it publicly

- Demo passwords (`Astrikos2026`, `Demo1234!`) are printed on the login page and in `server/seed/run.ts`.
  For a public site, change the passwords in `run.ts` and hide the "Demo logins" block in `src/auth/Login.tsx`, then re-seed and rebuild.
- Keep Postgres bound to `127.0.0.1` (as above) — never publish 5433.
- `/docs` (Swagger) is public; block it in nginx if not wanted.

## 8. Verify

```bash
curl http://localhost:4361/health            # {"status":"ok"}
curl -I http://localhost:3361/               # HTTP 200
```

Open `https://geointel.astrikos.xyz`, sign in (`admin` / `Astrikos2026`), switch hazards, and check the
browser console shows a connected `/ws` socket (no CORS or mixed-content errors).

## 9. Update / troubleshooting

```bash
git pull && npm install && npm run db:migrate && npm run build
pm2 restart geointel-api geointel-web
```

| Symptom | Fix |
|---|---|
| "Blocked request. This host is not allowed" on :3361 | Add the host to `preview.allowedHosts` in `vite.config.ts`, rebuild/restart |
| Browser: CORS error | `CORS_ORIGIN` must equal the page origin exactly (scheme + host, no slash) |
| Page calls `localhost:4000` | `VITE_API_URL` was missing/wrong at build time → fix `.env`, `npm run build` |
| API exits: "still the development defaults" | Set real `JWT_*` secrets |
| `extension "postgis" is not available` | Use the PostGIS image / install the PostGIS package |
| Port already in use | `strictPort` is on — free 3361/4361 or change the script/`PORT` |
