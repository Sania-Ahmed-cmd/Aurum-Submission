CREATE TABLE "Tower" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "floors" INTEGER NOT NULL,
    "unitsPerFloor" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Tower_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Unit"
    ADD COLUMN "towerId" TEXT,
    ADD COLUMN "floor" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN "configuration" TEXT NOT NULL DEFAULT '2 BHK',
    ADD COLUMN "areaSqFt" INTEGER NOT NULL DEFAULT 840,
    ADD COLUMN "facing" TEXT NOT NULL DEFAULT 'East',
    ADD COLUMN "view" TEXT NOT NULL DEFAULT 'Garden',
    ADD COLUMN "currentPrice" DECIMAL(14,2) NOT NULL DEFAULT 25000000;

CREATE INDEX "Tower_projectId_idx" ON "Tower"("projectId");
CREATE UNIQUE INDEX "Tower_projectId_code_key" ON "Tower"("projectId", "code");
CREATE INDEX "Unit_towerId_floor_idx" ON "Unit"("towerId", "floor");

ALTER TABLE "Tower" ADD CONSTRAINT "Tower_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_towerId_fkey" FOREIGN KEY ("towerId") REFERENCES "Tower"("id") ON DELETE SET NULL ON UPDATE CASCADE;
