CREATE TABLE "ExternalHold" (
  "unitId" TEXT PRIMARY KEY REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "phone" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "ExternalHold_expiresAt_idx" ON "ExternalHold"("expiresAt");
