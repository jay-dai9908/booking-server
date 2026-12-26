/**
 * PM2 正式站進程設定（路徑：~/web-booking-system）
 *
 * 為何明確鎖定單進程 fork 模式（instances: 1）：
 * 1. backend/src/middlewares/rateLimiter.js 採用零資料庫負擔的記憶體滑動視窗，
 *    在單進程模式下限流計數精準一致；若日後升級多進程（cluster）須先改用共用儲存或於 Nginx 層統一限流。
 * 2. 報到機防重放（kiosk_seen_rids UNLOGGED TABLE）與顯示屏廣播（displayBus PG LISTEN/NOTIFY）
 *    已改用 PostgreSQL 原生狀態共享，可安全支援 PM2 重啟與未來橫向擴展。
 * 3. COOKIE_SECURE 刻意不在此寫死為 true；純 HTTP 過渡期請維持不設或 false，避免顧客遺失登入 cookie。
 *    所有密碼、金鑰與 Token 一律由 backend/.env 提供，嚴禁寫入此設定檔。
 */
module.exports = {
  apps: [
    {
      name: 'booking-backend',
      cwd: './backend',
      script: 'src/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        TZ: 'Asia/Taipei'
      }
    }
  ]
};
