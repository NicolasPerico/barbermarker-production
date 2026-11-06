-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "unitCostCents" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "FinancialEntry_barbershopId_status_type_idx" ON "FinancialEntry"("barbershopId", "status", "type");

-- CreateIndex
CREATE INDEX "Sale_barbershopId_status_finalizedAt_idx" ON "Sale"("barbershopId", "status", "finalizedAt");
