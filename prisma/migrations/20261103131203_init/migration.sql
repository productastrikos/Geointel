-- CreateEnum
CREATE TYPE "RoleKey" AS ENUM ('ADMIN', 'COMMANDER', 'AGENCY_OFFICER', 'ANALYST', 'VIEWER');

-- CreateEnum
CREATE TYPE "HazardMode" AS ENUM ('CYCLONE', 'FLOOD', 'LANDSLIDE', 'SEISMIC');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SettlementKind" AS ENUM ('VILLAGE', 'TOWN', 'HOSPITAL', 'SHELTER', 'SCHOOL_SHELTER');

-- CreateEnum
CREATE TYPE "SensorKind" AS ENUM ('RAIN', 'RIVER', 'WIND', 'TIDE', 'SEISMO', 'TILT', 'CCTV', 'DRONE');

-- CreateEnum
CREATE TYPE "SensorStatus" AS ENUM ('LIVE', 'OFFLINE');

-- CreateEnum
CREATE TYPE "InfraKind" AS ENUM ('ROAD', 'BRIDGE', 'PORT', 'AIRSTRIP', 'HELIPAD', 'JETTY');

-- CreateEnum
CREATE TYPE "InfraStatus" AS ENUM ('OPEN', 'DAMAGED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "MovingAssetKind" AS ENUM ('TEAM', 'VEHICLE', 'BOAT', 'HELICOPTER');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('INFO', 'WARNING', 'DANGER');

-- CreateEnum
CREATE TYPE "KpiFmt" AS ENUM ('COUNT', 'PCT', 'FULL');

-- CreateEnum
CREATE TYPE "Tone" AS ENUM ('ACCENT', 'INFO', 'SUCCESS', 'WARNING', 'DANGER', 'NEUTRAL');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('AVAILABLE', 'DEPLOYED', 'EN_ROUTE', 'UNDER_REPAIR');

-- CreateEnum
CREATE TYPE "AssetRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TeamStatus" AS ENUM ('ASSIGNED', 'EN_ROUTE', 'ON_SITE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "CommsFallback" AS ENUM ('VHF', 'SATELLITE', 'HAM', 'MOBILE');

-- CreateEnum
CREATE TYPE "CommsPriority" AS ENUM ('ROUTINE', 'PRIORITY', 'FLASH');

-- CreateEnum
CREATE TYPE "CutoffAccess" AS ENUM ('ROAD', 'BOAT', 'AIR');

-- CreateEnum
CREATE TYPE "TempoPhase" AS ENUM ('SEARCH_RESCUE', 'RELIEF', 'RESTORATION', 'RECOVERY');

-- CreateEnum
CREATE TYPE "Rag" AS ENUM ('NORMAL', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ExportFormat" AS ENUM ('PDF', 'EXCEL', 'CSV', 'PNG');

-- CreateEnum
CREATE TYPE "ExportStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "key" "RoleKey" NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Agency" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Agency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "agencyId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastLoginAt" TIMESTAMP(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Scenario" (
    "id" TEXT NOT NULL,
    "hazard" "HazardMode" NOT NULL,
    "title" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "narrative" TEXT NOT NULL,
    "lessonsLearned" TEXT NOT NULL,
    "zoom" INTEGER NOT NULL,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "simClockStart" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Scenario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "District" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "populationAffected" INTEGER NOT NULL,
    "severity" "Severity" NOT NULL,

    CONSTRAINT "District_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Village" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "SettlementKind" NOT NULL,
    "population" INTEGER,
    "occupancy" INTEGER,

    CONSTRAINT "Village_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sensor" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "kind" "SensorKind" NOT NULL,
    "name" TEXT NOT NULL,
    "status" "SensorStatus" NOT NULL,

    CONSTRAINT "Sensor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SensorReading" (
    "id" TEXT NOT NULL,
    "sensorId" TEXT NOT NULL,
    "reading" TEXT NOT NULL,
    "value" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SensorReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HazardFootprint" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "kind" "HazardMode" NOT NULL,
    "track" JSONB,
    "cone" JSONB,
    "extent" JSONB,
    "zones" JSONB,

    CONSTRAINT "HazardFootprint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Infrastructure" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "kind" "InfraKind" NOT NULL,
    "name" TEXT NOT NULL,
    "status" "InfraStatus" NOT NULL,
    "path" JSONB,

    CONSTRAINT "Infrastructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UtilityStatus" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "power" INTEGER NOT NULL,
    "telecom" INTEGER NOT NULL,
    "water" INTEGER NOT NULL,

    CONSTRAINT "UtilityStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MovingAsset" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "kind" "MovingAssetKind" NOT NULL,
    "name" TEXT NOT NULL,
    "path" JSONB NOT NULL,

    CONSTRAINT "MovingAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "title" TEXT NOT NULL,
    "meaning" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "time" TIMESTAMP(3) NOT NULL,
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimelineEvent" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "hour" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "TimelineEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Incident" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "time" TIMESTAMP(3) NOT NULL,
    "location" TEXT NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldReport" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "submittedByUserId" TEXT,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FieldReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScenarioKpi" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "unit" TEXT,
    "tone" "Tone" NOT NULL,
    "footText" TEXT NOT NULL,
    "goodUp" BOOLEAN NOT NULL,
    "fmt" "KpiFmt" NOT NULL,
    "definition" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "ScenarioKpi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiSnapshot" (
    "id" TEXT NOT NULL,
    "kpiId" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" "AssetStatus" NOT NULL,
    "ownerAgencyId" TEXT,
    "custodian" TEXT NOT NULL,
    "requestableBy" TEXT NOT NULL,
    "qty" INTEGER,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockLevel" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pct" INTEGER NOT NULL,
    "hoursLeft" INTEGER NOT NULL,
    "tone" "Tone" NOT NULL,

    CONSTRAINT "StockLevel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetRequest" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "notes" TEXT,
    "status" "AssetRequestStatus" NOT NULL DEFAULT 'PENDING',
    "assetId" TEXT,
    "requestedByUserId" TEXT NOT NULL,
    "decidedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "AssetRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NdrfTeam" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "agencyId" TEXT,
    "battalion" TEXT NOT NULL,
    "responseHrs" DOUBLE PRECISION NOT NULL,
    "strength" INTEGER NOT NULL,
    "specialisation" TEXT NOT NULL,
    "equipment" JSONB NOT NULL,
    "task" TEXT NOT NULL,
    "status" "TeamStatus" NOT NULL,
    "rescues" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "NdrfTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamAssignment" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "status" "TeamStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "TeamAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyRow" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "tasks" TEXT NOT NULL,
    "liaison" TEXT NOT NULL,

    CONSTRAINT "AgencyRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Channel" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fallback" "CommsFallback" NOT NULL,
    "priority" "CommsPriority" NOT NULL,

    CONSTRAINT "Channel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "fromLabel" TEXT NOT NULL,
    "fromUserId" TEXT,
    "text" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ack" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LogisticsRoute" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "alternatePath" JSONB,

    CONSTRAINT "LogisticsRoute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StagingArea" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,

    CONSTRAINT "StagingArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Convoy" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "eta" TIMESTAMP(3) NOT NULL,
    "load" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_transit',

    CONSTRAINT "Convoy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sortie" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "assetName" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "eta" TIMESTAMP(3) NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planned',

    CONSTRAINT "Sortie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CutoffVillage" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "people" INTEGER NOT NULL,
    "access" "CutoffAccess" NOT NULL,
    "etaHrs" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CutoffVillage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReliefCamp" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER,
    "occupancy" INTEGER,

    CONSTRAINT "ReliefCamp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReliefDistribution" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "campId" TEXT,
    "district" TEXT NOT NULL,
    "familiesIdentified" INTEGER NOT NULL,
    "familiesReached" INTEGER NOT NULL,
    "gapSeverity" "Severity" NOT NULL,

    CONSTRAINT "ReliefDistribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TempoItem" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "phase" "TempoPhase" NOT NULL,
    "startHr" INTEGER NOT NULL,
    "endHr" INTEGER NOT NULL,
    "tone" "Tone" NOT NULL,

    CONSTRAINT "TempoItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutcomeKpi" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT,
    "tone" "Tone" NOT NULL,
    "fmt" "KpiFmt" NOT NULL,

    CONSTRAINT "OutcomeKpi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExecChart" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "ExecChart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Gap" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "impact" TEXT NOT NULL,
    "rootCause" TEXT NOT NULL,
    "severity" "Severity" NOT NULL,

    CONSTRAINT "Gap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingRecommendation" (
    "id" TEXT NOT NULL,
    "gapId" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "kind" TEXT NOT NULL,

    CONSTRAINT "TrainingRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadinessScore" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "agency" TEXT NOT NULL,
    "rag" "Rag" NOT NULL,

    CONSTRAINT "ReadinessScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingCalendarItem" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "activity" TEXT NOT NULL,

    CONSTRAINT "TrainingCalendarItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DifferentlyNextTimeItem" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DifferentlyNextTimeItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Advisory" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "kpiId" TEXT,
    "sourceRuleKey" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "appliedByUserId" TEXT,
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Advisory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Export" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT,
    "requestedByUserId" TEXT NOT NULL,
    "format" "ExportFormat" NOT NULL,
    "title" TEXT NOT NULL,
    "status" "ExportStatus" NOT NULL DEFAULT 'PENDING',
    "fileName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "Export_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Role_key_key" ON "Role"("key");

-- CreateIndex
CREATE UNIQUE INDEX "Agency_name_key" ON "Agency"("name");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Scenario_hazard_key" ON "Scenario"("hazard");

-- CreateIndex
CREATE INDEX "Scenario_hazard_idx" ON "Scenario"("hazard");

-- CreateIndex
CREATE INDEX "District_scenarioId_idx" ON "District"("scenarioId");

-- CreateIndex
CREATE INDEX "Village_scenarioId_idx" ON "Village"("scenarioId");

-- CreateIndex
CREATE INDEX "Sensor_scenarioId_idx" ON "Sensor"("scenarioId");

-- CreateIndex
CREATE INDEX "SensorReading_sensorId_recordedAt_idx" ON "SensorReading"("sensorId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "HazardFootprint_scenarioId_key" ON "HazardFootprint"("scenarioId");

-- CreateIndex
CREATE INDEX "Infrastructure_scenarioId_idx" ON "Infrastructure"("scenarioId");

-- CreateIndex
CREATE INDEX "UtilityStatus_scenarioId_idx" ON "UtilityStatus"("scenarioId");

-- CreateIndex
CREATE INDEX "MovingAsset_scenarioId_idx" ON "MovingAsset"("scenarioId");

-- CreateIndex
CREATE INDEX "Alert_scenarioId_idx" ON "Alert"("scenarioId");

-- CreateIndex
CREATE INDEX "TimelineEvent_scenarioId_idx" ON "TimelineEvent"("scenarioId");

-- CreateIndex
CREATE INDEX "Incident_scenarioId_idx" ON "Incident"("scenarioId");

-- CreateIndex
CREATE INDEX "FieldReport_scenarioId_idx" ON "FieldReport"("scenarioId");

-- CreateIndex
CREATE INDEX "ScenarioKpi_scenarioId_idx" ON "ScenarioKpi"("scenarioId");

-- CreateIndex
CREATE UNIQUE INDEX "ScenarioKpi_scenarioId_key_key" ON "ScenarioKpi"("scenarioId", "key");

-- CreateIndex
CREATE INDEX "KpiSnapshot_kpiId_recordedAt_idx" ON "KpiSnapshot"("kpiId", "recordedAt");

-- CreateIndex
CREATE INDEX "Asset_scenarioId_idx" ON "Asset"("scenarioId");

-- CreateIndex
CREATE INDEX "Asset_category_idx" ON "Asset"("category");

-- CreateIndex
CREATE INDEX "StockLevel_scenarioId_idx" ON "StockLevel"("scenarioId");

-- CreateIndex
CREATE INDEX "AssetRequest_scenarioId_status_idx" ON "AssetRequest"("scenarioId", "status");

-- CreateIndex
CREATE INDEX "NdrfTeam_scenarioId_idx" ON "NdrfTeam"("scenarioId");

-- CreateIndex
CREATE INDEX "TeamAssignment_teamId_idx" ON "TeamAssignment"("teamId");

-- CreateIndex
CREATE INDEX "AgencyRow_scenarioId_idx" ON "AgencyRow"("scenarioId");

-- CreateIndex
CREATE INDEX "Channel_scenarioId_idx" ON "Channel"("scenarioId");

-- CreateIndex
CREATE INDEX "Message_channelId_sentAt_idx" ON "Message"("channelId", "sentAt");

-- CreateIndex
CREATE INDEX "LogisticsRoute_scenarioId_idx" ON "LogisticsRoute"("scenarioId");

-- CreateIndex
CREATE INDEX "StagingArea_scenarioId_idx" ON "StagingArea"("scenarioId");

-- CreateIndex
CREATE INDEX "Convoy_scenarioId_idx" ON "Convoy"("scenarioId");

-- CreateIndex
CREATE INDEX "Sortie_scenarioId_idx" ON "Sortie"("scenarioId");

-- CreateIndex
CREATE INDEX "CutoffVillage_scenarioId_idx" ON "CutoffVillage"("scenarioId");

-- CreateIndex
CREATE INDEX "ReliefCamp_scenarioId_idx" ON "ReliefCamp"("scenarioId");

-- CreateIndex
CREATE INDEX "ReliefDistribution_scenarioId_idx" ON "ReliefDistribution"("scenarioId");

-- CreateIndex
CREATE INDEX "TempoItem_scenarioId_idx" ON "TempoItem"("scenarioId");

-- CreateIndex
CREATE INDEX "OutcomeKpi_scenarioId_idx" ON "OutcomeKpi"("scenarioId");

-- CreateIndex
CREATE UNIQUE INDEX "ExecChart_scenarioId_key" ON "ExecChart"("scenarioId");

-- CreateIndex
CREATE INDEX "Gap_scenarioId_idx" ON "Gap"("scenarioId");

-- CreateIndex
CREATE INDEX "ReadinessScore_scenarioId_idx" ON "ReadinessScore"("scenarioId");

-- CreateIndex
CREATE INDEX "TrainingCalendarItem_scenarioId_idx" ON "TrainingCalendarItem"("scenarioId");

-- CreateIndex
CREATE INDEX "DifferentlyNextTimeItem_scenarioId_idx" ON "DifferentlyNextTimeItem"("scenarioId");

-- CreateIndex
CREATE INDEX "Advisory_scenarioId_kpiId_idx" ON "Advisory"("scenarioId", "kpiId");

-- CreateIndex
CREATE INDEX "Export_requestedByUserId_idx" ON "Export"("requestedByUserId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "District" ADD CONSTRAINT "District_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Village" ADD CONSTRAINT "Village_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sensor" ADD CONSTRAINT "Sensor_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SensorReading" ADD CONSTRAINT "SensorReading_sensorId_fkey" FOREIGN KEY ("sensorId") REFERENCES "Sensor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HazardFootprint" ADD CONSTRAINT "HazardFootprint_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Infrastructure" ADD CONSTRAINT "Infrastructure_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UtilityStatus" ADD CONSTRAINT "UtilityStatus_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovingAsset" ADD CONSTRAINT "MovingAsset_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimelineEvent" ADD CONSTRAINT "TimelineEvent_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldReport" ADD CONSTRAINT "FieldReport_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScenarioKpi" ADD CONSTRAINT "ScenarioKpi_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiSnapshot" ADD CONSTRAINT "KpiSnapshot_kpiId_fkey" FOREIGN KEY ("kpiId") REFERENCES "ScenarioKpi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_ownerAgencyId_fkey" FOREIGN KEY ("ownerAgencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLevel" ADD CONSTRAINT "StockLevel_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetRequest" ADD CONSTRAINT "AssetRequest_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetRequest" ADD CONSTRAINT "AssetRequest_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetRequest" ADD CONSTRAINT "AssetRequest_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetRequest" ADD CONSTRAINT "AssetRequest_decidedByUserId_fkey" FOREIGN KEY ("decidedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NdrfTeam" ADD CONSTRAINT "NdrfTeam_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NdrfTeam" ADD CONSTRAINT "NdrfTeam_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamAssignment" ADD CONSTRAINT "TeamAssignment_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "NdrfTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyRow" ADD CONSTRAINT "AgencyRow_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Channel" ADD CONSTRAINT "Channel_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LogisticsRoute" ADD CONSTRAINT "LogisticsRoute_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StagingArea" ADD CONSTRAINT "StagingArea_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Convoy" ADD CONSTRAINT "Convoy_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sortie" ADD CONSTRAINT "Sortie_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CutoffVillage" ADD CONSTRAINT "CutoffVillage_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefCamp" ADD CONSTRAINT "ReliefCamp_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefDistribution" ADD CONSTRAINT "ReliefDistribution_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefDistribution" ADD CONSTRAINT "ReliefDistribution_campId_fkey" FOREIGN KEY ("campId") REFERENCES "ReliefCamp"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TempoItem" ADD CONSTRAINT "TempoItem_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutcomeKpi" ADD CONSTRAINT "OutcomeKpi_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExecChart" ADD CONSTRAINT "ExecChart_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gap" ADD CONSTRAINT "Gap_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingRecommendation" ADD CONSTRAINT "TrainingRecommendation_gapId_fkey" FOREIGN KEY ("gapId") REFERENCES "Gap"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadinessScore" ADD CONSTRAINT "ReadinessScore_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCalendarItem" ADD CONSTRAINT "TrainingCalendarItem_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DifferentlyNextTimeItem" ADD CONSTRAINT "DifferentlyNextTimeItem_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Advisory" ADD CONSTRAINT "Advisory_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Advisory" ADD CONSTRAINT "Advisory_appliedByUserId_fkey" FOREIGN KEY ("appliedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Export" ADD CONSTRAINT "Export_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Export" ADD CONSTRAINT "Export_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- PostGIS: enable extension and add geometry(Point,4326) columns.
-- These are declared in schema.prisma only as comments (`Unsupported(...)`
-- fields are excluded from the generated Prisma Client), so every read/write
-- of these columns goes through raw SQL in src/lib/geo.ts.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE "Scenario" ADD COLUMN "center" geometry(Point,4326);
ALTER TABLE "District" ADD COLUMN "center" geometry(Point,4326);
ALTER TABLE "Village" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "Sensor" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "Infrastructure" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "Asset" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "NdrfTeam" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "StagingArea" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "Convoy" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "CutoffVillage" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "ReliefCamp" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "Gap" ADD COLUMN "pos" geometry(Point,4326);
ALTER TABLE "FieldReport" ADD COLUMN "pos" geometry(Point,4326);

CREATE INDEX "District_center_gist" ON "District" USING GIST ("center");
CREATE INDEX "Village_pos_gist" ON "Village" USING GIST ("pos");
CREATE INDEX "Sensor_pos_gist" ON "Sensor" USING GIST ("pos");
CREATE INDEX "Infrastructure_pos_gist" ON "Infrastructure" USING GIST ("pos");
CREATE INDEX "Asset_pos_gist" ON "Asset" USING GIST ("pos");
CREATE INDEX "NdrfTeam_pos_gist" ON "NdrfTeam" USING GIST ("pos");
CREATE INDEX "StagingArea_pos_gist" ON "StagingArea" USING GIST ("pos");
CREATE INDEX "Convoy_pos_gist" ON "Convoy" USING GIST ("pos");
CREATE INDEX "CutoffVillage_pos_gist" ON "CutoffVillage" USING GIST ("pos");
CREATE INDEX "ReliefCamp_pos_gist" ON "ReliefCamp" USING GIST ("pos");
CREATE INDEX "Gap_pos_gist" ON "Gap" USING GIST ("pos");
CREATE INDEX "FieldReport_pos_gist" ON "FieldReport" USING GIST ("pos");
