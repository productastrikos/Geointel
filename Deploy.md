# Deploying GEOINTEL to geointel.astrikos.xyz

Frontend on **3361**, backend on **4361**. No database, no Docker. Quick reference: `deployment_context.md`
(same commands, same order).

## 1. Secrets & external services audit

The app needs **no third-party API keys** and **no database**.

| Item | Where | Needs a key? | Action |
|---|---|---|---|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | `server/config.ts` | Yes — set in `.env.production` | The server **refuses to start** in production with the built-in dev defaults. The provided values are guessable — replace with `openssl rand -hex 48` for a public site |
| User accounts (`admin / Astrikos2026`, `*@geointel.demo / Demo1234!`) | `server/seed/users.ts`, shown on the login page | Demo credentials | Change/remove before going public (§6) |
| Esri / ArcGIS basemap tiles | `src/components/map/MapPanel.tsx` | **No** (public tile endpoints) | None. Optional `VITE_MAP_TILE_URL` to use another provider |
| NASA GIBS imagery (MODIS, IMERG) | `src/modules/situational-awareness/index.tsx` | **No** (public WMTS) | None |
| Google Fonts (Lexend Deca, Lato) | `src/styles/theme.css` | No | None (the browser needs internet access) |
| Weather / hazard APIs, analytics, email, SMS | — | — | **None exist.** All hazard, sensor and KPI data is simulated by the in-process engine |

**No features were removed for lack of keys.**

## 2. Server prerequisites

- Linux host with Node.js 20+, npm, and the project zip (or git). Nothing else — no Postgres, no Docker.
- DNS: `geointel.astrikos.xyz` → the server's IP. Open ports **3361** and **4361**.

## 3. Commands, in order

```bash
unzip geointel.zip && cd geointel                   # or: git clone <repo-url> geointel && cd geointel
npm install
cp .env.production .env
npm run build
npm i -g pm2                                        # once per server
pm2 start "npm run start:api" --name geointel-api
pm2 start "npm run start:web" --name geointel-web
pm2 save && pm2 startup                             # optional: survive reboots
```

**Copy `.env.production` to `.env` before running anything.** `npm install` includes dev dependencies on
purpose — `tsx` (API) and `vite` (build, preview) are needed on the server. Re-run `npm run build` whenever a
`VITE_*` value changes, then `pm2 restart geointel-web`.

**Data is in memory.** On every API start the data store is rebuilt from the seed fixtures (a few seconds, then
`/ready` returns ready). Anything changed while running — approvals, plans, messages, new users — is lost on
restart. That is intentional for this demo build.

## 4. Environment variables (`.env.production` → `.env`)

```ini
NODE_ENV=production
PORT=4361
HOST=0.0.0.0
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

## 5. HTTPS (optional)

The setup above is plain http. If you later serve the site over **https**, browsers block a plain-http API
(mixed content): terminate TLS in front of both ports (e.g. nginx + certbot), switch the three URLs
(`CORS_ORIGIN`, `VITE_API_URL`, `VITE_WS_URL` → `https://` / `wss://`), and rebuild. Proxy `/ws` with
`proxy_http_version 1.1` and `Upgrade`/`Connection "upgrade"` headers.

## 6. Before exposing it publicly

- Demo passwords (`Astrikos2026`, `Demo1234!`) are on the login page and in `server/seed/users.ts` — change them
  there and hide the "Demo logins" block in `src/auth/Login.tsx`, then rebuild.
- Replace the JWT secrets with random values.
- `/docs` (Swagger) is public; block it at the proxy if not wanted.

## 7. Verify

```bash
curl http://localhost:4361/health            # {"status":"ok"}
curl http://localhost:4361/ready             # {"status":"ready"}
curl -I http://localhost:3361/               # HTTP 200
```

Open `http://geointel.astrikos.xyz:3361`, sign in (`admin` / `Astrikos2026`), switch hazards, and check the
browser console shows a connected `/ws` socket (no CORS errors).

## 8. Update / troubleshooting

```bash
git pull && npm install && npm run build         # or unzip the new release over the old one
pm2 restart geointel-api geointel-web
```

| Symptom | Fix |
|---|---|
| "Blocked request. This host is not allowed" on :3361 | Add the host to `preview.allowedHosts` in `vite.config.ts`, rebuild/restart |
| Browser CORS error | `CORS_ORIGIN` must match the page origin exactly |
| Page calls `localhost:4000` | `.env` was missing at build time → copy `.env.production` to `.env`, `npm run build` |
| Live socket never connects | `VITE_WS_URL` missing the `/ws` suffix |
| API exits: "still the development defaults" | Set `JWT_*` secrets that are not the dev defaults |
| Port already in use | `strictPort` is on — free 3361/4361 or change the script/`PORT` |
