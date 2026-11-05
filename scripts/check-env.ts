import 'dotenv/config';

const REQUIRED = [
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'PORT',
  'HOST',
  'CORS_ORIGIN',
] as const;

const missing = REQUIRED.filter((key) => !process.env[key]);

if (missing.length > 0) {
  console.error('Missing required env var(s):');
  for (const key of missing) console.error('  - ' + key);
  console.error('\nCopy .env.example to .env and fill in real values.');
  process.exit(1);
}

console.log(`Env OK — all ${REQUIRED.length} required variables are set.`);
