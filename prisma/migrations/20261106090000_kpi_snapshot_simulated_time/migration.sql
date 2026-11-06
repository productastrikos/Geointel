-- AlterTable: existing rows get tick=0/simulatedAt=recordedAt as filler; the next db:seed + live
-- engine run populates real values going forward.
ALTER TABLE "KpiSnapshot" ADD COLUMN "tick" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "KpiSnapshot" ADD COLUMN "simulatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "KpiSnapshot" SET "simulatedAt" = "recordedAt";
