# Deploying GEOINTEL on the astrikos.xyz server

| Process | pm2 name | Port (127.0.0.1) | Public hostname | nginx file | Cloudflare |
|---|---|---|---|---|---|
| Frontend (Vite build → `vite preview`) | `geointel_3361` | **3361** | `https://geointel.astrikos.xyz` (443) | `astrikos.conf` | **Orange** (proxied) |
| Backend (REST **and** websocket `/ws`, `tsx server/index.ts`) | `geointel_be_4361` | **4361** | `https://geointel-api.astrikos.xyz:8443` | `astriverse.conf` | **Gray** (DNS only) |

One backend port carries both the REST API and the websocket. The frontend calls the backend directly at
`geointel-api.astrikos.xyz:8443` (cross-origin; CORS allows only `https://geointel.astrikos.xyz`).
Nothing else needs installing — the app holds its data in memory and rebuilds it from seed files at each start.

## 1. Configuration — `.env.production`

Copied to `.env` before building. `VITE_*` values are baked into the frontend at build time.

```ini
NODE_ENV=production
PORT=4361                                   # backend listens here (process.env.PORT)
HOST=0.0.0.0
TRUST_PROXY=true
JWT_ACCESS_SECRET=astrikos-geointel-access-secret-2024
JWT_REFRESH_SECRET=astrikos-geointel-refresh-secret-2024
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d
CORS_ORIGIN=https://geointel.astrikos.xyz   # the FRONTEND origin
RATE_LIMIT_MAX=1000
RATE_LIMIT_WINDOW="1 minute"
SIM_CLOCK_ENABLED=true
SIM_CLOCK_TICK_MS=4000
VITE_API_URL=https://geointel-api.astrikos.xyz:8443
VITE_SOCKET_URL=https://geointel-api.astrikos.xyz:8443
```

No backend host or port is hardcoded in the code any more: the frontend reads `VITE_API_URL` (REST) and
`VITE_SOCKET_URL` (socket → `wss://…/ws`, same port) from the environment, and the backend reads `PORT` and
`CORS_ORIGIN`. Local development uses `.env.development` (`http://localhost:4000`). The backend refuses to start
in production without `CORS_ORIGIN` or with the built-in development JWT secrets.

## 2. Commands

```bash
unzip GEOINTEL_deploy.zip -d geointel && cd geointel     # or: git clone <repo-url> geointel && cd geointel
npm install
cp .env.production .env
npm run build
pm2 start "npm run start:api" --name geointel_be_4361    # backend  :4361  (REST + websocket)
pm2 start "npm run start:web" --name geointel_3361       # frontend :3361  (serves dist/)
pm2 save
```

Updating: `git pull && npm install && npm run build && pm2 restart geointel_be_4361 geointel_3361`.
Data held by the backend (approvals, plans, messages) resets whenever `geointel_be_4361` restarts.

## 3. nginx

**`astrikos.conf`** — frontend (add this block; `nginx -t && systemctl reload nginx`):

```nginx
server {
    listen 443 ssl http2;
    server_name geointel.astrikos.xyz;

    ssl_certificate     /etc/certs/astrikos.xyz/fullchain.pem;
    ssl_certificate_key /etc/certs/astrikos.xyz/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3361;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

**`astriverse.conf`** — backend (one block for REST and websocket):

```nginx
server {
    listen 8443 ssl;
    server_name geointel-api.astrikos.xyz;

    ssl_certificate     /etc/certs/astrikos.xyz/fullchain.pem;
    ssl_certificate_key /etc/certs/astrikos.xyz/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:4361;
        proxy_http_version 1.1;
        proxy_set_header Upgrade           $http_upgrade;     # websocket upgrade
        proxy_set_header Connection        "upgrade";
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout  3600s;                            # keep /ws connections open
        proxy_send_timeout  3600s;
    }
}
```

## 4. Cloudflare

| Record | Target | Proxy status |
|---|---|---|
| `geointel.astrikos.xyz` | server IP | **Orange** (proxied) — SSL/TLS mode *Full (strict)* |
| `geointel-api.astrikos.xyz` | server IP | **Gray** (DNS only) — browsers connect straight to nginx on 8443 |

Open **443** and **8443** on the server firewall; 3361 and 4361 only need to be reachable locally by nginx.
Because the backend is gray, the browser sees the certificate in `/etc/certs/astrikos.xyz/` directly — it must be
a publicly trusted certificate covering `geointel-api.astrikos.xyz` (e.g. `*.astrikos.xyz`), not a Cloudflare Origin CA certificate.

## 5. Verify

```bash
# on the server — the processes
pm2 ls                                                              # geointel_be_4361 and geointel_3361 online
curl -s http://127.0.0.1:4361/health                                # {"status":"ok"}
curl -s http://127.0.0.1:4361/ready                                 # {"status":"ready"}
curl -sI http://127.0.0.1:3361/ | head -1                           # HTTP/1.1 200 OK

# through nginx / Cloudflare
curl -s  https://geointel-api.astrikos.xyz:8443/health              # {"status":"ok"}
curl -sI https://geointel.astrikos.xyz/ | head -1                   # HTTP/2 200

# CORS: must echo the frontend origin
curl -si -X OPTIONS https://geointel-api.astrikos.xyz:8443/auth/login \
  -H "Origin: https://geointel.astrikos.xyz" -H "Access-Control-Request-Method: POST" \
  | grep -i "^access-control-allow-origin"                          # access-control-allow-origin: https://geointel.astrikos.xyz

# websocket (prints "Connected")
npx wscat -c "wss://geointel-api.astrikos.xyz:8443/ws?hazard=flood"
```

Then open `https://geointel.astrikos.xyz`, sign in (`admin` / `Astrikos2026`) and check DevTools → Network: calls go to
`geointel-api.astrikos.xyz:8443` and the `/ws` request shows status **101**.

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| CORS error in the browser | `CORS_ORIGIN` must equal `https://geointel.astrikos.xyz` exactly; restart `geointel_be_4361` |
| App calls the wrong host / nothing loads | `.env` was missing at build time → `cp .env.production .env`, `npm run build`, `pm2 restart geointel_3361` |
| `/ws` fails, status ≠ 101 | The `Upgrade` / `Connection "upgrade"` headers are missing in `astriverse.conf` |
| Backend exits at start | `CORS_ORIGIN` unset, or JWT secrets still the development defaults |
| "Blocked request. This host is not allowed" | Add the host to `preview.allowedHosts` in `vite.config.ts`, rebuild |
| Browser certificate warning on the API | Certificate does not cover `geointel-api.astrikos.xyz`, or is a Cloudflare Origin CA cert (backend is gray) |

## 7. Before going public

Demo logins (`admin / Astrikos2026`, `*@geointel.demo / Demo1234!`) live in `server/seed/users.ts` and are shown on
the login page — change them and hide that block in `src/auth/Login.tsx`. Replace the JWT secrets with random values
(`openssl rand -hex 48`).
