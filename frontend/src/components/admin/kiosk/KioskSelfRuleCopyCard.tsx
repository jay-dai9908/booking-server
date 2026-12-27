import type { Dispatch, SetStateAction } from 'react';
import { Save } from 'lucide-react';
import { resolveSelfServiceRuleTexts } from '@shared/selfService.js';
import SelfServiceInfoCard from '../../customer/SelfServiceInfoCard';

interface KioskSelfRuleCopyCardProps {
  ruleCopyForm: Record<string, string>;
  setRuleCopyForm: Dispatch<SetStateAction<Record<string, string>>>;
  savingRuleCopy: boolean;
  earlyMinutes: number | string;
  prepayDeadlineHour: number | string;
  selfCashOpen: boolean;
  onSaveRuleCopy: () => Promise<void>;
  onResetRuleCopy: () => void;
}

export function KioskSelfRuleCopyCard({
  ruleCopyForm,
  setRuleCopyForm,
  savingRuleCopy,
  earlyMinutes,
  prepayDeadlineHour,
  selfCashOpen,
  onSaveRuleCopy,
  onResetRuleCopy
}: KioskSelfRuleCopyCardProps) {
  const defaultRulePreview = resolveSelfServiceRuleTexts({
    ruleConfig: null,
    earlyMinutes: Number(earlyMinutes) || 30,
    deadlineHour: Number(prepayDeadlineHour) || 12,
    cashOpen: selfCashOpen,
    showPaymentLine: true
  });

  return (
    <section
      id="sec-self-rule-copy"
      data-testid="kiosk-self-rule-copy-section"
      className="bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-stone-800">半自助日預約說明卡文案（預約頁／預覽頁）</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            任何一欄留空皆自動顯示系統預設文字（會依「當天現金結帳」是否啟用自動切換付款說明）。
          </p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
          可用佔位變數：<code className="font-mono font-bold">{'{熨燙時間}'}</code>、
          <code className="font-mono font-bold">{'{提前分鐘}'}</code>、
          <code className="font-mono font-bold">{'{付款期限}'}</code>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 space-y-3 text-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-stone-700">說明卡標題（選填）</span>
              <input
                type="text"
                maxLength={300}
                data-testid="self-rule-input-title"
                value={ruleCopyForm.rule_card_title || ''}
                onChange={(e) => setRuleCopyForm((f) => ({ ...f, rule_card_title: e.target.value }))}
                placeholder={defaultRulePreview.title}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-stone-700">摺疊精簡摘要（選填）</span>
              <input
                type="text"
                maxLength={300}
                data-testid="self-rule-input-summary"
                value={ruleCopyForm.rule_summary_text || ''}
                onChange={(e) => setRuleCopyForm((f) => ({ ...f, rule_summary_text: e.target.value }))}
                placeholder={defaultRulePreview.summaryText}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-stone-700">對象（選填）</span>
              <input
                type="text"
                maxLength={300}
                data-testid="self-rule-input-audience"
                value={ruleCopyForm.rule_audience_text || ''}
                onChange={(e) => setRuleCopyForm((f) => ({ ...f, rule_audience_text: e.target.value }))}
                placeholder={defaultRulePreview.audienceText}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-stone-700">教學（選填）</span>
              <input
                type="text"
                maxLength={300}
                data-testid="self-rule-input-teaching"
                value={ruleCopyForm.rule_teaching_text || ''}
                onChange={(e) => setRuleCopyForm((f) => ({ ...f, rule_teaching_text: e.target.value }))}
                placeholder={defaultRulePreview.teachingText}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-stone-700">燙豆區規則（選填）</span>
            <textarea
              rows={2}
              maxLength={300}
              data-testid="self-rule-input-iron"
              value={ruleCopyForm.rule_iron_text || ''}
              onChange={(e) => setRuleCopyForm((f) => ({ ...f, rule_iron_text: e.target.value }))}
              placeholder="{熨燙時間}。作品完成後請連同底板放至燙豆區，並於手機完成「選擇作品燙法」或「未完成存版」上傳"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-stone-700">進場方式（選填）</span>
            <textarea
              rows={2}
              maxLength={300}
              data-testid="self-rule-input-entry"
              value={ruleCopyForm.rule_entry_text || ''}
              onChange={(e) => setRuleCopyForm((f) => ({ ...f, rule_entry_text: e.target.value }))}
              placeholder="當天在「我的預約」打開進場 QR，或輸入預約人手機號碼，在門口報到機報到；最早可提前 {提前分鐘} 分鐘進場"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-stone-700">付款規定（選填）</span>
            <textarea
              rows={2}
              maxLength={300}
              data-testid="self-rule-input-payment"
              value={ruleCopyForm.rule_payment_text || ''}
              onChange={(e) => setRuleCopyForm((f) => ({ ...f, rule_payment_text: e.target.value }))}
              placeholder={defaultRulePreview.paymentRuleText}
              className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={savingRuleCopy}
              data-testid="self-rule-copy-save-btn"
              onClick={() => void onSaveRuleCopy()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sg-brown text-white text-sm font-medium hover:opacity-95 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingRuleCopy ? '儲存中...' : '儲存說明卡文案'}
            </button>
            <button
              type="button"
              disabled={savingRuleCopy}
              data-testid="self-rule-copy-reset-btn"
              onClick={onResetRuleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-sm font-medium text-stone-700 disabled:opacity-50"
            >
              一鍵清空（還原系統預設）
            </button>
          </div>
        </div>

        <div className="xl:col-span-5 space-y-2 min-w-0">
          <div className="text-xs font-semibold text-stone-600">
            即時預覽（已展開狀態{selfCashOpen ? '・含當天現金結帳' : '・未開當天現金結帳'}）
          </div>
          <div data-testid="self-rule-live-preview" className="min-w-0">
            <SelfServiceInfoCard
              defaultExpanded
              ruleConfig={ruleCopyForm}
              earlyMinutes={Number(earlyMinutes) || 30}
              deadlineHour={Number(prepayDeadlineHour) || 12}
              cashOpen={selfCashOpen}
              showPaymentLine
            />
          </div>
        </div>
      </div>
    </section>
  );
}
