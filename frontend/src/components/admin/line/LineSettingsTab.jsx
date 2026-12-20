import React from 'react';
import {
  Copy,
  Check,
  Trash2,
  Save,
  ShieldCheck,
  Globe,
  Power,
  Palette,
  RotateCcw
} from 'lucide-react';
import StaffAccountsCard from '../StaffAccountsCard';
import { formatTaipeiDateTime } from './lineImageHelper';
import LineFlexPreview, {
  DEFAULT_CARD_THEME,
  CARD_THEME_PRESETS,
  CARD_COLOR_FIELDS_META,
  HEX_COLOR_RE
} from './LineFlexPreview';

export default function LineSettingsTab({
  overview,
  canSettings,
  settingsForm,
  setSettingsForm,
  themeDraft,
  setThemeDraft,
  savingTheme,
  savingSettings,
  purgingMedia,
  copiedWebhook,
  settingsFeedback,
  onCopyWebhook,
  onSaveSettings,
  onToggleAutomation,
  onSaveCardTheme,
  onPurgeMedia,
  onGoToTemplates
}) {
  const currentTheme = {
    ...DEFAULT_CARD_THEME,
    ...(overview?.line_card_theme || {}),
    ...(themeDraft || {})
  };

  const updateThemeField = (key, value) => {
    setThemeDraft((prev) => ({
      ...DEFAULT_CARD_THEME,
      ...(overview?.line_card_theme || {}),
      ...(prev || {}),
      [key]: value
    }));
  };

  const applyPreset = (presetTheme) => {
    setThemeDraft({ ...DEFAULT_CARD_THEME, ...presetTheme });
  };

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

      {/* Master Automation Switches Control Center */}
      <div
        data-testid="line-master-switches-card"
        className="rounded-2xl border border-[#E5DDD4] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFE7DE]">
          <div>
            <h2 className="text-base font-bold text-[#3E332B] flex items-center gap-2">
              <Power className="w-4 h-4 text-[#8B5B43]" />
              <span>LINE 自動化總開關控制中心</span>
            </h2>
            <p className="text-xs text-[#7D7066] mt-0.5">
              可一鍵暫停全站自動化功能或分層控制推播／自動回覆／Postback；店員收件匣手動回覆、範本測試與報到機警示均不受影響。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full bg-[#FDFBF7] border border-[#E5DDD4] text-[#5C493D] font-semibold">
              通知範本 {overview?.active_templates_count ?? 0} / {overview?.total_templates_count ?? 12} 啟用
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#FDFBF7] border border-[#E5DDD4] text-[#5C493D] font-semibold">
              自動回覆 {overview?.active_auto_replies_count ?? overview?.auto_reply_active_count ?? 0} 條啟用
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#FDFBF7] border border-[#E5DDD4] text-[#5C493D] font-semibold">
              快捷回覆 {overview?.active_quick_replies_count ?? 0} 則啟用
            </span>
          </div>
        </div>

        <label className="flex items-start justify-between gap-3 p-4 rounded-xl border-2 border-[#8B5B43]/30 bg-[#FDFBF7] cursor-pointer">
          <div>
            <div className="text-sm font-bold text-[#3E332B]">全站 LINE 自動化總開關</div>
            <div className="text-xs text-[#7D7066] mt-0.5">
              關閉時立即暫停全部自動推播、預約前 24 小時提醒、關鍵字／迎賓回覆與卡片 Postback 動態查詢。
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(settingsForm.line_automation_master_enabled)}
            disabled={!canSettings}
            onChange={(e) => onToggleAutomation('line_automation_master_enabled', e.target.checked)}
            data-testid="line-toggle-master"
            className="mt-1 h-5 w-5 accent-[#8B5B43]"
          />
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[#EFE7DE] hover:bg-[#FDFBF7] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#3E332B]">系統自動推播</div>
              <div className="text-[11px] text-[#7D7066] mt-0.5">
                控制預約確認／取消、半自助對帳／報到進門、24h 提醒與商城到貨推播。
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(settingsForm.line_auto_push_enabled)}
              disabled={!canSettings}
              onChange={(e) => onToggleAutomation('line_auto_push_enabled', e.target.checked)}
              data-testid="line-toggle-auto-push"
              className="mt-1 h-4 w-4 accent-[#8B5B43]"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[#EFE7DE] hover:bg-[#FDFBF7] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#3E332B]">關鍵字與迎賓自動回覆</div>
              <div className="text-[11px] text-[#7D7066] mt-0.5">
                關閉後顧客傳訊與加入好友將直接進入未讀收件匣並保留 replyToken。
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(settingsForm.line_auto_reply_enabled)}
              disabled={!canSettings}
              onChange={(e) => onToggleAutomation('line_auto_reply_enabled', e.target.checked)}
              data-testid="line-toggle-auto-reply"
              className="mt-1 h-4 w-4 accent-[#8B5B43]"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[#EFE7DE] hover:bg-[#FDFBF7] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#3E332B]">互動按鈕（Postback）查詢</div>
              <div className="text-[11px] text-[#7D7066] mt-0.5">
                控制「查詢我的預約」「今日價目」「半自助說明」等即時免費 Reply 查詢。
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(settingsForm.line_postback_enabled)}
              disabled={!canSettings}
              onChange={(e) => onToggleAutomation('line_postback_enabled', e.target.checked)}
              data-testid="line-toggle-postback"
              className="mt-1 h-4 w-4 accent-[#8B5B43]"
            />
          </label>
        </div>
      </div>

      {/* Global LINE Flex Card Theme & Style Editor */}
      <div
        data-testid="line-card-theme-editor"
        className="rounded-2xl border border-[#E5DDD4] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFE7DE]">
          <div>
            <h2 className="text-base font-bold text-[#3E332B] flex items-center gap-2">
              <Palette className="w-4 h-4 text-[#8B5B43]" />
              <span>全站預設卡片樣式與配色微調</span>
            </h2>
            <p className="text-xs text-[#7D7066] mt-0.5">
              設定所有 LINE 品牌 Flex 卡片的預設配色、品牌頂標字與尺寸；個別通知範本／快捷回覆／自動回覆亦可單獨覆寫。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canSettings || savingTheme}
              onClick={() => {
                setThemeDraft({ ...DEFAULT_CARD_THEME });
                onSaveCardTheme(null);
              }}
              data-testid="line-theme-reset-btn"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-50 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>恢復原廠暖咖</span>
            </button>
            <button
              type="button"
              disabled={!canSettings || savingTheme}
              onClick={() => onSaveCardTheme(currentTheme)}
              data-testid="line-theme-save-btn"
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#8B5B43] text-white hover:bg-[#744A35] disabled:opacity-50 inline-flex items-center gap-1"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTheme ? '儲存中...' : '儲存全站卡片樣式'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4 min-w-0">
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#5C493D]">一鍵套用主題色票</div>
              <div className="flex flex-wrap gap-2">
                {CARD_THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!canSettings}
                    onClick={() => applyPreset(preset.theme)}
                    data-testid={`line-theme-preset-${preset.id}`}
                    className="px-3 py-1.5 rounded-xl border border-[#DCD2C7] bg-[#FDFBF7] hover:bg-[#F7F1E8] text-xs font-semibold text-[#3E332B] inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: preset.theme.header_bg }}
                    />
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label className="block text-xs font-semibold text-[#5C493D] mb-1">
                  品牌頂標字（{String(currentTheme.brand_text || '').length}/40）
                </label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={!canSettings}
                  value={currentTheme.brand_text || ''}
                  onChange={(e) => updateThemeField('brand_text', e.target.value)}
                  data-testid="line-theme-brand-text"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5C493D] mb-1">卡片寬度尺寸</label>
                <select
                  disabled={!canSettings}
                  value={currentTheme.bubble_size || 'mega'}
                  onChange={(e) => updateThemeField('bubble_size', e.target.value)}
                  data-testid="line-theme-bubble-size"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                >
                  <option value="kilo">精巧（kilo）</option>
                  <option value="mega">標準（mega）</option>
                  <option value="giga">寬幅（giga）</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5C493D] mb-1">按鈕高度</label>
                <select
                  disabled={!canSettings}
                  value={currentTheme.button_height || 'sm'}
                  onChange={(e) => updateThemeField('button_height', e.target.value)}
                  data-testid="line-theme-button-height"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                >
                  <option value="sm">精簡（sm）</option>
                  <option value="md">標準高（md）</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CARD_COLOR_FIELDS_META.map((meta) => {
                const rawColor = String(currentTheme[meta.key] || '');
                const validPickerColor = HEX_COLOR_RE.test(rawColor) ? rawColor : DEFAULT_CARD_THEME[meta.key];
                return (
                  <div
                    key={meta.key}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[#EFE7DE] bg-[#FDFBF7]"
                  >
                    <span className="text-xs font-medium text-[#5C493D] truncate">{meta.label}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="color"
                        disabled={!canSettings}
                        value={validPickerColor}
                        onChange={(e) => updateThemeField(meta.key, e.target.value.toUpperCase())}
                        className="w-7 h-7 rounded border border-[#DCD2C7] bg-white cursor-pointer p-0.5"
                      />
                      <input
                        type="text"
                        maxLength={7}
                        disabled={!canSettings}
                        value={rawColor}
                        onChange={(e) => updateThemeField(meta.key, e.target.value)}
                        data-testid={`line-theme-color-${meta.key}`}
                        className="w-20 px-2 py-1 text-[11px] font-mono rounded border border-[#DCD2C7] bg-white"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <LineFlexPreview
              tagText="主題即時預覽"
              title="拾光製所預約通知"
              subtitle="卡片色碼與寬度將套用至全站品牌卡"
              bodyText="親愛的貴賓您好：這是全站預設 LINE Flex 品牌卡片樣式即時預覽，可搭配右側即時調整各區塊色票。"
              buttons={[
                { label: '主要行動按鈕', style: 'primary' },
                { label: '次要輔助按鈕', style: 'secondary' }
              ]}
              theme={currentTheme}
            />
          </div>
        </div>
      </div>

      {/* Existing Connection, Token, Secret, Webhook & Retention Settings */}
      <div className="rounded-2xl border border-[#E5DDD4] bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFE7DE]">
          <div>
            <h2 className="text-base font-bold text-[#3E332B]">LINE Messaging API 連線與策略</h2>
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
