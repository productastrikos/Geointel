# GEOINTEL — deployment context

Full instructions, nginx blocks and verify commands: [Deploy.md](Deploy.md).

| | |
|---|---|
| POC name | `geointel` |
| Frontend | port **3361**, pm2 `geointel_3361`, `https://geointel.astrikos.xyz` (nginx `astrikos.conf`, Cloudflare orange) |
| Backend | port **4361** (REST **and** websocket `/ws`), pm2 `geointel_be_4361`, `https://geointel-api.astrikos.xyz:8443` (nginx `astriverse.conf`, Cloudflare gray) |
| Stack | frontend: Vite → `dist/`, served by `vite preview`; backend: `tsx server/index.ts`, reads `process.env.PORT` |
| Cross-service URLs | `VITE_API_URL` and `VITE_SOCKET_URL` = `https://geointel-api.astrikos.xyz:8443` (in `.env.production`); backend `CORS_ORIGIN` = `https://geointel.astrikos.xyz` |
| Certificates | `/etc/certs/astrikos.xyz/fullchain.pem`, `/etc/certs/astrikos.xyz/privkey.pem` |
| Data | none external — in memory, rebuilt from seed files at every backend start |

```bash
unzip GEOINTEL_deploy.zip -d geointel && cd geointel     # or: git clone <repo-url> geointel && cd geointel
npm install
cp .env.production .env
npm run build
pm2 start "npm run start:api" --name geointel_be_4361
pm2 start "npm run start:web" --name geointel_3361
pm2 save
```
