# GEOINTEL — deployment context

| | |
|---|---|
| **URL** | `geointel.astrikos.xyz` |
| **Frontend** | port **3361** — static `dist/` served by `vite preview` (`npm run start:web`) |
| **Backend** | port **4361** — Fastify API + WebSocket (`/ws`) via `tsx` (`npm run start:api`) |
| **Database** | **none** — no PostgreSQL, no Docker. Data lives in the API process's memory and is rebuilt from the seed fixtures on every start (a few seconds) |
| **Runtime** | Node 20+, npm, pm2 |
| **API docs** | `http://geointel.astrikos.xyz:4361/docs` (Swagger), health: `/health` |

The browser talks to the API directly on port 4361 (REST + `ws://…:4361/ws`). `VITE_*` values are
baked in at **build** time, so `.env` must be in place before `npm run build`.

## Deploy from scratch (same commands, same order as `Deploy.md` §3)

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

## Production `.env` (`.env.production`)

```ini
NODE_ENV=production
PORT=4361
HOST=0.0.0.0
JWT_ACCESS_SECRET=astrikos-geointel-access-secret-2024
JWT_REFRESH_SECRET=astrikos-geointel-refresh-secret-2024
CORS_ORIGIN=http://geointel.astrikos.xyz:3361
VITE_API_URL=http://geointel.astrikos.xyz:4361
VITE_WS_URL=ws://geointel.astrikos.xyz:4361/ws
```

(The file also sets token lifetimes, rate limit and simulation clock — see `Deploy.md` §4.)

## Health checks

```bash
curl http://localhost:4361/health            # {"status":"ok"}
curl http://localhost:4361/ready             # {"status":"ready"} once the data is seeded
curl -I http://localhost:3361/               # 200
```

## Logins

Hardcoded in `server/seed/users.ts`: `admin` / `Astrikos2026`; `commander@`, `officer.ndrf@`, `officer.iaf@`,
`analyst@`, `viewer@geointel.demo` / `Demo1234!`. Demo credentials shown on the login page — change or remove
before public exposure (`Deploy.md` §6).
