# Deploying GEOINTEL to https://geointel.astrikos.xyz:8443

nginx (8443) → frontend on **3361**, backend on **4361**. Nothing else to install or run. Quick reference:
`deployment_context.md` (same URL, ports, commands, env and nginx block).

## 1. Secrets & external services audit

The app needs **no third-party API keys**.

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

- Linux host with Node.js 20+, npm, nginx, and the project zip (or git).
- DNS: `geointel.astrikos.xyz` → the server's IP. Open port **8443**.
- A TLS certificate for the hostname (e.g. `certbot certonly --nginx -d geointel.astrikos.xyz`) if serving HTTPS.

## 3. Commands, in order

```bash
unzip GEOINTEL_deploy_v2.zip -d geointel && cd geointel     # or: git clone <repo-url> geointel && cd geointel
npm install
cp .env.production .env
npm run build
npm i -g pm2                                                # once per server
pm2 start "npm run start:api" --name geointel-api           # backend  :4361
pm2 start "npm run start:web" --name geointel-web           # frontend :3361
pm2 save && pm2 startup                                     # optional: survive reboots
```

**Copy `.env.production` to `.env` before running anything.** `npm install` includes dev dependencies on
purpose — `tsx` (API) and `vite` (build, preview) are needed on the server. Re-run `npm run build` whenever a
`VITE_*` value changes, then `pm2 restart geointel-web`. Then add the nginx block from §5 and reload nginx.

Data is held in memory: on every API start it is rebuilt from the seed files (a few seconds, then `/ready`
returns ready). Anything changed while running — approvals, plans, messages — is reset on restart. That is
intentional for this demo build.

## 4. Environment variables (`.env.production` → `.env`)

```ini
NODE_ENV=production
PORT=4361
HOST=0.0.0.0
TRUST_PROXY=true
JWT_ACCESS_SECRET=astrikos-geointel-access-secret-2024
JWT_REFRESH_SECRET=astrikos-geointel-refresh-secret-2024
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d
CORS_ORIGIN=https://geointel.astrikos.xyz:8443
RATE_LIMIT_MAX=1000
RATE_LIMIT_WINDOW="1 minute"
SIM_CLOCK_ENABLED=true
SIM_CLOCK_TICK_MS=4000
VITE_API_URL=https://geointel.astrikos.xyz:8443/api
VITE_WS_URL=wss://geointel.astrikos.xyz:8443/ws
```

- `CORS_ORIGIN` must equal the public origin exactly (scheme + host + port, no trailing slash).
- `VITE_API_URL` ends in `/api` (nginx strips that prefix); `VITE_WS_URL` ends in `/ws`.
- `TRUST_PROXY=true` lets the API see each visitor's real IP through nginx, so the per-IP rate limit
  (`RATE_LIMIT_MAX`) applies per visitor instead of to nginx as a whole.

## 5. nginx

```nginx
# /etc/nginx/conf.d/geointel.conf   (then: nginx -t && systemctl reload nginx)
server {
    listen 8443 ssl http2;          # plain HTTP instead? use "listen 8443;" and drop the two ssl_ lines
    server_name geointel.astrikos.xyz;

    ssl_certificate     /etc/letsencrypt/live/geointel.astrikos.xyz/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/geointel.astrikos.xyz/privkey.pem;

    client_max_body_size 20m;

    # Backend API: /api/auth/login -> http://127.0.0.1:4361/auth/login (the trailing "/" strips "/api")
    location /api/ {
        proxy_pass http://127.0.0.1:4361/;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    # Live updates (WebSocket): wss://geointel.astrikos.xyz:8443/ws?hazard=flood -> :4361/ws
    location = /ws {
        proxy_pass http://127.0.0.1:4361;
        proxy_http_version 1.1;
        proxy_set_header Upgrade           $http_upgrade;
        proxy_set_header Connection        "upgrade";
        proxy_set_header Host              $host;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    # Frontend (everything else)
    location / {
        proxy_pass http://127.0.0.1:3361;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

If the server uses plain HTTP on 8443, use `http://` / `ws://` in `CORS_ORIGIN`, `VITE_API_URL` and `VITE_WS_URL` and rebuild.
Ports 3361 and 4361 only need to be reachable from nginx (`127.0.0.1`) — open **8443** to the internet, not those two.

## 6. Before exposing it publicly

- Demo passwords (`Astrikos2026`, `Demo1234!`) are on the login page and in `server/seed/users.ts` — change them
  there and hide the "Demo logins" block in `src/auth/Login.tsx`, then rebuild.
- Replace the JWT secrets with random values.
- The API's Swagger page is reachable at `/api/docs` — to hide it, add `location /api/docs { return 404; }` above the `/api/` block in nginx.

## 7. Verify

```bash
curl http://127.0.0.1:4361/health                       # {"status":"ok"}
curl http://127.0.0.1:4361/ready                        # {"status":"ready"} once the data is loaded
curl -I http://127.0.0.1:3361/                          # HTTP 200
curl https://geointel.astrikos.xyz:8443/api/health      # {"status":"ok"}  (through nginx)
```

Open `https://geointel.astrikos.xyz:8443`, sign in (`admin` / `Astrikos2026`), switch hazards, and check the
browser console shows a connected `/ws` socket (no CORS errors).

## 8. Update / troubleshooting

```bash
git pull && npm install && npm run build         # or unzip the new release over the old one
pm2 restart geointel-api geointel-web
```

| Symptom | Fix |
|---|---|
| Page loads but every call fails / 404 on `/api/...` | nginx `location /api/` must use `proxy_pass http://127.0.0.1:4361/;` (trailing slash) |
| Live socket never connects | `location = /ws` needs the `Upgrade`/`Connection` headers; `VITE_WS_URL` must end in `/ws` |
| Browser CORS error | `CORS_ORIGIN` must equal the public origin exactly |
| Browser calls `localhost:4000` or the wrong host | `.env` was missing at build time → `cp .env.production .env`, `npm run build`, restart web |
| "Blocked request. This host is not allowed" | Add the host to `preview.allowedHosts` in `vite.config.ts`, rebuild/restart |
| API exits: "still the development defaults" | Set `JWT_*` secrets that are not the dev defaults |
| Port already in use | `strictPort` is on for 3361 — free 3361/4361 or change the script/`PORT` |
