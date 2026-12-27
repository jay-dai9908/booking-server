# Workspace Rules

> 本檔同時給 Claude Code（經根目錄 `CLAUDE.md` 的 `@AGENTS.md` 匯入）與 Antigravity 等 AI 工具讀取。

- Mem0 user_id: `proj-web-booking-system`
- Mem0 topics（統一白名單 22 項）: `product-decisions`, `kiosk-protocol-v1`, `kiosk-api-contract`, `kiosk-handoff`, `kiosk-floor-firmware`, `governance`, `self-service-impl`, `kiosk-server-impl`, `display-impl`, `line-hub`, `booking-flow`, `seat-allocator`, `billing-engine`, `floor-checkout-impl`, `shop-closing-print`, `auth-api`, `frontend-conventions`, `database`, `dev-deploy`, `infra-pitfalls`, `windows-test-infra`, `kiosk-firmware-local`
- Environment Preference: The user is currently developing locally. All instructions, commands, and troubleshooting should default to the local Windows environment (e.g., `npm run dev`, `localhost:5173`, local Docker PostgreSQL) unless the user explicitly requests cloud/VM operations.
- Cloud/VM Deployment Path: The repository folder on the user's remote VM is `~/web-booking-system` (NEVER use `~/booking-server`). When providing VM deployment commands, always use the three-step deploy:
  `cd ~/web-booking-system && git pull origin main && cd backend && npm run db:generate && npm run db:migrate && cd ../frontend && npm run build && cd .. && pm2 restart all` (or just `git pull origin main && cd backend && npm run db:generate && npm run db:migrate && cd ../frontend && npm run build && cd .. && pm2 restart all` when already inside the directory).
- 啟動與測試環境變數：`COOKIE_SECURE` 可設 `true` / `false` / `auto`（或留空）。未設或 `auto` 時依 `req.secure` 決定 cookie 是否帶 `Secure`；正式站若仍走純 HTTP 請維持不設（或 `false`），切勿設成 `true` 以免顧客 cookie 被瀏覽器丟棄。
- 改動計費、排位、帳務或報到機相關程式前，先查 Mem0 的 `product-decisions`；Mem0 查詢一律帶 `filters: {"AND": [{"user_id": "proj-web-booking-system"}]}`，寫入一律帶頂層 `user_id: "proj-web-booking-system"`、`infer: false` 與統一 3 欄 `metadata: {"topic", "module", "type"}`，並遵守 `.agent/rules/memory-gatekeeper.md` 的 Default-No-Write 門禁與 `C:\Antigravity\Booking-Master\MEM0_SLOT_INDEX.md`（≤ 80 槽原地更新、禁寫輪次結案流水帳）；嚴禁寫入密碼、金鑰、Token、正式站 IP 或顧客個資。

## 專案一句話

手作拼豆店「拾光製所」的線上預約＋門市營運系統：顧客用 LINE 登入預約時段與座位、租智能拼豆板、買商品；店員在後台做現場帶位、計時、結帳收款、出單（商米印表機）、對帳與交班，並整合 ESP32-P4 報到機與店內顯示屏。

## 目錄索引

| 路徑 | 職責 | 入口 |
| :--- | :--- | :--- |
| `backend/` | Express API（ESM）+ Prisma + PostgreSQL | `src/server.js` |
| `backend/src/routes/` | 17 組 API 路由，掛在 `/api/*` | 見 `src/server.js` |
| `backend/src/controllers/` | 各路由業務邏輯（預約、現場、座位版面、帳務、商城、卡券、報到機、顯示屏…） | `reservationController.js`、`floorController.js`、`shopController.js` |
| `backend/src/services/` | `billing/`、`booking/`、`floor/`、`kiosk/`、`print/`、`seating/`、`selfService/`、`shop/` 等領域服務 | — |
| `backend/src/db/` | 啟動期守護 `ensureSchema.js`（Trigger 與 `GlobalSetting` 預設列）與不可竄改 trigger `accountingGuard.js` | `ensureSchema.js` |
| `backend/src/middlewares/` | JWT 驗證、權限群組、限流、列印站與報到機驗證 | `authMiddleware.js` |
| `backend/src/cronJobs.js` | 排程：00:00 標記未到、每小時清逾期商城預購、23:59 固化當日價格 | — |
| `backend/prisma/schema.prisma` | 資料模型與版本化 `migrations/`（使用 Prisma Migrate） | — |
| `backend/prisma/sql/` | `AccountingEvent` append-only trigger SQL | `accounting_event_guard.sql` |
| `backend/scripts/` | 測試執行器、測試 DB trigger 安裝、資料回填與帳務診斷腳本 | `run-tests.mjs` |
| `backend/test/` | 後端單元／整合測試（`node:test`，須連接專用 `_test` 資料庫） | — |
| `frontend/` | React 18 + Vite 4 + Tailwind 3 | `src/main.jsx`、`src/App.jsx` |
| `frontend/src/pages/Customer/` | 顧客端：首頁、預覽、預約、紀錄、商城、註冊 | — |
| `frontend/src/pages/Admin/` | 後台：今日帶位、座位設定、預約、帳務、商城、商米、設定… | — |
| `frontend/src/components/admin/` | 後台元件：現場平面圖 `floor/`、結帳工作台 `checkout/` | — |
| `frontend/tests/` | Playwright 腳本（`*.spec.js`）與前端單元測試（`*.test.mjs`） | — |
| `frontend/scripts/` | secrets／PII 掃描腳本 | `check-secrets.mjs` |
| `shared/` | 前後端共用純函式與 `shared/__tests__/`（帳單、時間、排位、日別、收據、權益） | `billing.js`、`time.js` |
| `docs/` | 報到機與商米 POS 介面規格文件（實作與協定未定案勿擅改） | `kiosk-protocol-v1.md`、`sunmi_pos_api_guide.md` |

## 啟動與測試

本機開發（預設 Windows + 本機 Docker PostgreSQL）：

```bash
cd backend && npm install && npx prisma generate && npm run dev
```

```bash
cd frontend && npm install && npm run dev
```

- 前端 Vite 預設跑 `localhost:5173`。`backend/.env` 需設定 `DATABASE_URL`、`JWT_SECRET`（>= 32 字元，否則拒絕啟動）、`ADMIN_PASSWORD`、`FRONTEND_URL` 與 LINE 相關變數；`COOKIE_SECURE` 在純 HTTP 環境請維持不設或 `false`。
- 變更 `backend/prisma/schema.prisma` 後改用 Prisma Migrate（建立 migration 檔並執行 `cd backend && npm run db:generate && npm run db:migrate`），不再於 `backend/src/db/ensureSchema.js` 雙軌手寫業務表 DDL。

測試（全部須在**專用測試資料庫**上執行，資料庫名稱須以 `_test` 結尾）：

```bash
node backend/scripts/apply_test_db_trigger.js
```

```bash
cd backend && NODE_ENV=test npm test
```

```bash
node --test shared/__tests__/*.test.js
```

```bash
node --test frontend/tests/*.test.mjs
```

```bash
cd frontend && npm run lint && npm run test:all
```

- 執行時建議固定 `TZ=Asia/Taipei`（後端 `npm test` 預設帶入 `Asia/Taipei`）；涉及跨時區驗證請另加 `TZ=UTC` 覆測。
- `cd frontend && npm run test:all` 需前後端服務皆在執行；不要在正式機執行測試。

## 部署（GCP VM + pm2）

VM 專案目錄固定為 `~/web-booking-system`（勿用 `~/booking-server`），採用三段式部署：

1. `cd backend && npm run db:generate && npm run db:migrate`
2. `cd frontend && npm run build`（純前端建置，含 `npm run lint` 與 `vite build`，不接觸資料庫）
3. `pm2 restart all`

```bash
cd ~/web-booking-system && git pull origin main && cd backend && npm run db:generate && npm run db:migrate && cd ../frontend && npm run build && cd .. && pm2 restart all
```

- `frontend` 的 `npm run build` 已與資料庫推送解耦，僅執行 `npm run lint`（含 `check-secrets.mjs`）與 `vite build`，不再呼叫 `prisma` 也不再需要 `SKIP_DB_PUSH=1`。
- 後端啟動時 `ensureDatabaseSchema()`（`backend/src/db/ensureSchema.js`）僅冪等安裝 `trg_accounting_event_guard` trigger 與補建 `GlobalSetting(id=1)` 預設列（絕不覆寫既有設定或清空 `BannedIP`），並在日誌輸出 `[Schema Check] AccountingEvent guard installed`。

## 協作慣例

- 回覆使用繁體中文。
- 只有被明確要求時才 commit／push，也不要主動開 PR；修改後若未納入版控，不得宣稱已合併。
- 嚴禁在程式碼、測試或提交訊息寫入密碼、私密金鑰、真實帳號／個資或個人本機絕對路徑（`check-secrets.mjs` 會攔截）。

## 程式碼規模與漸進式 TypeScript 開發紀律

1. **新前端檔一律 `.ts`／`.tsx`**：所有新抽出或新建元件、Hook 與 API Client 須具明確 Props／型別介面（嚴禁 `as any`、`: any`、`as unknown as`、`@ts-ignore`、`@ts-expect-error`、`@ts-nocheck`、`eslint-disable`）；API 請求統一經 `frontend/src/api/*.ts` 並重用 `@shared/types/*.d.ts`。
2. **新後端 Service 一律 `// @ts-check`＋JSDoc**：維持 Node ESM 零編譯直接執行（嚴禁引入 `dist/` 編譯輸出），既有 controller／util 入口須完整保留 named exports 門面相容。
3. **單檔硬上限 500 行**：由 `frontend/scripts/check-file-size.mjs`（串接於 `frontend` 的 `npm run lint` 與 `npm run build`）把關；`frontend/scripts/file-size-baseline.json` 僅准縮減或移出、嚴禁膨脹。
4. **提交／發版前必跑驗證**：`shared` / `backend` / `frontend` 三處 `npm run typecheck` 與 `frontend npm run build` 必須全部 Exit Code 0。


