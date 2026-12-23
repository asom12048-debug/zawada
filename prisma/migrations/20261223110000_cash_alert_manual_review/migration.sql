ALTER TABLE "CashAlert" ADD COLUMN "resolvedById" TEXT;
ALTER TABLE "CashAlert" ADD CONSTRAINT "CashAlert_resolvedById_fkey"
  FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Cash balance falling below the threshold is not proof that an accountant reviewed the alert.
DROP TRIGGER IF EXISTS resolve_driver_cash_alert ON "DriverShift";
DROP FUNCTION IF EXISTS resolve_cash_alert();
