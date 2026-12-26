-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "line_user_id" TEXT NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "line_display_name" TEXT,
    "line_picture_url" TEXT,
    "line_status_msg" TEXT,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_blacklisted" BOOLEAN NOT NULL DEFAULT false,
    "is_staff_account" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "merged_into_user_id" INTEGER,
    "merged_at" TIMESTAMP(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberBindRequest" (
    "id" SERIAL NOT NULL,
    "new_user_id" INTEGER NOT NULL,
    "manual_user_id" INTEGER NOT NULL,
    "phone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "pass_summary" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),
    "decided_by_name" TEXT,
    "decided_by_id" INTEGER,
    "decision_note" TEXT,

    CONSTRAINT "MemberBindRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserLoginLog" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "ip_address" TEXT,
    "os" TEXT,
    "device_model" TEXT,
    "browser" TEXT,
    "line_version" TEXT,
    "screen_info" TEXT,
    "language" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserLoginLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" SERIAL NOT NULL,
    "session_date" DATE NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "max_capacity" INTEGER NOT NULL,
    "closed_at" TIMESTAMP(3),
    "closed_by" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" SERIAL NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "session_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "pax" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attendance" TEXT,
    "checked_in_at" TIMESTAMP(3),
    "assigned_seats" TEXT[],
    "is_seat_locked" BOOLEAN NOT NULL DEFAULT false,
    "is_force_split" BOOLEAN NOT NULL DEFAULT false,
    "is_unlimited" BOOLEAN NOT NULL DEFAULT false,
    "is_walk_in" BOOLEAN NOT NULL DEFAULT false,
    "is_paid" BOOLEAN NOT NULL DEFAULT false,
    "total_amount" INTEGER,
    "is_amount_manual" BOOLEAN NOT NULL DEFAULT false,
    "paid_at" TIMESTAMP(3),
    "payment_method" TEXT,
    "checkout_unlimited_pax" INTEGER,
    "checkout_regular_hours" DOUBLE PRECISION,
    "checkout_details" JSONB,
    "promo_code" TEXT,
    "discount_amount" INTEGER DEFAULT 0,
    "addons_amount" INTEGER DEFAULT 0,
    "customer_note" TEXT,
    "admin_note" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancelled_by" TEXT,
    "archived_at" TIMESTAMP(3),
    "archived_by" TEXT,
    "checked_in_by" TEXT,
    "seat_source" TEXT,
    "billing_status" TEXT,
    "has_refund" BOOLEAN NOT NULL DEFAULT false,
    "paid_persons" INTEGER NOT NULL DEFAULT 0,
    "amount_due" INTEGER,
    "amount_received" INTEGER NOT NULL DEFAULT 0,
    "is_self_service" BOOLEAN NOT NULL DEFAULT false,
    "pricing_snapshot" JSONB,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailySetting" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "allow_unlimited" BOOLEAN NOT NULL DEFAULT true,
    "hourly_price" INTEGER,
    "unlimited_price" INTEGER,
    "is_self_service" BOOLEAN NOT NULL DEFAULT false,
    "self_allow_hourly" BOOLEAN NOT NULL DEFAULT false,
    "self_allow_equipment" BOOLEAN NOT NULL DEFAULT false,
    "iron_mode" TEXT NOT NULL DEFAULT 'today',
    "iron_date" DATE,
    "iron_time" TEXT,
    "day_type" TEXT,
    "price_type" TEXT,
    "day_type_source" TEXT,
    "day_type_updated_by" TEXT,
    "day_type_updated_at" TIMESTAMP(3),
    "closed_note" TEXT,

    CONSTRAINT "DailySetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PricePeriod" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "day_scope" TEXT NOT NULL DEFAULT 'all',
    "days_of_week" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "hourly_price" INTEGER,
    "unlimited_price" INTEGER,
    "allow_unlimited" BOOLEAN,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "show_in_price_info" BOOLEAN NOT NULL DEFAULT false,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PricePeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlobalSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "weekday_hourly_price" INTEGER NOT NULL DEFAULT 100,
    "weekday_unlimited_price" INTEGER NOT NULL DEFAULT 550,
    "weekend_hourly_price" INTEGER NOT NULL DEFAULT 150,
    "weekend_unlimited_price" INTEGER NOT NULL DEFAULT 800,
    "self_weekday_hourly_price" INTEGER,
    "self_weekday_unlimited_price" INTEGER,
    "self_weekend_hourly_price" INTEGER,
    "self_weekend_unlimited_price" INTEGER,
    "is_lockdown_mode" BOOLEAN NOT NULL DEFAULT false,
    "allow_equipment_exceed_pax" BOOLEAN NOT NULL DEFAULT false,
    "show_equipment_live_stock" BOOLEAN NOT NULL DEFAULT true,
    "equipment_discount_enabled" BOOLEAN NOT NULL DEFAULT true,
    "equipment_discount_buy_hours" INTEGER NOT NULL DEFAULT 3,
    "equipment_discount_free_hours" INTEGER NOT NULL DEFAULT 1,
    "equipment_discount_stackable" BOOLEAN NOT NULL DEFAULT true,
    "equipment_discount2_enabled" BOOLEAN NOT NULL DEFAULT false,
    "equipment_discount2_buy_hours" INTEGER NOT NULL DEFAULT 8,
    "equipment_discount2_free_hours" INTEGER NOT NULL DEFAULT 4,
    "show_price_cards" BOOLEAN NOT NULL DEFAULT true,
    "price_notice_text" TEXT DEFAULT '費用皆含基礎傳統拼豆板與豆子無限使用．預約現場保留 15 分鐘．離場前請預留 10 分鐘壓平作品',
    "show_announcement" BOOLEAN NOT NULL DEFAULT true,
    "announcement_text" TEXT DEFAULT '✨ 歡迎來到拾光製所！線上預約享即時選位，智能拼豆板租借滿時數再享買送折抵優惠',
    "show_line_button" BOOLEAN NOT NULL DEFAULT true,
    "line_button_url" TEXT DEFAULT 'https://lin.ee/vsZhRW5',
    "require_line_login_every_time" BOOLEAN NOT NULL DEFAULT false,
    "enable_preview_page" BOOLEAN NOT NULL DEFAULT true,
    "preview_disabled_text" TEXT DEFAULT '系統維護中，請點擊下方按鈕使用 LINE 進行預約',
    "line_messaging_token" TEXT,
    "line_channel_secret" TEXT,
    "line_automation_master_enabled" BOOLEAN NOT NULL DEFAULT true,
    "line_auto_push_enabled" BOOLEAN NOT NULL DEFAULT true,
    "line_auto_reply_enabled" BOOLEAN NOT NULL DEFAULT true,
    "line_postback_enabled" BOOLEAN NOT NULL DEFAULT true,
    "line_card_theme_json" JSONB,
    "line_auto_notify_booking" BOOLEAN NOT NULL DEFAULT false,
    "line_auto_notify_cancel" BOOLEAN NOT NULL DEFAULT false,
    "line_auto_reminder_regular" BOOLEAN NOT NULL DEFAULT false,
    "line_auto_reminder_self" BOOLEAN NOT NULL DEFAULT false,
    "line_skip_staff_auto_notify" BOOLEAN NOT NULL DEFAULT true,
    "line_media_retention_days" INTEGER NOT NULL DEFAULT 14,
    "line_last_webhook_at" TIMESTAMP(3),
    "self_work_iron_retention_days" INTEGER NOT NULL DEFAULT 14,
    "self_work_storage_retention_days" INTEGER NOT NULL DEFAULT 30,
    "self_work_show_iron_note" BOOLEAN NOT NULL DEFAULT true,
    "self_work_show_storage_note" BOOLEAN NOT NULL DEFAULT true,
    "shop_enabled" BOOLEAN NOT NULL DEFAULT true,
    "show_shop_button" BOOLEAN NOT NULL DEFAULT true,
    "shop_deposit_deadline_days" INTEGER NOT NULL DEFAULT 2,
    "shop_default_arrival_note" TEXT DEFAULT '預計 11/10 ~ 11/15 到貨，商品抵達門市後將發送 LINE 訊息通知取貨',
    "shop_enable_shipping" BOOLEAN NOT NULL DEFAULT false,
    "shop_shipping_fee" INTEGER NOT NULL DEFAULT 60,
    "official_line_url" TEXT DEFAULT 'https://lin.ee/vsZhRW5',
    "store_phone" TEXT,
    "store_address" TEXT,
    "store_map_url" TEXT,
    "store_latitude" DOUBLE PRECISION,
    "store_longitude" DOUBLE PRECISION,
    "store_hours_text" TEXT,
    "cancel_policy_text" TEXT,
    "privacy_notice_text" TEXT,
    "bead_colors_json" JSONB,
    "business_hours_json" JSONB,
    "billing_grace_minutes" INTEGER NOT NULL DEFAULT 10,
    "billing_block_minutes" INTEGER NOT NULL DEFAULT 30,
    "early_leave_mode" TEXT NOT NULL DEFAULT 'booked',
    "board_swap_grace_minutes" INTEGER NOT NULL DEFAULT 10,
    "payment_methods_json" JSONB,
    "default_split_mode" TEXT NOT NULL DEFAULT 'proportional',
    "cash_float_amount" INTEGER NOT NULL DEFAULT 2000,
    "print_enabled" BOOLEAN NOT NULL DEFAULT true,
    "auto_print_receipt" BOOLEAN NOT NULL DEFAULT true,
    "auto_print_summary" BOOLEAN NOT NULL DEFAULT true,
    "receipt_footer_text" TEXT DEFAULT '謝謝光臨，作品記得帶回家',
    "print_lease_seconds" INTEGER NOT NULL DEFAULT 60,
    "seat_layout_enabled" BOOLEAN NOT NULL DEFAULT false,
    "default_session_capacity" INTEGER NOT NULL DEFAULT 16,
    "max_active_bookings_per_user" INTEGER NOT NULL DEFAULT 3,
    "max_pax_per_booking" INTEGER NOT NULL DEFAULT 8,
    "booking_note_chips" JSONB DEFAULT '["第一次玩", "有小孩同行", "生日慶祝", "希望坐一起"]',
    "guest_line_hint_text" TEXT DEFAULT '會打開拾光製所的官方 LINE，從選單點『預約』就能登入',

    CONSTRAINT "GlobalSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BannedIP" (
    "id" SERIAL NOT NULL,
    "ip" TEXT NOT NULL,
    "reason" TEXT,
    "banned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BannedIP_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminUser" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'staff',
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentConfig" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "visibility_status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "status_note" TEXT,
    "total_stock" INTEGER,
    "hourly_rate" INTEGER NOT NULL,
    "daily_cap" INTEGER,
    "min_contiguous_hours" INTEGER NOT NULL DEFAULT 2,
    "allow_exceed_pax" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "weekday_enabled" BOOLEAN NOT NULL DEFAULT true,
    "holiday_enabled" BOOLEAN NOT NULL DEFAULT true,
    "weekday_hourly_rate" INTEGER,
    "weekday_daily_cap" INTEGER,
    "self_enabled" BOOLEAN NOT NULL DEFAULT false,
    "self_hourly_rate" INTEGER,
    "self_daily_cap" INTEGER,
    "self_stock" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingEquipment" (
    "id" SERIAL NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "equipment_id" TEXT NOT NULL,
    "equipment_name_snapshot" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "rental_hours" INTEGER NOT NULL DEFAULT 2,
    "subtotal_price" INTEGER NOT NULL DEFAULT 0,
    "covered_sessions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "person_id" INTEGER,
    "unit_group" TEXT,
    "segment_no" INTEGER NOT NULL DEFAULT 1,
    "start_at" TIMESTAMP(3),
    "end_at" TIMESTAMP(3),
    "unit_rate" INTEGER,
    "daily_cap_snapshot" INTEGER,
    "is_price_fixed" BOOLEAN NOT NULL DEFAULT true,
    "bill_until_return" BOOLEAN NOT NULL DEFAULT false,
    "ended_reason" TEXT,
    "planned_end_at" TIMESTAMP(3),
    "added_after_payment" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "BookingEquipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardPause" (
    "id" SERIAL NOT NULL,
    "unit_group" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "ended_at" TIMESTAMP(3),
    "source" TEXT NOT NULL,
    "staff_name" TEXT,

    CONSTRAINT "BoardPause_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromoCode" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "discount_type" TEXT NOT NULL DEFAULT 'fixed_order',
    "discount_value" INTEGER NOT NULL DEFAULT 0,
    "percent_off" INTEGER,
    "max_discount_amount" INTEGER,
    "target_scope" TEXT NOT NULL DEFAULT 'all',
    "day_type_limit" TEXT NOT NULL DEFAULT 'all',
    "mode_limit" TEXT NOT NULL DEFAULT 'all',
    "channel" TEXT NOT NULL DEFAULT 'all',
    "min_pax" INTEGER NOT NULL DEFAULT 1,
    "min_hours" INTEGER NOT NULL DEFAULT 1,
    "min_amount" INTEGER NOT NULL DEFAULT 0,
    "max_uses" INTEGER,
    "max_uses_per_user" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "is_pos_quick_select" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMP(3),
    "start_date" DATE,
    "end_date" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromoRedemption" (
    "id" SERIAL NOT NULL,
    "promo_id" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "user_id" INTEGER,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_at" TIMESTAMP(3),
    "released_reason" TEXT,

    CONSTRAINT "PromoRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AddonItem" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'charm',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AddonItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentMethodConfig" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "method_type" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "enabled_for_shop" BOOLEAN NOT NULL DEFAULT true,
    "enabled_for_self_service" BOOLEAN NOT NULL DEFAULT true,
    "display_instructions" TEXT,
    "bank_accounts_json" JSONB,
    "require_last5" BOOLEAN NOT NULL DEFAULT true,
    "show_line_verify_btn" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentMethodConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OneTimeAccountPool" (
    "id" SERIAL NOT NULL,
    "payment_method_code" TEXT NOT NULL DEFAULT 'ctbc_pool',
    "bank_code" TEXT NOT NULL DEFAULT '822',
    "bank_name" TEXT NOT NULL DEFAULT '中國信託（社群收款專屬帳號）',
    "account_number" TEXT NOT NULL,
    "payment_url" TEXT,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "assigned_order_ref" TEXT,
    "assigned_user_id" INTEGER,
    "assigned_at" TIMESTAMP(3),
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OneTimeAccountPool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'bundle',
    "description" TEXT,
    "image_url" TEXT,
    "images_json" JSONB,
    "price" INTEGER NOT NULL,
    "is_preorder" BOOLEAN NOT NULL DEFAULT true,
    "deposit_amount" INTEGER NOT NULL DEFAULT 600,
    "estimated_arrival_text" TEXT,
    "allow_wish_input" BOOLEAN NOT NULL DEFAULT false,
    "wish_input_placeholder" TEXT DEFAULT '可輸入喜歡的顏色、款式或 IP 角色（例如：吉伊卡哇、馬卡龍粉、雙針筆優先）',
    "bonus_pass_plan_code" TEXT,
    "tier_pricing" JSONB,
    "tier_discount_mode" TEXT NOT NULL DEFAULT 'combined',
    "visibility_status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductOrder" (
    "id" SERIAL NOT NULL,
    "order_ref" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "total_amount" INTEGER NOT NULL,
    "shipping_fee" INTEGER NOT NULL DEFAULT 0,
    "deposit_required" INTEGER NOT NULL,
    "paid_amount" INTEGER NOT NULL DEFAULT 0,
    "paid_before_payments" INTEGER,
    "balance_amount" INTEGER NOT NULL,
    "payment_method_code" TEXT NOT NULL,
    "selected_bank_info" TEXT,
    "assigned_pool_account" TEXT,
    "assigned_pool_url" TEXT,
    "remittance_last5" TEXT,
    "remittance_reported_at" TIMESTAMP(3),
    "payment_deadline" TIMESTAMP(3),
    "auto_expire" BOOLEAN NOT NULL DEFAULT false,
    "payment_status" TEXT NOT NULL DEFAULT 'pending_payment',
    "order_status" TEXT NOT NULL DEFAULT 'preorder_placed',
    "delivery_method" TEXT NOT NULL DEFAULT 'store_pickup',
    "shipping_info_json" JSONB,
    "estimated_arrival" TEXT,
    "wish_note" TEXT,
    "wish_reply" TEXT,
    "customer_note" TEXT,
    "admin_note" TEXT,
    "arrived_notified_at" TIMESTAMP(3),
    "picked_up_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductOrderItem" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "product_id" INTEGER,
    "product_code_snapshot" TEXT NOT NULL,
    "product_name_snapshot" TEXT NOT NULL,
    "price_snapshot" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "customization_note" TEXT,

    CONSTRAINT "ProductOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PassPlan" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pass_type" TEXT NOT NULL,
    "price" INTEGER NOT NULL DEFAULT 0,
    "is_purchasable_online" BOOLEAN NOT NULL DEFAULT false,
    "total_quota" INTEGER,
    "unit_name" TEXT NOT NULL DEFAULT '次',
    "original_value" INTEGER,
    "valid_days" INTEGER,
    "day_restriction" TEXT NOT NULL DEFAULT 'ALL',
    "max_hours_per_day" INTEGER,
    "max_days_per_week" INTEGER,
    "max_hours_per_week" INTEGER,
    "discount_percent" INTEGER,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkout_effect" TEXT,
    "checkout_scope" TEXT NOT NULL DEFAULT 'entry',
    "checkout_value" INTEGER,

    CONSTRAINT "PassPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPass" (
    "id" SERIAL NOT NULL,
    "pass_code" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "plan_name_snapshot" TEXT NOT NULL,
    "pass_type" TEXT NOT NULL,
    "remaining_quota" INTEGER,
    "total_quota" INTEGER,
    "day_restriction" TEXT NOT NULL DEFAULT 'ALL',
    "max_hours_per_day" INTEGER,
    "max_days_per_week" INTEGER,
    "max_hours_per_week" INTEGER,
    "usage_logs_json" JSONB,
    "payment_status" TEXT NOT NULL DEFAULT 'active',
    "order_ref" TEXT,
    "expires_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserPass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatLayout" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL DEFAULT '店內格局',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "effective_from" DATE,
    "canvas_w" INTEGER NOT NULL DEFAULT 1000,
    "canvas_h" INTEGER NOT NULL DEFAULT 625,
    "seat_tile_w" INTEGER NOT NULL DEFAULT 60,
    "seat_tile_h" INTEGER NOT NULL DEFAULT 46,
    "grid_size" INTEGER NOT NULL DEFAULT 10,
    "background_image" TEXT,
    "background_opacity" DOUBLE PRECISION NOT NULL DEFAULT 0.35,
    "background_rect" JSONB,
    "elements_json" JSONB NOT NULL DEFAULT '[]',
    "rules_json" JSONB NOT NULL DEFAULT '{}',
    "capacity" INTEGER NOT NULL DEFAULT 0,
    "kiosk_map_rotation" INTEGER NOT NULL DEFAULT 0,
    "created_by_name" TEXT,
    "published_by_name" TEXT,
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeatLayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatZone" (
    "id" SERIAL NOT NULL,
    "layout_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "polygon" JSONB,

    CONSTRAINT "SeatZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatTable" (
    "id" SERIAL NOT NULL,
    "layout_id" INTEGER NOT NULL,
    "zone_id" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "shape" TEXT NOT NULL DEFAULT 'rect',
    "arrangement" TEXT NOT NULL DEFAULT 'two_sides',
    "cx" DOUBLE PRECISION NOT NULL,
    "cy" DOUBLE PRECISION NOT NULL,
    "w" DOUBLE PRECISION NOT NULL DEFAULT 60,
    "h" DOUBLE PRECISION NOT NULL DEFAULT 150,
    "rotation" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SeatTable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Seat" (
    "id" SERIAL NOT NULL,
    "layout_id" INTEGER NOT NULL,
    "table_id" INTEGER,
    "zone_id" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "lx" DOUBLE PRECISION NOT NULL,
    "ly" DOUBLE PRECISION NOT NULL,
    "side_mode" TEXT NOT NULL DEFAULT 'auto',
    "side" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "adjacent_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "opposite_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "origin_code" TEXT,

    CONSTRAINT "Seat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingPerson" (
    "id" SERIAL NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "person_no" INTEGER NOT NULL,
    "seat_code" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "is_onsite_added" BOOLEAN NOT NULL DEFAULT false,
    "billing_start_at" TIMESTAMP(3),
    "timer_started_at" TIMESTAMP(3),
    "timer_ended_at" TIMESTAMP(3),
    "left_at" TIMESTAMP(3),
    "paused_at" TIMESTAMP(3),
    "paused_seconds" INTEGER NOT NULL DEFAULT 0,
    "created_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingPerson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimerPause" (
    "id" SERIAL NOT NULL,
    "person_id" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "ended_at" TIMESTAMP(3),
    "reason" TEXT,
    "staff_name" TEXT,

    CONSTRAINT "TimerPause_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" SERIAL NOT NULL,
    "payment_no" TEXT NOT NULL,
    "batch_no" TEXT NOT NULL,
    "client_batch_id" TEXT,
    "booking_ref" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'booking',
    "source_ref" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'valid',
    "method" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "waived_amount" INTEGER,
    "cash_received" INTEGER,
    "change_given" INTEGER,
    "person_nos" INTEGER[],
    "breakdown_json" JSONB NOT NULL,
    "pass_json" JSONB,
    "related_payment_id" INTEGER,
    "reason" TEXT,
    "note" TEXT,
    "staff_name" TEXT NOT NULL,
    "staff_id" INTEGER,
    "device_id" TEXT,
    "device_label" TEXT NOT NULL,
    "receipt_status" TEXT NOT NULL DEFAULT 'none',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMP(3),
    "voided_by_name" TEXT,
    "void_reason" TEXT,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountingEvent" (
    "id" SERIAL NOT NULL,
    "booking_ref" TEXT,
    "event_type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "amount" INTEGER,
    "before_json" JSONB,
    "after_json" JSONB,
    "reason" TEXT,
    "payment_id" INTEGER,
    "print_job_id" INTEGER,
    "target_type" TEXT,
    "target_ref" TEXT,
    "staff_name" TEXT NOT NULL,
    "staff_id" INTEGER,
    "device_id" TEXT,
    "device_label" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrintStation" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL DEFAULT '櫃檯商米',
    "secret_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT true,
    "accepting" BOOLEAN NOT NULL DEFAULT true,
    "last_seen_at" TIMESTAMP(3),
    "printer_state" TEXT,
    "printer_message" TEXT,
    "app_version" TEXT,
    "device_model" TEXT,
    "paired_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrintStation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrintJob" (
    "id" SERIAL NOT NULL,
    "job_no" TEXT NOT NULL,
    "station_id" INTEGER,
    "type" TEXT NOT NULL,
    "booking_ref" TEXT,
    "payment_id" INTEGER,
    "batch_no" TEXT,
    "closing_id" INTEGER,
    "title" TEXT NOT NULL,
    "commands_json" JSONB NOT NULL,
    "is_reprint" BOOLEAN NOT NULL DEFAULT false,
    "reprint_of_id" INTEGER,
    "copy_no" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "error_code" TEXT,
    "error_message" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "claimed_at" TIMESTAMP(3),
    "lease_until" TIMESTAMP(3),
    "printed_at" TIMESTAMP(3),
    "printed_by" TEXT,
    "requested_by_name" TEXT NOT NULL,
    "requested_device" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrintJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashClosing" (
    "id" SERIAL NOT NULL,
    "business_date" DATE NOT NULL,
    "period_start_at" TIMESTAMP(3),
    "period_end_at" TIMESTAMP(3),
    "float_amount" INTEGER NOT NULL,
    "expected_cash" INTEGER NOT NULL,
    "counted_cash" INTEGER NOT NULL,
    "handed_over_amount" INTEGER,
    "left_in_drawer" INTEGER,
    "difference" INTEGER NOT NULL,
    "totals_json" JSONB NOT NULL,
    "note" TEXT,
    "staff_name" TEXT NOT NULL,
    "device_label" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashClosing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyCounter" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DailyCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "early_minutes" INTEGER NOT NULL DEFAULT 30,
    "after_close_minutes" INTEGER NOT NULL DEFAULT 60,
    "prepay_deadline_hour" INTEGER NOT NULL DEFAULT 12,
    "max_unpaid_self_bookings" INTEGER NOT NULL DEFAULT 2,
    "line_url" TEXT,
    "line_id" TEXT,
    "backup_code" TEXT,
    "backup_code_rev" INTEGER NOT NULL DEFAULT 0,
    "backup_code_set_at" TIMESTAMP(3),
    "setup_pin" TEXT,
    "setup_pin_rev" INTEGER NOT NULL DEFAULT 0,
    "config_rev" INTEGER NOT NULL DEFAULT 1,
    "slides_rev" INTEGER NOT NULL DEFAULT 0,
    "fw_target_id" INTEGER,
    "fw_policy" TEXT NOT NULL DEFAULT 'none',
    "fw_policy_set_at" TIMESTAMP(3),
    "alert_user_ids" JSONB,
    "guide_config_json" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SelfGuideAsset" (
    "id" SERIAL NOT NULL,
    "slot_key" TEXT NOT NULL,
    "title" TEXT,
    "mime" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SelfGuideAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskSlide" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "duration_sec" INTEGER NOT NULL DEFAULT 8,
    "seconds" INTEGER NOT NULL DEFAULT 8,
    "preview" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "sha256" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KioskSlide_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskFirmware" (
    "id" SERIAL NOT NULL,
    "version" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "note" TEXT,
    "uploaded_by" TEXT,
    "uploaded_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskFirmware_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingPrepay" (
    "id" SERIAL NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "total_amount" INTEGER NOT NULL,
    "pass_persons" INTEGER NOT NULL DEFAULT 0,
    "pass_holds" JSONB NOT NULL DEFAULT '[]',
    "pricing_snapshot" JSONB,
    "amount_due" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending_payment',
    "deadline_at" TIMESTAMP(3),
    "payment_method_code" TEXT,
    "selected_bank_info" TEXT,
    "assigned_pool_account" TEXT,
    "assigned_pool_url" TEXT,
    "remittance_last5" TEXT,
    "remittance_reported_at" TIMESTAMP(3),
    "agreed_terms_at" TIMESTAMP(3),
    "settled_at" TIMESTAMP(3),
    "verified_at" TIMESTAMP(3),
    "verified_by_name" TEXT,
    "received_amount" INTEGER,
    "overpaid_amount" INTEGER,
    "overpaid_refunded_at" TIMESTAMP(3),
    "overpaid_refund_note" TEXT,
    "reminded_at" TIMESTAMP(3),
    "admin_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingPrepay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskDevice" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL DEFAULT '門口報到機',
    "key_wrapped" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "paired_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3),
    "last_ip" TEXT,
    "fw_version" TEXT,
    "status_json" JSONB,
    "have_json" JSONB,
    "offline_alerted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskAccessLog" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER,
    "at" TIMESTAMP(3) NOT NULL,
    "at_unknown" BOOLEAN NOT NULL DEFAULT false,
    "method" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "open_door" BOOLEAN NOT NULL DEFAULT false,
    "booking_ref" TEXT,
    "user_id" INTEGER,
    "hint" TEXT,
    "offline" BOOLEAN NOT NULL DEFAULT false,
    "event_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskAccessLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisplayDevice" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL DEFAULT '店內顯示屏',
    "password_hash" TEXT NOT NULL,
    "token_version" INTEGER NOT NULL DEFAULT 1,
    "last_seen_at" TIMESTAMP(3),
    "last_ip" TEXT,
    "current_view" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisplayDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisplaySetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "schedule" JSONB NOT NULL DEFAULT '{"self":{"mode":"biz","before":30,"after":30,"on":"09:30","off":"21:30","content":"slides_self"},"weekday":{"mode":"biz","before":15,"after":15,"on":"09:45","off":"21:15","content":"timers"},"holiday":{"mode":"biz","before":15,"after":30,"on":"09:45","off":"21:30","content":"timers"},"closed":{"mode":"never","before":0,"after":0,"on":"","off":"","content":"off"}}',
    "special_dates" JSONB NOT NULL DEFAULT '[]',
    "map_rotation" INTEGER NOT NULL DEFAULT 90,
    "here_element" TEXT,
    "time_mode" TEXT NOT NULL DEFAULT 'remain',
    "soon_minutes" INTEGER NOT NULL DEFAULT 10,
    "fallback_to_slides" BOOLEAN NOT NULL DEFAULT true,
    "cards" JSONB NOT NULL DEFAULT '{"seats":true,"soon":true,"price":true}',
    "card_seconds" INTEGER NOT NULL DEFAULT 12,
    "announcements" JSONB NOT NULL DEFAULT '[]',
    "announcement_seconds" INTEGER NOT NULL DEFAULT 10,
    "show_line_mini" BOOLEAN NOT NULL DEFAULT true,
    "line_title" TEXT NOT NULL DEFAULT '有問題請加 LINE',
    "notices" JSONB NOT NULL DEFAULT '[]',
    "closing_warn" BOOLEAN NOT NULL DEFAULT true,
    "closing_minutes" INTEGER NOT NULL DEFAULT 30,
    "shift_minutes" INTEGER NOT NULL DEFAULT 3,
    "slide_seconds" INTEGER NOT NULL DEFAULT 8,
    "checkout_sync" BOOLEAN NOT NULL DEFAULT true,
    "checkout_wake" BOOLEAN NOT NULL DEFAULT true,
    "checkout_per_person" BOOLEAN NOT NULL DEFAULT true,
    "thanks_seconds" INTEGER NOT NULL DEFAULT 8,
    "idle_minutes" INTEGER NOT NULL DEFAULT 5,
    "message_minutes" INTEGER NOT NULL DEFAULT 3,
    "twqr_mode" TEXT NOT NULL DEFAULT 'acct',
    "twqr_bank_code" TEXT NOT NULL DEFAULT '',
    "twqr_account" TEXT NOT NULL DEFAULT '',
    "twqr_payload" TEXT NOT NULL DEFAULT '',
    "twqr_use_raw_image" BOOLEAN NOT NULL DEFAULT false,
    "twqr_raw_image" TEXT,
    "twqr_logo_enabled" BOOLEAN NOT NULL DEFAULT true,
    "twqr_logo_image" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisplaySetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisplaySlide" (
    "id" SERIAL NOT NULL,
    "set" TEXT NOT NULL DEFAULT 'self',
    "title" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "seconds" INTEGER NOT NULL DEFAULT 8,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "mime" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisplaySlide_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminLoginGuard" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "locked_at" TIMESTAMP(3),
    "password_failures_reset_at" TIMESTAMP(3),
    "unlock_failures_reset_at" TIMESTAMP(3),
    "unlock_blocked_until" TIMESTAMP(3),
    "totp_secret_enc" TEXT,
    "totp_pending_secret_enc" TEXT,
    "totp_enabled" BOOLEAN NOT NULL DEFAULT false,
    "totp_enabled_at" TIMESTAMP(3),
    "totp_last_step" INTEGER,
    "backup_codes_json" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminLoginGuard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminLoginFailure" (
    "id" SERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "ip" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminLoginFailure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminLoginGuardEvent" (
    "id" SERIAL NOT NULL,
    "type" TEXT NOT NULL,
    "ip" TEXT,
    "user_agent" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminLoginGuardEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatHold" (
    "id" SERIAL NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "session_id" INTEGER NOT NULL,
    "seat_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pax" INTEGER NOT NULL,
    "hold_until" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_at" TIMESTAMP(3),

    CONSTRAINT "SeatHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CronRun" (
    "id" SERIAL NOT NULL,
    "job" TEXT NOT NULL,
    "run_key" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'running',
    "result_json" JSONB,
    "host" TEXT,

    CONSTRAINT "CronRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineConversation" (
    "id" SERIAL NOT NULL,
    "line_user_id" TEXT NOT NULL,
    "user_id" INTEGER,
    "display_name" TEXT,
    "picture_url" TEXT,
    "is_following" BOOLEAN NOT NULL DEFAULT true,
    "last_message_at" TIMESTAMP(3),
    "last_message_preview" TEXT,
    "unread_count" INTEGER NOT NULL DEFAULT 0,
    "last_reply_token" TEXT,
    "last_reply_token_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LineConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineMessageLog" (
    "id" SERIAL NOT NULL,
    "conversation_id" INTEGER,
    "line_user_id" TEXT NOT NULL,
    "user_id" INTEGER,
    "direction" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "message_type" TEXT NOT NULL,
    "title" TEXT,
    "content" TEXT,
    "status" TEXT NOT NULL,
    "delivery_mode" TEXT,
    "error_message" TEXT,
    "line_message_id" TEXT,
    "media_path" TEXT,
    "media_mime" TEXT,
    "media_size" INTEGER,
    "media_purged_at" TIMESTAMP(3),
    "public_token" TEXT,
    "payload_summary_json" JSONB,
    "booking_ref" TEXT,
    "staff_id" INTEGER,
    "staff_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LineMessageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineAsset" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'general',
    "public_token" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LineAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineMessageTemplate" (
    "id" SERIAL NOT NULL,
    "template_key" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "title" TEXT,
    "subtitle" TEXT,
    "body_text" TEXT,
    "tag_text" TEXT,
    "button_label" TEXT,
    "hero_asset_id" INTEGER,
    "style_json" JSONB,
    "extra_bubbles_json" JSONB,
    "quick_replies_json" JSONB,
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LineMessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineQuickReply" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "shortcut" TEXT,
    "category" TEXT NOT NULL DEFAULT 'general',
    "reply_mode" TEXT NOT NULL DEFAULT 'messages',
    "messages_json" JSONB NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LineQuickReply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IroningMethodOption" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "extra_price" INTEGER NOT NULL DEFAULT 0,
    "is_popular" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sample_photo_path" TEXT,
    "sample_photo_mime" TEXT,
    "sample_photo_size" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IroningMethodOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SelfServiceWork" (
    "id" SERIAL NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "user_id" INTEGER,
    "session_date" DATE NOT NULL,
    "work_type" TEXT NOT NULL,
    "iron_method_id" INTEGER,
    "iron_method_name_snapshot" TEXT,
    "iron_extra_price_snapshot" INTEGER NOT NULL DEFAULT 0,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "assigned_seats_snapshot" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "note" TEXT,
    "photo_path" TEXT,
    "photo_mime" TEXT,
    "photo_size" INTEGER,
    "photo_purged_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'pending',
    "staff_note" TEXT,
    "handled_by" TEXT,
    "handled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SelfServiceWork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineAutoReplyRule" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "trigger_type" TEXT NOT NULL DEFAULT 'keyword',
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "match_mode" TEXT NOT NULL DEFAULT 'contains',
    "postback_key" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "mark_unread" BOOLEAN NOT NULL DEFAULT false,
    "bubbles_json" JSONB NOT NULL,
    "quick_replies_json" JSONB,
    "hit_count" INTEGER NOT NULL DEFAULT 0,
    "last_hit_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LineAutoReplyRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_line_user_id_key" ON "User"("line_user_id");

-- CreateIndex
CREATE INDEX "MemberBindRequest_status_idx" ON "MemberBindRequest"("status");

-- CreateIndex
CREATE INDEX "MemberBindRequest_new_user_id_idx" ON "MemberBindRequest"("new_user_id");

-- CreateIndex
CREATE INDEX "MemberBindRequest_manual_user_id_idx" ON "MemberBindRequest"("manual_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "MemberBindRequest_new_user_id_manual_user_id_key" ON "MemberBindRequest"("new_user_id", "manual_user_id");

-- CreateIndex
CREATE INDEX "UserLoginLog_user_id_created_at_idx" ON "UserLoginLog"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "UserLoginLog_created_at_idx" ON "UserLoginLog"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "Session_session_date_start_time_key" ON "Session"("session_date", "start_time");

-- CreateIndex
CREATE UNIQUE INDEX "DailySetting_date_key" ON "DailySetting"("date");

-- CreateIndex
CREATE INDEX "PricePeriod_is_active_start_date_end_date_idx" ON "PricePeriod"("is_active", "start_date", "end_date");

-- CreateIndex
CREATE UNIQUE INDEX "BannedIP_ip_key" ON "BannedIP"("ip");

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_password_key" ON "AdminUser"("password");

-- CreateIndex
CREATE INDEX "BookingEquipment_booking_ref_idx" ON "BookingEquipment"("booking_ref");

-- CreateIndex
CREATE INDEX "BookingEquipment_unit_group_idx" ON "BookingEquipment"("unit_group");

-- CreateIndex
CREATE INDEX "BoardPause_unit_group_idx" ON "BoardPause"("unit_group");

-- CreateIndex
CREATE UNIQUE INDEX "PromoCode_code_key" ON "PromoCode"("code");

-- CreateIndex
CREATE INDEX "PromoRedemption_promo_id_user_id_status_idx" ON "PromoRedemption"("promo_id", "user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PromoRedemption_promo_id_booking_ref_key" ON "PromoRedemption"("promo_id", "booking_ref");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentMethodConfig_code_key" ON "PaymentMethodConfig"("code");

-- CreateIndex
CREATE UNIQUE INDEX "OneTimeAccountPool_account_number_key" ON "OneTimeAccountPool"("account_number");

-- CreateIndex
CREATE UNIQUE INDEX "Product_code_key" ON "Product"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ProductOrder_order_ref_key" ON "ProductOrder"("order_ref");

-- CreateIndex
CREATE UNIQUE INDEX "PassPlan_code_key" ON "PassPlan"("code");

-- CreateIndex
CREATE UNIQUE INDEX "UserPass_pass_code_key" ON "UserPass"("pass_code");

-- CreateIndex
CREATE INDEX "SeatLayout_status_effective_from_idx" ON "SeatLayout"("status", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "Seat_layout_id_code_key" ON "Seat"("layout_id", "code");

-- CreateIndex
CREATE INDEX "BookingPerson_booking_ref_idx" ON "BookingPerson"("booking_ref");

-- CreateIndex
CREATE UNIQUE INDEX "BookingPerson_booking_ref_person_no_key" ON "BookingPerson"("booking_ref", "person_no");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_payment_no_key" ON "Payment"("payment_no");

-- CreateIndex
CREATE INDEX "Payment_booking_ref_idx" ON "Payment"("booking_ref");

-- CreateIndex
CREATE INDEX "Payment_created_at_idx" ON "Payment"("created_at");

-- CreateIndex
CREATE INDEX "Payment_batch_no_idx" ON "Payment"("batch_no");

-- CreateIndex
CREATE INDEX "Payment_client_batch_id_idx" ON "Payment"("client_batch_id");

-- CreateIndex
CREATE INDEX "Payment_source_created_at_idx" ON "Payment"("source", "created_at");

-- CreateIndex
CREATE INDEX "AccountingEvent_created_at_idx" ON "AccountingEvent"("created_at");

-- CreateIndex
CREATE INDEX "AccountingEvent_booking_ref_idx" ON "AccountingEvent"("booking_ref");

-- CreateIndex
CREATE INDEX "AccountingEvent_category_created_at_idx" ON "AccountingEvent"("category", "created_at");

-- CreateIndex
CREATE INDEX "AccountingEvent_target_type_target_ref_idx" ON "AccountingEvent"("target_type", "target_ref");

-- CreateIndex
CREATE UNIQUE INDEX "PrintJob_job_no_key" ON "PrintJob"("job_no");

-- CreateIndex
CREATE INDEX "PrintJob_status_created_at_idx" ON "PrintJob"("status", "created_at");

-- CreateIndex
CREATE INDEX "PrintJob_booking_ref_idx" ON "PrintJob"("booking_ref");

-- CreateIndex
CREATE UNIQUE INDEX "DailyCounter_date_key_key" ON "DailyCounter"("date", "key");

-- CreateIndex
CREATE UNIQUE INDEX "SelfGuideAsset_slot_key_key" ON "SelfGuideAsset"("slot_key");

-- CreateIndex
CREATE UNIQUE INDEX "BookingPrepay_booking_ref_key" ON "BookingPrepay"("booking_ref");

-- CreateIndex
CREATE INDEX "BookingPrepay_user_id_status_idx" ON "BookingPrepay"("user_id", "status");

-- CreateIndex
CREATE INDEX "BookingPrepay_status_deadline_at_idx" ON "BookingPrepay"("status", "deadline_at");

-- CreateIndex
CREATE INDEX "KioskDevice_is_active_idx" ON "KioskDevice"("is_active");

-- CreateIndex
CREATE INDEX "KioskAccessLog_at_idx" ON "KioskAccessLog"("at");

-- CreateIndex
CREATE INDEX "KioskAccessLog_booking_ref_idx" ON "KioskAccessLog"("booking_ref");

-- CreateIndex
CREATE UNIQUE INDEX "KioskAccessLog_device_id_event_id_key" ON "KioskAccessLog"("device_id", "event_id");

-- CreateIndex
CREATE INDEX "DisplaySlide_set_enabled_sort_order_idx" ON "DisplaySlide"("set", "enabled", "sort_order");

-- CreateIndex
CREATE INDEX "AdminLoginFailure_kind_created_at_idx" ON "AdminLoginFailure"("kind", "created_at");

-- CreateIndex
CREATE INDEX "AdminLoginGuardEvent_created_at_idx" ON "AdminLoginGuardEvent"("created_at");

-- CreateIndex
CREATE INDEX "SeatHold_session_id_status_idx" ON "SeatHold"("session_id", "status");

-- CreateIndex
CREATE INDEX "SeatHold_booking_ref_idx" ON "SeatHold"("booking_ref");

-- CreateIndex
CREATE UNIQUE INDEX "CronRun_job_run_key_key" ON "CronRun"("job", "run_key");

-- CreateIndex
CREATE UNIQUE INDEX "LineConversation_line_user_id_key" ON "LineConversation"("line_user_id");

-- CreateIndex
CREATE INDEX "LineConversation_user_id_idx" ON "LineConversation"("user_id");

-- CreateIndex
CREATE INDEX "LineConversation_last_message_at_idx" ON "LineConversation"("last_message_at");

-- CreateIndex
CREATE INDEX "LineConversation_unread_count_idx" ON "LineConversation"("unread_count");

-- CreateIndex
CREATE UNIQUE INDEX "LineMessageLog_line_message_id_key" ON "LineMessageLog"("line_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "LineMessageLog_public_token_key" ON "LineMessageLog"("public_token");

-- CreateIndex
CREATE INDEX "LineMessageLog_conversation_id_created_at_idx" ON "LineMessageLog"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "LineMessageLog_line_user_id_created_at_idx" ON "LineMessageLog"("line_user_id", "created_at");

-- CreateIndex
CREATE INDEX "LineMessageLog_user_id_created_at_idx" ON "LineMessageLog"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "LineMessageLog_direction_created_at_idx" ON "LineMessageLog"("direction", "created_at");

-- CreateIndex
CREATE INDEX "LineMessageLog_event_type_created_at_idx" ON "LineMessageLog"("event_type", "created_at");

-- CreateIndex
CREATE INDEX "LineMessageLog_status_created_at_idx" ON "LineMessageLog"("status", "created_at");

-- CreateIndex
CREATE INDEX "LineMessageLog_media_purged_at_created_at_idx" ON "LineMessageLog"("media_purged_at", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "LineAsset_public_token_key" ON "LineAsset"("public_token");

-- CreateIndex
CREATE INDEX "LineAsset_category_created_at_idx" ON "LineAsset"("category", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "LineMessageTemplate_template_key_key" ON "LineMessageTemplate"("template_key");

-- CreateIndex
CREATE INDEX "LineQuickReply_is_active_sort_order_idx" ON "LineQuickReply"("is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "IroningMethodOption_code_key" ON "IroningMethodOption"("code");

-- CreateIndex
CREATE INDEX "IroningMethodOption_is_active_sort_order_idx" ON "IroningMethodOption"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "SelfServiceWork_session_date_work_type_status_idx" ON "SelfServiceWork"("session_date", "work_type", "status");

-- CreateIndex
CREATE INDEX "SelfServiceWork_booking_ref_idx" ON "SelfServiceWork"("booking_ref");

-- CreateIndex
CREATE INDEX "LineAutoReplyRule_trigger_type_is_active_priority_idx" ON "LineAutoReplyRule"("trigger_type", "is_active", "priority");

-- AddForeignKey
ALTER TABLE "MemberBindRequest" ADD CONSTRAINT "MemberBindRequest_new_user_id_fkey" FOREIGN KEY ("new_user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberBindRequest" ADD CONSTRAINT "MemberBindRequest_manual_user_id_fkey" FOREIGN KEY ("manual_user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserLoginLog" ADD CONSTRAINT "UserLoginLog_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "Session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingEquipment" ADD CONSTRAINT "BookingEquipment_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "EquipmentConfig"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductOrder" ADD CONSTRAINT "ProductOrder_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductOrderItem" ADD CONSTRAINT "ProductOrderItem_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "ProductOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductOrderItem" ADD CONSTRAINT "ProductOrderItem_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPass" ADD CONSTRAINT "UserPass_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPass" ADD CONSTRAINT "UserPass_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "PassPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatZone" ADD CONSTRAINT "SeatZone_layout_id_fkey" FOREIGN KEY ("layout_id") REFERENCES "SeatLayout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatTable" ADD CONSTRAINT "SeatTable_layout_id_fkey" FOREIGN KEY ("layout_id") REFERENCES "SeatLayout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatTable" ADD CONSTRAINT "SeatTable_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "SeatZone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Seat" ADD CONSTRAINT "Seat_layout_id_fkey" FOREIGN KEY ("layout_id") REFERENCES "SeatLayout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Seat" ADD CONSTRAINT "Seat_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "SeatTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Seat" ADD CONSTRAINT "Seat_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "SeatZone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimerPause" ADD CONSTRAINT "TimerPause_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "BookingPerson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineMessageLog" ADD CONSTRAINT "LineMessageLog_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "LineConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
