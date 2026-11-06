-- Fase 8: página pública da barbearia, imagens, perfil dos profissionais, links nas notificações.
-- AlterTable
ALTER TABLE "Barbershop" ADD COLUMN     "accentColor" TEXT NOT NULL DEFAULT 'brass',
ADD COLUMN     "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "coverImageId" TEXT,
ADD COLUMN     "facebook" TEXT,
ADD COLUMN     "galleryIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "logoImageId" TEXT,
ADD COLUMN     "tagline" TEXT,
ADD COLUMN     "tiktok" TEXT,
ADD COLUMN     "whatsapp" TEXT;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "bio" TEXT,
ADD COLUMN     "photoId" TEXT;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "link" TEXT;

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "barbershopId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MediaAsset_barbershopId_createdAt_idx" ON "MediaAsset"("barbershopId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_channel_readAt_idx" ON "Notification"("userId", "channel", "readAt");

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_barbershopId_fkey" FOREIGN KEY ("barbershopId") REFERENCES "Barbershop"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Permissão nova do catálogo (o seed também grava; aqui para quem só roda a migration).
INSERT INTO "Permission" ("id", "code", "module", "description")
VALUES ('perm_shop_settings', 'shop.settings', 'barbearia', 'Editar a página e os dados da barbearia')
ON CONFLICT ("code") DO NOTHING;
