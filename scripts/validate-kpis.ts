import { initDb } from '../server/db.js';
import { validateKpiContract } from '../server/modules/kpis/validateKpiContract.js';

// Seeds the in-memory store (which itself runs the contract check), then re-validates explicitly.
initDb()
  .then(() => validateKpiContract())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
