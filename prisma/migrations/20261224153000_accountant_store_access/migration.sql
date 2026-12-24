CREATE TABLE "AccountantStoreAccess" (
  "accountantId" TEXT NOT NULL,
  "retailerStoreId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AccountantStoreAccess_pkey" PRIMARY KEY ("accountantId", "retailerStoreId"),
  CONSTRAINT "AccountantStoreAccess_accountantId_fkey"
    FOREIGN KEY ("accountantId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AccountantStoreAccess_retailerStoreId_fkey"
    FOREIGN KEY ("retailerStoreId") REFERENCES "RetailerStore"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AccountantStoreAccess_retailerStoreId_idx"
  ON "AccountantStoreAccess" ("retailerStoreId");
