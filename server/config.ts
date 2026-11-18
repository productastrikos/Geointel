import 'dotenv/config';

function required(key: string, fallback?: string): string {
  const v = process.env[key] ?? fallback;
  if (v === undefined) throw new Error(`Missing required env var: ${key}`);
  return v;
}

const DEV_SECRETS = ['dev_access_secret_change_me', 'dev_refresh_secret_change_me'];

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  jwtAccessSecret: required('JWT_ACCESS_SECRET', 'dev_access_secret_change_me'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET', 'dev_refresh_secret_change_me'),
  jwtAccessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
  jwtRefreshTtl: process.env.JWT_REFRESH_TTL ?? '7d',
  corsOrigin: process.env.CORS_ORIGIN ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173'),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX ?? 200),
  rateLimitWindow: process.env.RATE_LIMIT_WINDOW ?? '1 minute',
  /** Set TRUST_PROXY=true behind nginx so rate limiting sees each visitor's real IP (X-Forwarded-For). */
  trustProxy: (process.env.TRUST_PROXY ?? 'false') === 'true',
  simClockEnabled: (process.env.SIM_CLOCK_ENABLED ?? 'true') === 'true',
  simClockTickMs: Number(process.env.SIM_CLOCK_TICK_MS ?? 4000),
};

if (env.nodeEnv === 'production' && !env.corsOrigin) {
  throw new Error('CORS_ORIGIN is not set — set it to the frontend origin, e.g. https://geointel.astrikos.xyz (see Deploy.md).');
}

// Never run a production server signing tokens with the well-known development secrets.
if (env.nodeEnv === 'production' && (DEV_SECRETS.includes(env.jwtAccessSecret) || DEV_SECRETS.includes(env.jwtRefreshSecret))) {
  throw new Error('JWT_ACCESS_SECRET / JWT_REFRESH_SECRET are still the development defaults — set real random values (see Deploy.md).');
}
