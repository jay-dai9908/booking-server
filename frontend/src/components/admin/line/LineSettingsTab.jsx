import React from 'react';
import { Copy, Check, Trash2, Save, ShieldCheck, Globe } from 'lucide-react';
import StaffAccountsCard from '../StaffAccountsCard';
import { formatTaipeiDateTime } from './lineImageHelper';

export default function LineSettingsTab({
  overview,
  canSettings,
  settingsForm,
  setSettingsForm,
  savingSettings,
  purgingMedia,
  copiedWebhook,
  settingsFeedback,
  onCopyWebhook,
  onSaveSettings,
  onPurgeMedia,
  onGoToTemplates
}) {
  return (
    <div role="tabpanel" data-testid="line-panel-settings" className="space-y-5">
      {settingsFeedback && (
        <div
          data-testid="line-settings-feedback"
          className={`rounded-xl px-4 py-3 text-sm border ${
            settingsFeedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-[#E6F4EA] border-[#B7DFC5] text-[#085E2B]'
          }`}
        >
          {settingsFeedback.text}
        </div>
      )}

      <div className="rounded-2xl border border-[#E5DDD4] bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFE7DE]">
          <div>
            <h2 className="text-base font-bold text-[#3E332B]">LINE Messaging API 連線與自動化</h2>
            <p className="text-xs text-[#7D7066] mt-0.5">
              Token 與 Channel Secret 僅於輸入新值時更新，既有金鑰僅顯示末 4 碼遮罩。
            </p>
          </div>
          {overview?.line_last_webhook_at && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-[#E6F4EA] text-[#085E2B] font-medium">
              最近收到 Webhook：{formatTaipeiDateTime(overview.line_last_webhook_at)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#5C493D] mb-1">
              Channel Access Token（長效憑證）
            </label>
            <input
              type="text"
              value={settingsForm.line_messaging_token}
              onChange={(e) => setSettingsForm((p) => ({ ...p, line_messaging_token: e.target.value }))}
              disabled={!canSettings}
              data-testid="line-token-input"
              placeholder={overview?.line_messaging_token_masked || '輸入新的 Channel Access Token'}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] focus:outline-none focus:border-[#8B5B43] disabled:bg-[#F7F1E8]"
            />
            <div className="text-[11px] text-[#8E8075] mt-1">
              目前狀態：{overview?.has_token ? `已設定（${overview.line_messaging_token_masked}）` : '尚未設定'}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5C493D] mb-1">
              Messaging Channel Secret（Webhook 驗簽金鑰）
            </label>
            <input
              type="text"
              value={settingsForm.line_channel_secret}
              onChange={(e) => setSettingsForm((p) => ({ ...p, line_channel_secret: e.target.value }))}
              disabled={!canSettings}
              data-testid="line-secret-input"
              placeholder={overview?.line_channel_secret_masked || '輸入新的 Channel Secret'}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] focus:outline-none focus:border-[#8B5B43] disabled:bg-[#F7F1E8]"
            />
            <div className="text-[11px] text-[#8E8075] mt-1">
              目前狀態：{overview?.has_channel_secret ? `已設定（${overview.line_channel_secret_masked}）` : '尚未設定（未設定將無法驗簽 Webhook）'}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#FDFBF7] border border-[#E5DDD4] p-3.5 space-y-2">
          <div className="text-xs font-semibold text-[#5C493D]">LINE Webhook URL（請貼至 LINE Developers Console）</div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-white border border-[#E5DDD4] text-[#3E332B] break-all">
              {overview?.webhook_url || '/api/line/webhook'}
            </code>
            <button
              type="button"
              onClick={onCopyWebhook}
              data-testid="line-copy-webhook-btn"
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-[#8B5B43] text-[#8B5B43] hover:bg-[#F7F1E8] inline-flex items-center gap-1.5"
            >
              {copiedWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedWebhook ? '已複製' : '複製網址'}</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[#7D7066]">
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>
              公開圖片 HTTPS 網域：
              {overview?.public_https_origin ? (
                <strong className="text-[#085E2B] ml-1">{overview.public_https_origin}</strong>
              ) : (
                <span className="text-[#B45309] ml-1">未偵測到 HTTPS（發送圖片需於主機設定 PUBLIC_SITE_URL）</span>
              )}
            </span>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-[#EFE7DE]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#3E332B]">通知與排除策略</h3>
            {onGoToTemplates && (
              <button
                type="button"
                onClick={onGoToTemplates}
                className="text-xs text-[#8B5B43] hover:underline font-medium"
              >
                前往「通知範本與提醒」管理 12 組卡片與 24 小時前提醒
              </button>
            )}
          </div>

          <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-[#EFE7DE] hover:bg-[#FDFBF7] cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[#3E332B]">一般預約成立時自動推播確認卡片</div>
              <div className="text-xs text-[#7D7066]">與範本「預約確認通知」啟用狀態連動。</div>
            </div>
            <input
              type="checkbox"
              checked={settingsForm.line_auto_notify_booking}
              onChange={(e) => setSettingsForm((p) => ({ ...p, line_auto_notify_booking: e.target.checked }))}
              disabled={!canSettings}
              data-testid="line-toggle-auto-booking"
              className="mt-1 h-4 w-4 accent-[#8B5B43]"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-[#EFE7DE] hover:bg-[#FDFBF7] cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[#3E332B]">預約取消時自動通知顧客</div>
              <div className="text-xs text-[#7D7066]">與範本「預約取消通知」啟用狀態連動。</div>
            </div>
            <input
              type="checkbox"
              checked={settingsForm.line_auto_notify_cancel}
              onChange={(e) => setSettingsForm((p) => ({ ...p, line_auto_notify_cancel: e.target.checked }))}
              disabled={!canSettings}
              data-testid="line-toggle-auto-cancel"
              className="mt-1 h-4 w-4 accent-[#8B5B43]"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-[#EFE7DE] hover:bg-[#FDFBF7] cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[#3E332B] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#8B5B43]" />
                <span>員工／測試帳號免收系統自動通知</span>
              </div>
              <div className="text-xs text-[#7D7066]">
                啟用後，標記為員工帳號的顧客進行佔位或測試預約時，不發送自動推播以節省額度（後台手動回覆與範本測試不在此限）。
              </div>
            </div>
            <input
              type="checkbox"
              checked={settingsForm.line_skip_staff_auto_notify}
              onChange={(e) => setSettingsForm((p) => ({ ...p, line_skip_staff_auto_notify: e.target.checked }))}
              disabled={!canSettings}
              data-testid="line-toggle-skip-staff"
              className="mt-1 h-4 w-4 accent-[#8B5B43]"
            />
          </label>
        </div>

        <div className="pt-2 border-t border-[#EFE7DE] flex flex-wrap items-end justify-between gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#5C493D] mb-1">
              收件匣臨時圖片保存天數（1～365 天，不影響公開素材圖庫）
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={365}
                value={settingsForm.line_media_retention_days}
                onChange={(e) => setSettingsForm((p) => ({ ...p, line_media_retention_days: e.target.value }))}
                disabled={!canSettings}
                data-testid="line-retention-days-input"
                className="w-28 px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] focus:outline-none focus:border-[#8B5B43]"
              />
              <span className="text-xs text-[#7D7066]">
                目前暫存圖片：{overview?.media_stats?.count ?? 0} 張（{overview?.media_stats?.total_mb ?? 0} MB）
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPurgeMedia}
              disabled={!canSettings || purgingMedia}
              data-testid="line-purge-media-btn"
              className="px-3.5 py-2 text-sm rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>{purgingMedia ? '清理中...' : '立即清理過期圖片'}</span>
            </button>

            <button
              type="button"
              onClick={onSaveSettings}
              disabled={!canSettings || savingSettings}
              data-testid="line-save-settings-btn"
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#8B5B43] text-white hover:bg-[#744A35] disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{savingSettings ? '儲存中...' : '儲存設定'}</span>
            </button>
          </div>
        </div>
      </div>

      <StaffAccountsCard />
    </div>
  );
}
