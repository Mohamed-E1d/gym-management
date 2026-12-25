-- CreateEnum
CREATE TYPE "ClassBookingStatus" AS ENUM ('BOOKED', 'WAITLISTED', 'CANCELLED', 'ATTENDED');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('QUEUED_NO_PROVIDER', 'SENT', 'FAILED');

-- AlterEnum
ALTER TYPE "MembershipStatus" ADD VALUE 'FROZEN';

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'ONLINE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentStatus" ADD VALUE 'PENDING';
ALTER TYPE "PaymentStatus" ADD VALUE 'FAILED';

-- AlterTable
-- qr_token: يتضاف nullable الأول، يتملى للصفوف القديمة، وبعدين NOT NULL
ALTER TABLE "users" ADD COLUMN "qr_token" TEXT;
UPDATE "users" SET "qr_token" = gen_random_uuid()::text WHERE "qr_token" IS NULL;
ALTER TABLE "users" ALTER COLUMN "qr_token" SET NOT NULL;

-- AlterTable
ALTER TABLE "membership_plans" ADD COLUMN     "is_family" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "max_family_members" INTEGER;

-- AlterTable
ALTER TABLE "memberships" ADD COLUMN     "family_size" INTEGER,
ADD COLUMN     "frozen_at" TIMESTAMP(3),
ADD COLUMN     "frozen_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "installment_amount" DECIMAL(10,2),
ADD COLUMN     "installment_count" INTEGER;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "provider" TEXT,
ADD COLUMN     "provider_ref" TEXT;

-- CreateTable
CREATE TABLE "group_classes" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "trainer_id" UUID NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "location" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_classes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_bookings" (
    "id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "status" "ClassBookingStatus" NOT NULL DEFAULT 'BOOKED',
    "position" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_outbox" (
    "id" UUID NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'QUEUED_NO_PROVIDER',
    "user_id" UUID,
    "dedupe_key" TEXT,
    "provider_id" TEXT,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_logs" (
    "id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "days_before" INTEGER NOT NULL,
    "reminder_date" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_classes_starts_at_is_active_idx" ON "group_classes"("starts_at", "is_active");

-- CreateIndex
CREATE INDEX "group_classes_trainer_id_idx" ON "group_classes"("trainer_id");

-- CreateIndex
CREATE INDEX "class_bookings_class_id_status_idx" ON "class_bookings"("class_id", "status");

-- CreateIndex
CREATE INDEX "class_bookings_member_id_idx" ON "class_bookings"("member_id");

-- CreateIndex
CREATE UNIQUE INDEX "class_bookings_class_id_member_id_key" ON "class_bookings"("class_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "email_outbox_dedupe_key_key" ON "email_outbox"("dedupe_key");

-- CreateIndex
CREATE INDEX "email_outbox_status_created_at_idx" ON "email_outbox"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_logs_membership_id_days_before_reminder_date_key" ON "reminder_logs"("membership_id", "days_before", "reminder_date");

-- CreateIndex
CREATE UNIQUE INDEX "users_qr_token_key" ON "users"("qr_token");

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_ref_key" ON "payments"("provider_ref");

-- CreateIndex
CREATE INDEX "payments_status_idx" ON "payments"("status");

-- AddForeignKey
ALTER TABLE "group_classes" ADD CONSTRAINT "group_classes_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "trainer_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_bookings" ADD CONSTRAINT "class_bookings_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "group_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_bookings" ADD CONSTRAINT "class_bookings_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_logs" ADD CONSTRAINT "reminder_logs_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Raw-SQL integrity rules Prisma cannot express
ALTER TABLE "group_classes" ADD CONSTRAINT "group_classes_capacity_positive" CHECK ("capacity" > 0);
ALTER TABLE "group_classes" ADD CONSTRAINT "group_classes_end_after_start" CHECK ("ends_at" > "starts_at");
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_frozen_days_non_negative" CHECK ("frozen_days" >= 0);
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_installment_count_positive" CHECK ("installment_count" IS NULL OR "installment_count" > 0);
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_family_size_positive" CHECK ("family_size" IS NULL OR "family_size" > 0);
