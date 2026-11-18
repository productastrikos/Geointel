# GEOINTEL — deployment context

| | |
|---|---|
| **URL** | `geointel.astrikos.xyz` |
| **Frontend** | port **3361** — static `dist/` served by `vite preview` (`npm run start:web`) |
| **Backend** | port **4361** — Fastify API + WebSocket (`/ws`) via `tsx` (`npm run start:api`) |
| **Database** | PostgreSQL 16 **with PostGIS** (the init migration runs `CREATE EXTENSION postgis`) |
| **Runtime** | Node 20+ (developed on 20/24), npm |
| **API docs** | `http://geointel.astrikos.xyz:4361/docs` (Swagger), health: `/health` |

The browser talks to the API directly on port 4361 (REST + `ws://…:4361/ws`). `VITE_*` values are
baked in at **build** time; if they are missing, a production build falls back to
`<page protocol>//<page host>:4361`.

## Deploy from scratch (condensed — full explanation in `Deploy.md`)

```bash
# 0. Database (PostGIS required). Docker option:
docker run -d --name geointel-pg --restart unless-stopped \
  -e POSTGRES_USER=geointel -e POSTGRES_PASSWORD='<strong-password>' -e POSTGRES_DB=geointel \
  -p 127.0.0.1:5433:5432 -v geointel_pgdata:/var/lib/postgresql/data postgis/postgis:16-3.4-alpine

# 1. Code
git clone <repo-url> geointel && cd geointel        # or: unzip geointel.zip && cd geointel
npm install

# 2. Environment (see Deploy.md for every variable)
cp .env.example .env && nano .env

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

## Production `.env` (minimum)

```ini
NODE_ENV=production
PORT=4361
HOST=0.0.0.0
DATABASE_URL="postgresql://geointel:<strong-password>@localhost:5433/geointel?schema=public"
JWT_ACCESS_SECRET=<openssl rand -hex 48>
JWT_REFRESH_SECRET=<a different openssl rand -hex 48>
CORS_ORIGIN=https://geointel.astrikos.xyz          # exact browser origin (scheme + host, no trailing slash)
VITE_API_URL=https://geointel.astrikos.xyz:4361
VITE_WS_URL=wss://geointel.astrikos.xyz:4361/ws
```

Use `http://` / `ws://` instead of `https://` / `wss://` if the site is served without TLS.

## Health checks

```bash
curl http://localhost:4361/health            # {"status":"ok"}
curl -I http://localhost:3361/               # 200
```

## Logins after seeding

`admin` / `Astrikos2026`; `commander@`, `officer.ndrf@`, `officer.iaf@`, `analyst@`, `viewer@geointel.demo` /
`Demo1234!`. These are demo credentials shown on the login page — change or remove before exposing the site
publicly (see `Deploy.md` §7).
