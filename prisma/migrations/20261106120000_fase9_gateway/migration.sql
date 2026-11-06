-- Fase 9: cobrança automática da assinatura pelo gateway (Asaas).
-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "billingDocument" TEXT,
ADD COLUMN     "billingEmail" TEXT,
ADD COLUMN     "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "gateway" TEXT,
ADD COLUMN     "gatewayCustomerId" TEXT,
ADD COLUMN     "gatewaySubscriptionId" TEXT;

-- AlterTable
ALTER TABLE "SubscriptionInvoice" ADD COLUMN     "dueDate" TIMESTAMP(3),
ADD COLUMN     "gatewayPaymentId" TEXT,
ADD COLUMN     "gatewayStatus" TEXT,
ADD COLUMN     "invoiceUrl" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "periodStart" DROP NOT NULL,
ALTER COLUMN "periodEnd" DROP NOT NULL,
ALTER COLUMN "createdById" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PaymentEvent" (
    "id" TEXT NOT NULL,
    "gateway" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "paymentId" TEXT,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentEvent_paymentId_idx" ON "PaymentEvent"("paymentId");

-- CreateIndex
CREATE INDEX "PaymentEvent_receivedAt_idx" ON "PaymentEvent"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_gatewaySubscriptionId_key" ON "Subscription"("gatewaySubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionInvoice_gatewayPaymentId_key" ON "SubscriptionInvoice"("gatewayPaymentId");

-- CreateIndex
CREATE INDEX "SubscriptionInvoice_status_dueDate_idx" ON "SubscriptionInvoice"("status", "dueDate");

