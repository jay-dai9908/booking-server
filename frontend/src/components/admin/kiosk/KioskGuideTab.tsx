import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { ExternalLink, Eye, EyeOff, Image as ImageIcon, Save, Trash2, Upload } from 'lucide-react';
import type { KioskGuideSlotDto, KioskOverviewResponse } from '../../../api/kiosk';
import {
  DEFAULT_DEPARTURE_CHECKLIST,
  SELF_GUIDE_SLOTS,
  resolveSelfGuideAssetUrl
} from '../../../utils/customer/selfGuideDefaults';
import type { GuideFormState, RulesFormState } from './kioskFormatters';
import { KioskSelfRuleCopyCard } from './KioskSelfRuleCopyCard';

interface KioskGuideTabProps {
  overview: KioskOverviewResponse | null;
  rulesForm: RulesFormState;
  ruleCopyForm: Record<string, string>;
  setRuleCopyForm: Dispatch<SetStateAction<Record<string, string>>>;
  savingRuleCopy: boolean;
  onSaveRuleCopy: () => Promise<void>;
  onResetRuleCopy: () => void;
  guideForm: GuideFormState;
  setGuideForm: Dispatch<SetStateAction<GuideFormState>>;
  savingGuideConfig: boolean;
  onSaveGuideConfig: (e: FormEvent<HTMLFormElement>) => Promise<void>;
  guideSlots: KioskGuideSlotDto[];
  loadingGuideAssets: boolean;
  uploadingGuideSlot: string;
  deletingGuideSlot: string;
  togglingGuideSlot: string;
  onUploadGuideAsset: (slotKey: string, file: File) => Promise<void>;
  onDeleteGuideAsset: (slotKey: string) => Promise<void>;
  onToggleGuideSlotVisibility: (slotKey: string) => Promise<void>;
}

export function KioskGuideTab({
  overview,
  rulesForm,
  ruleCopyForm,
  setRuleCopyForm,
  savingRuleCopy,
  onSaveRuleCopy,
  onResetRuleCopy,
  guideForm,
  setGuideForm,
  savingGuideConfig,
  onSaveGuideConfig,
  guideSlots,
  loadingGuideAssets,
  uploadingGuideSlot,
  deletingGuideSlot,
  togglingGuideSlot,
  onUploadGuideAsset,
  onDeleteGuideAsset,
  onToggleGuideSlotVisibility
}: KioskGuideTabProps) {
  const serverSlotMap = new Map((guideSlots || []).map((s) => [s.slot_key, s]));
  const uploadedCount = SELF_GUIDE_SLOTS.filter((spec) => Boolean(serverSlotMap.get(spec.slot_key)?.uploaded)).length;
  const totalSlots = SELF_GUIDE_SLOTS.length;
  const pct = Math.round((uploadedCount / totalSlots) * 100);
  const selfCashOpen = Boolean(overview?.settings?.self_cash_open);
  const checklistItems =
    Array.isArray(guideForm.departure_checklist) && guideForm.departure_checklist.length > 0
      ? guideForm.departure_checklist
      : [...DEFAULT_DEPARTURE_CHECKLIST];

  return (
    <div data-testid="kiosk-guide-section" className="lg:col-span-2 space-y-5">
      <KioskSelfRuleCopyCard
        ruleCopyForm={ruleCopyForm}
        setRuleCopyForm={setRuleCopyForm}
        savingRuleCopy={savingRuleCopy}
        earlyMinutes={rulesForm.early_minutes}
        prepayDeadlineHour={rulesForm.prepay_deadline_hour}
        selfCashOpen={selfCashOpen}
        onSaveRuleCopy={onSaveRuleCopy}
        onResetRuleCopy={onResetRuleCopy}
      />

      <section className="bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-stone-800">半自助日進店小抄與教學設定</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              儲存後將同步顯示於顧客進場卡（已進場）與免登入公開指南頁
            </p>
          </div>
          <a
            href="/guide/self-service"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="guide-preview-public-link"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>開啟免登入公開指南頁</span>
          </a>
        </div>

        <form onSubmit={(e) => void onSaveGuideConfig(e)} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-stone-700">店內 Wi-Fi 名稱</span>
              <input
                type="text"
                maxLength={300}
                data-testid="guide-wifi-ssid"
                value={guideForm.wifi_ssid || ''}
                onChange={(e) => setGuideForm((f) => ({ ...f, wifi_ssid: e.target.value }))}
                placeholder="留空則顯示「依店內現場公告」"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-stone-700">店內 Wi-Fi 密碼</span>
              <input
                type="text"
                maxLength={300}
                data-testid="guide-wifi-password"
                value={guideForm.wifi_password || ''}
                onChange={(e) => setGuideForm((f) => ({ ...f, wifi_password: e.target.value }))}
                placeholder="設定後顧客端才會出現「複製密碼」按鈕"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-stone-700">燙豆取件說明</span>
            <textarea
              rows={2}
              maxLength={300}
              data-testid="guide-iron-pickup-note"
              value={guideForm.iron_pickup_note || ''}
              onChange={(e) => setGuideForm((f) => ({ ...f, iron_pickup_note: e.target.value }))}
              className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-stone-700">飲食規定</span>
            <textarea
              rows={2}
              maxLength={300}
              data-testid="guide-food-rule"
              value={guideForm.food_rule || ''}
              onChange={(e) => setGuideForm((f) => ({ ...f, food_rule: e.target.value }))}
              className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
            />
          </label>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                data-testid="guide-smart-board-toggle"
                checked={guideForm.smart_board_guide_enabled !== false}
                onChange={(e) => setGuideForm((f) => ({ ...f, smart_board_guide_enabled: e.target.checked }))}
                className="w-4 h-4 accent-sg-brown"
              />
              <span>步驟 3 顯示 PixDotDot 智能板教學</span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                data-testid="guide-ext5f-toggle"
                checked={guideForm.external_5f_guide_enabled !== false}
                onChange={(e) => setGuideForm((f) => ({ ...f, external_5f_guide_enabled: e.target.checked }))}
                className="w-4 h-4 accent-sg-brown"
              />
              <span>小抄內顯示 5F 外部洗手間／垃圾桶路線圖</span>
            </label>
          </div>

          <div data-testid="guide-checklist-editor" className="pt-3 border-t border-stone-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-700">
                離場前確認清單（顧客端顯示，1～8 條、每條最多 120 字）
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={checklistItems.length >= 8}
                  data-testid="guide-checklist-add-btn"
                  onClick={() =>
                    setGuideForm((f) => {
                      const base = Array.isArray(f.departure_checklist) ? [...f.departure_checklist] : [...DEFAULT_DEPARTURE_CHECKLIST];
                      if (base.length >= 8) return f;
                      base.push(`${base.length + 1}. `);
                      return { ...f, departure_checklist: base };
                    })
                  }
                  className="px-2.5 py-1 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 disabled:opacity-40"
                >
                  新增項目
                </button>
                <button
                  type="button"
                  data-testid="guide-checklist-reset-btn"
                  onClick={() => setGuideForm((f) => ({ ...f, departure_checklist: [...DEFAULT_DEPARTURE_CHECKLIST] }))}
                  className="px-2.5 py-1 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-600"
                >
                  恢復預設
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {checklistItems.map((itemText, idx) => (
                <div key={`chk-edit-${idx}`} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    data-testid={`guide-checklist-input-${idx}`}
                    value={itemText}
                    onChange={(e) =>
                      setGuideForm((f) => {
                        const base = Array.isArray(f.departure_checklist) ? [...f.departure_checklist] : [...DEFAULT_DEPARTURE_CHECKLIST];
                        base[idx] = e.target.value;
                        return { ...f, departure_checklist: base };
                      })
                    }
                    placeholder={`第 ${idx + 1} 條離場確認項目`}
                    className="flex-1 min-w-0 px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <button
                    type="button"
                    disabled={checklistItems.length <= 1}
                    aria-label={`刪除第 ${idx + 1} 條清單項目`}
                    data-testid={`guide-checklist-remove-${idx}`}
                    onClick={() =>
                      setGuideForm((f) => {
                        const base = Array.isArray(f.departure_checklist) ? [...f.departure_checklist] : [...DEFAULT_DEPARTURE_CHECKLIST];
                        if (base.length <= 1) return f;
                        return { ...f, departure_checklist: base.filter((_, i) => i !== idx) };
                      })
                    }
                    className="p-2 rounded-lg border border-stone-300 bg-white hover:bg-rose-50 hover:border-rose-300 text-stone-600 hover:text-rose-700 disabled:opacity-35 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={savingGuideConfig}
              data-testid="guide-config-save-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sg-brown text-white text-sm font-medium hover:opacity-95 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingGuideConfig ? '儲存中...' : '儲存進店引導設定'}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-800">半自助進店實景圖片管理（共 9 槽位）</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              選取照片後會自動壓縮為最長邊 1280px JPEG 上傳（&lt; 2 MB）；EXT-01～EXT-03 未自訂時自動使用內建 5F 實拍圖
            </p>
          </div>
          <div className="text-sm font-bold text-emerald-800 font-num">已自訂上傳 {uploadedCount} / {totalSlots} 張</div>
        </div>

        <div className="h-2.5 bg-stone-100 rounded-full overflow-hidden">
          <div className="h-full bg-emerald-700 transition-all" style={{ width: `${pct}%` }} />
        </div>

        {loadingGuideAssets ? (
          <div className="py-6 text-center text-sm text-stone-500">載入圖片槽位狀態中...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {SELF_GUIDE_SLOTS.map((spec) => {
              const serverSlot = serverSlotMap.get(spec.slot_key);
              const isUploaded = Boolean(serverSlot?.uploaded && serverSlot?.url);
              const previewSrc = isUploaded
                ? resolveSelfGuideAssetUrl(serverSlot?.url)
                : spec.defaultAsset || '';
              const isUploading = uploadingGuideSlot === spec.slot_key;
              const isDeleting = deletingGuideSlot === spec.slot_key;
              const isHidden = (Array.isArray(guideForm.hidden_slots) ? guideForm.hidden_slots : []).includes(spec.slot_key);
              const isTogglingVis = togglingGuideSlot === spec.slot_key;

              return (
                <article
                  key={spec.slot_key}
                  data-testid={`guide-asset-card-${spec.slot_key}`}
                  className={`rounded-xl border p-3.5 flex flex-col gap-2.5 ${
                    isHidden ? 'border-stone-300 bg-stone-50 opacity-85' : isUploaded ? 'border-emerald-300 bg-emerald-50/40' : 'border-stone-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-extrabold text-sg-brown">{spec.slot_key}</span>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      <button
                        type="button"
                        disabled={isTogglingVis}
                        aria-pressed={!isHidden}
                        data-testid={`guide-slot-toggle-${spec.slot_key}`}
                        onClick={() => void onToggleGuideSlotVisibility(spec.slot_key)}
                        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border transition disabled:opacity-50 ${
                          isHidden
                            ? 'bg-stone-200 text-stone-700 border-stone-300 hover:bg-stone-300'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        {isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{isHidden ? '已隱藏' : '前台顯示'}</span>
                      </button>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          spec.priority === 'P0' ? 'bg-rose-50 text-rose-800 border-rose-200' : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {isUploaded ? '已自訂上傳' : spec.priorityLabel}
                      </span>
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-stone-800 leading-snug">{spec.title}</h3>

                  <div className="aspect-square w-full max-w-[260px] mx-auto rounded-lg overflow-hidden border border-stone-200 bg-stone-100 grid place-items-center">
                    {previewSrc ? (
                      <img src={previewSrc} alt={spec.title} className="w-full h-full object-cover block" />
                    ) : (
                      <div className="px-3 text-center text-xs text-stone-500">
                        <ImageIcon className="w-6 h-6 mx-auto mb-1 text-stone-400" />
                        <span>尚未上傳實景照（顧客端顯示預設示意圖）</span>
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-stone-600 space-y-1 flex-1">
                    <div><strong className="text-stone-800">規格：</strong>{spec.ratio}</div>
                    <div><strong className="text-stone-800">重點：</strong>{spec.shootTip}</div>
                  </div>

                  <div className="pt-2 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sg-brown/30 bg-amber-50/60 hover:bg-amber-100/70 text-xs font-bold text-sg-brown cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploading ? '上傳中...' : isUploaded ? '重新上傳' : '選擇照片上傳'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isUploading}
                        data-testid={`guide-asset-input-${spec.slot_key}`}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) void onUploadGuideAsset(spec.slot_key, file);
                        }}
                        className="sr-only"
                      />
                    </label>

                    {isUploaded && (
                      <button
                        type="button"
                        disabled={isDeleting}
                        data-testid={`guide-asset-delete-${spec.slot_key}`}
                        onClick={() => void onDeleteGuideAsset(spec.slot_key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-rose-50 hover:border-rose-300 text-xs font-semibold text-stone-700 hover:text-rose-700 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isDeleting ? '移除中...' : '移除恢復預設'}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
