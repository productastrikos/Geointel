import { prisma } from '../server/db.js';
import { validateKpiContract } from '../server/modules/kpis/validateKpiContract.js';

validateKpiContract()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
