-- Payment statement (plan / renewal / PT package) + readable description.
CREATE TYPE "PaymentPurpose" AS ENUM ('MEMBERSHIP_PLAN', 'MEMBERSHIP_RENEWAL', 'PT_PACKAGE');

ALTER TABLE "payments"
  ADD COLUMN "purpose" "PaymentPurpose",
  ADD COLUMN "description" TEXT;

-- Backfill existing rows. A membership created through the renewal flow
-- has a MEMBERSHIP_RENEWED audit row whose entity_id is the new membership.
UPDATE "payments" p
SET "purpose" = CASE
  WHEN p."pt_enrollment_id" IS NOT NULL THEN 'PT_PACKAGE'::"PaymentPurpose"
  WHEN EXISTS (
    SELECT 1 FROM "audit_logs" a
    WHERE a."action" = 'MEMBERSHIP_RENEWED'
      AND a."entity" = 'membership'
      AND a."entity_id" = p."membership_id"::text
  ) THEN 'MEMBERSHIP_RENEWAL'::"PaymentPurpose"
  ELSE 'MEMBERSHIP_PLAN'::"PaymentPurpose"
END
WHERE p."purpose" IS NULL;

UPDATE "payments" p
SET "description" = CASE
  WHEN p."purpose" = 'MEMBERSHIP_RENEWAL' THEN 'Membership renewal: ' || plan."name"
  ELSE 'Membership plan: ' || plan."name"
END
FROM "memberships" m
LEFT JOIN "membership_plans" plan ON plan."id" = m."plan_id"
WHERE p."membership_id" = m."id" AND p."description" IS NULL;

UPDATE "payments" p
SET "description" = 'PT package: ' || pkg."name" || ' with ' || trainer_user."name"
FROM "pt_enrollments" e
JOIN "pt_packages" pkg ON pkg."id" = e."package_id"
JOIN "users" trainer_user ON trainer_user."id" = e."trainer_id"
WHERE p."pt_enrollment_id" = e."id" AND p."description" IS NULL;

CREATE INDEX "payments_purpose_paid_at_idx" ON "payments"("purpose", "paid_at");

-- Persisted end-of-day close snapshot; one close per Cairo business date.
CREATE TABLE "day_closes" (
    "id" UUID NOT NULL,
    "business_date" DATE NOT NULL,
    "opening_cash" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "gross" DECIMAL(10,2) NOT NULL,
    "refunds" DECIMAL(10,2) NOT NULL,
    "net_revenue" DECIMAL(10,2) NOT NULL,
    "payouts" DECIMAL(10,2) NOT NULL,
    "cash_in" DECIMAL(10,2) NOT NULL,
    "cash_out" DECIMAL(10,2) NOT NULL,
    "expected_cash" DECIMAL(10,2) NOT NULL,
    "counted_cash" DECIMAL(10,2),
    "cash_difference" DECIMAL(10,2),
    "summary" JSONB NOT NULL,
    "note" TEXT,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "day_closes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "day_closes_business_date_key" ON "day_closes"("business_date");
CREATE INDEX "day_closes_closed_at_idx" ON "day_closes"("closed_at");
ALTER TABLE "day_closes" ADD CONSTRAINT "day_closes_closed_by_id_fkey"
  FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
