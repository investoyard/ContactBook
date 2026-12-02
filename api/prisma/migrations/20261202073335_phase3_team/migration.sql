-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "updated_by" UUID;

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "updated_by" UUID;

-- AlterTable
ALTER TABLE "gifts" ADD COLUMN     "updated_by" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "owner_id" UUID,
ADD COLUMN     "role" TEXT NOT NULL DEFAULT 'owner';

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
