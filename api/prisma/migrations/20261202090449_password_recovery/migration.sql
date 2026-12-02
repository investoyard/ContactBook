-- AlterTable
ALTER TABLE "users" ADD COLUMN     "must_change_password" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "recovery_created_at" TIMESTAMP(3),
ADD COLUMN     "recovery_hash" TEXT;
