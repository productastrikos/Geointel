# GEOINTEL — deployment context

| | |
|---|---|
| **URL** | `geointel.astrikos.xyz` |
| **Frontend** | port **3361** — static `dist/` served by `vite preview` (`npm run start:web`) |
| **Backend** | port **4361** — Fastify API + WebSocket (`/ws`) via `tsx` (`npm run start:api`) |
| **Database** | PostgreSQL 16 **with PostGIS**, port 5432 (the init migration runs `CREATE EXTENSION postgis`) |
| **Runtime** | Node 20+, npm |
| **API docs** | `http://geointel.astrikos.xyz:4361/docs` (Swagger), health: `/health` |

The browser talks to the API directly on port 4361 (REST + `ws://…:4361/ws`). `VITE_*` values are
baked in at **build** time, so `.env` must be in place before `npm run build`.

## Deploy from scratch (same commands, same order as `Deploy.md` §4)

```bash
# 0. Database (PostGIS required)
docker run -d --name geointel-pg --restart unless-stopped \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=geointel \
  -p 127.0.0.1:5432:5432 -v geointel_pgdata:/var/lib/postgresql/data postgis/postgis:16-3.4-alpine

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

## Production `.env` (`.env.production`)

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
CORS_ORIGIN=http://geointel.astrikos.xyz:3361
VITE_API_URL=http://geointel.astrikos.xyz:4361
VITE_WS_URL=ws://geointel.astrikos.xyz:4361/ws
```

(The file also sets token TTLs, rate limit and simulation clock — see `Deploy.md` §5.)

## Health checks

```bash
curl http://localhost:4361/health            # {"status":"ok"}
curl -I http://localhost:3361/               # 200
```

## Logins after seeding

`admin` / `Astrikos2026`; `commander@`, `officer.ndrf@`, `officer.iaf@`, `analyst@`, `viewer@geointel.demo` /
`Demo1234!`. Demo credentials shown on the login page — change or remove before public exposure (`Deploy.md` §7).
