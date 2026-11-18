# GEOINTEL — deployment context

| | |
|---|---|
| **Public URL** | `https://geointel.astrikos.xyz:8443` (nginx in front) |
| **Frontend** | port **3361** — built `dist/` served by `vite preview` (`npm run start:web`) |
| **Backend** | port **4361** — Fastify API + WebSocket via `tsx` (`npm run start:api`) |
| **nginx** | listens on **8443**: `/` → 3361, `/api` → 4361 (prefix stripped), `/ws` → 4361/ws |
| **Data** | nothing external — everything is held in the API process's memory and rebuilt from the seed files at every start (a few seconds). No other service to install |
| **Runtime** | Node 20+, npm, pm2, nginx |

The browser only talks to `https://geointel.astrikos.xyz:8443`: REST under `/api`, live updates on `/ws`.
`VITE_*` values are baked in at **build** time, so `.env` must be in place before `npm run build`.

## Deploy from scratch (same commands, same order as `Deploy.md` §3)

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

## Production `.env` (`.env.production`)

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

## nginx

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

## Health checks

```bash
curl http://127.0.0.1:4361/health                       # {"status":"ok"}
curl http://127.0.0.1:4361/ready                        # {"status":"ready"} once the data is loaded
curl -I http://127.0.0.1:3361/                          # HTTP 200
curl https://geointel.astrikos.xyz:8443/api/health      # {"status":"ok"}  (through nginx)
```

## Logins

Hardcoded in `server/seed/users.ts`: `admin` / `Astrikos2026`; `commander@`, `officer.ndrf@`, `officer.iaf@`, `analyst@`, `viewer@geointel.demo` / `Demo1234!`. Demo credentials shown on the login page — change or remove before public exposure.
