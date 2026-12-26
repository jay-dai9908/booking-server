-- 無鎖表建立 18 組高頻複合索引（正式站上線前執行）
-- 用法：psql "$DATABASE_URL" -f backend/prisma/sql/create_18_indexes_concurrently.sql
-- 注意：CREATE INDEX CONCURRENTLY 不可包在 BEGIN / COMMIT 交易內。
-- 完成後再執行 npm run db:migrate，migration 會以 IF NOT EXISTS 冪等通過。

CREATE INDEX CONCURRENTLY IF NOT EXISTS "BookingEquipment_person_id_idx" ON "BookingEquipment"("person_id");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "BookingEquipment_equipment_id_ended_reason_idx" ON "BookingEquipment"("equipment_id", "ended_reason");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "KioskAccessLog_method_at_idx" ON "KioskAccessLog"("method", "at");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "OneTimeAccountPool_payment_method_code_status_id_idx" ON "OneTimeAccountPool"("payment_method_code", "status", "id");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "OneTimeAccountPool_assigned_order_ref_status_idx" ON "OneTimeAccountPool"("assigned_order_ref", "status");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Payment_source_ref_idx" ON "Payment"("source_ref");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Payment_status_source_method_booking_ref_idx" ON "Payment"("status", "source", "method", "booking_ref");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "ProductOrder_user_id_created_at_idx" ON "ProductOrder"("user_id", "created_at" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "ProductOrder_order_status_payment_status_payment_deadline_idx" ON "ProductOrder"("order_status", "payment_status", "payment_deadline");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Reservation_booking_ref_idx" ON "Reservation"("booking_ref");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Reservation_session_id_status_archived_at_idx" ON "Reservation"("session_id", "status", "archived_at");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Reservation_user_id_created_at_idx" ON "Reservation"("user_id", "created_at" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Reservation_status_billing_status_is_paid_idx" ON "Reservation"("status", "billing_status", "is_paid");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Reservation_created_at_idx" ON "Reservation"("created_at" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "User_phone_idx" ON "User"("phone");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "User_merged_into_user_id_idx" ON "User"("merged_into_user_id");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "UserPass_user_id_status_expires_at_idx" ON "UserPass"("user_id", "status", "expires_at");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "UserPass_status_expires_at_idx" ON "UserPass"("status", "expires_at");
