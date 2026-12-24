-- Additive only: no rows are rewritten or removed.
ALTER TYPE "CashbackType" ADD VALUE IF NOT EXISTS 'REFUNDED';
ALTER TABLE "User" ADD COLUMN "disabledAt" TIMESTAMP(3);
