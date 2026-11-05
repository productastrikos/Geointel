-- CreateEnum
CREATE TYPE "KpiModuleKey" AS ENUM ('SITUATIONAL_AWARENESS', 'RESOURCES', 'NDRF', 'OPERATIONS', 'AFTER_ACTION');

-- CreateEnum
CREATE TYPE "KpiPolarity" AS ENUM ('HIGHER_BETTER', 'LOWER_BETTER', 'NEUTRAL', 'TARGET_BAND');

-- CreateEnum
CREATE TYPE "ProvenanceType" AS ENUM ('LIVE', 'PERIODIC', 'MANUAL', 'SIMULATED', 'DERIVED');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('VERIFIED', 'UNVERIFIED', 'ILLUSTRATIVE');

-- CreateEnum
CREATE TYPE "KpiDisplayType" AS ENUM ('CHART', 'TABLE');

-- CreateEnum
CREATE TYPE "KpiStatus" AS ENUM ('ON_TRACK', 'WATCH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AdvisoryConfidence" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- AlterTable
ALTER TABLE "Advisory" ADD COLUMN     "actions" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "appliedResultId" TEXT,
ADD COLUMN     "appliedResultType" TEXT,
ADD COLUMN     "confidence" "AdvisoryConfidence" NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "expectedEffect" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "module" "KpiModuleKey",
ADD COLUMN     "severity" "Severity" NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "whatIsHappening" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "whyItMatters" TEXT NOT NULL DEFAULT '';

-- The seed script wipes and reloads every scenario-scoped table immediately
-- after this migration runs (npm run db:seed is step 3 of setup, right after
-- db:migrate), and the brief's KPI contract requires several of the new
-- ScenarioKpi columns to be genuinely NOT NULL with no fallback default —
-- so existing rows are cleared here rather than backfilled with placeholder
-- values that would violate the contract they're meant to enforce.
DELETE FROM "ScenarioKpi";

-- AlterTable
ALTER TABLE "ScenarioKpi" ADD COLUMN     "comparisonPeriodLabel" TEXT NOT NULL DEFAULT 'vs previous period',
ADD COLUMN     "contextualExplanation" TEXT NOT NULL,
ADD COLUMN     "derivedFrom" JSONB,
ADD COLUMN     "description" TEXT NOT NULL,
ADD COLUMN     "displayType" "KpiDisplayType" NOT NULL DEFAULT 'CHART',
ADD COLUMN     "drillDownTarget" TEXT,
ADD COLUMN     "insightKind" TEXT,
ADD COLUMN     "lastUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "module" "KpiModuleKey" NOT NULL,
ADD COLUMN     "polarity" "KpiPolarity" NOT NULL,
ADD COLUMN     "provenance" "ProvenanceType" NOT NULL,
ADD COLUMN     "sourceDocument" TEXT NOT NULL,
ADD COLUMN     "sourceEntity" TEXT NOT NULL,
ADD COLUMN     "target" DOUBLE PRECISION,
ADD COLUMN     "thresholdCritical" DOUBLE PRECISION,
ADD COLUMN     "thresholdWarning" DOUBLE PRECISION,
ADD COLUMN     "verification" "VerificationStatus" NOT NULL;

-- CreateTable
CREATE TABLE "OperationalInsightRow" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "district" TEXT,
    "status" TEXT NOT NULL,
    "severity" TEXT,
    "reportingAgency" TEXT NOT NULL,
    "lastUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fields" JSONB NOT NULL,

    CONSTRAINT "OperationalInsightRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Source" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT,
    "name" TEXT NOT NULL,
    "provides" TEXT NOT NULL,
    "provenance" "ProvenanceType" NOT NULL,
    "externalUrl" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationsPlanItem" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "need" TEXT NOT NULL,
    "assetId" TEXT,
    "routeName" TEXT,
    "distanceKm" DOUBLE PRECISION,
    "etaHours" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationsPlanItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OperationalInsightRow_scenarioId_kind_idx" ON "OperationalInsightRow"("scenarioId", "kind");

-- CreateIndex
CREATE INDEX "Source_scenarioId_idx" ON "Source"("scenarioId");

-- CreateIndex
CREATE INDEX "OperationsPlanItem_scenarioId_idx" ON "OperationsPlanItem"("scenarioId");

-- CreateIndex
CREATE INDEX "Advisory_scenarioId_module_idx" ON "Advisory"("scenarioId", "module");

-- CreateIndex
CREATE INDEX "ScenarioKpi_module_idx" ON "ScenarioKpi"("module");

-- AddForeignKey
ALTER TABLE "OperationalInsightRow" ADD CONSTRAINT "OperationalInsightRow_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Source" ADD CONSTRAINT "Source_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationsPlanItem" ADD CONSTRAINT "OperationsPlanItem_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- PostGIS: OperationalInsightRow gets its own optional point for map drill-down,
-- same pattern as every other geometry column in this project (see the initial
-- migration's comment) — Unsupported(...) fields are excluded from schema.prisma
-- and from Prisma's own diffing, so they're added here by hand.
ALTER TABLE "OperationalInsightRow" ADD COLUMN "pos" geometry(Point,4326);
CREATE INDEX "OperationalInsightRow_pos_gist" ON "OperationalInsightRow" USING GIST ("pos");
