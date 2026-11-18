import { beforeAll, expect } from 'vitest';
import { initDb } from '../db.js';

// The data layer is in-memory: seed it once per test file (only for the server tests that read it).
beforeAll(async () => {
  const file = expect.getState().testPath ?? '';
  if (file.replace(/\\/g, '/').includes('/server/test/')) await initDb();
}, 120_000);
