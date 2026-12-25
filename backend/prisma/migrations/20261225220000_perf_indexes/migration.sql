-- Performance indexes for the slow list/report endpoints
-- (members list, membership reports/expiring, revenue report,
-- attendance today/currently-in, notifications list, member purge
-- email-outbox lookup). No data changes.
-- NOTE: this migration is NOT applied by a Vercel deploy; run
-- `npx prisma migrate deploy` against the production DATABASE_URL.

-- DropIndex
DROP INDEX "payments_status_idx";

-- CreateIndex
CREATE INDEX "users_role_created_at_idx" ON "users"("role", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "memberships_status_end_date_idx" ON "memberships"("status", "end_date");

-- CreateIndex
CREATE INDEX "pt_sessions_status_start_at_idx" ON "pt_sessions"("status", "start_at");

-- CreateIndex
CREATE INDEX "payments_status_paid_at_idx" ON "payments"("status", "paid_at");

-- CreateIndex
CREATE INDEX "attendance_check_in_at_idx" ON "attendance"("check_in_at");

-- CreateIndex
CREATE INDEX "attendance_check_out_at_check_in_at_idx" ON "attendance"("check_out_at", "check_in_at");

-- CreateIndex
CREATE INDEX "email_outbox_to_idx" ON "email_outbox"("to");

-- CreateIndex
CREATE INDEX "email_outbox_user_id_idx" ON "email_outbox"("user_id");
