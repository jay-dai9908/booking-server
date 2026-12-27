import ConfirmPanel from '../../admin/ConfirmPanel';
import MoneyInput from '../../admin/MoneyInput';
import Button from '../../customer/Button';
import type { ClosingPreviewDto, ClosingRecordDto } from '../../../api/accounting';
import { formatMoney, formatMinus } from '../../../utils/format';
import { formatTaipeiHHMM, type FormatPaymentMethodFn } from './accountingTypes';

export interface ClosingTabProps {
  todayStr: string;
  closingDate: string;
  setClosingDate: (val: string) => void;
  closingPreview: ClosingPreviewDto | null;
  closingsList: ClosingRecordDto[];
  countedCash: string;
  setCountedCash: (val: string) => void;
  handedOverAmount: string;
  setHandedOverAmount: (val: string) => void;
  closingFloat: number;
  setClosingFloat: (val: number) => void;
  closingNote: string;
  setClosingNote: (val: string) => void;
  closingSubmitting: boolean;
  showQuickClosingConfirm: boolean;
  setShowQuickClosingConfirm: (val: boolean) => void;
  formatPaymentMethod: FormatPaymentMethodFn;
  onSubmitClosing: () => void;
  onConfirmQuickClosing: () => void;
}

export default function ClosingTab({
  todayStr,
  closingDate,
  setClosingDate,
  closingPreview,
  closingsList,
  countedCash,
  setCountedCash,
  handedOverAmount,
  setHandedOverAmount,
  closingFloat,
  setClosingFloat,
  closingNote,
  setClosingNote,
  closingSubmitting,
  showQuickClosingConfirm,
  setShowQuickClosingConfirm,
  formatPaymentMethod,
  onSubmitClosing,
  onConfirmQuickClosing
}: ClosingTabProps) {
  if (!closingPreview) {
    return (
      <div className="bg-white p-12 rounded-3xl border border-sg-line text-center text-sg-muted text-[14px]">
        載入日結資訊中...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white px-5 py-3.5 rounded-3xl border border-sg-line shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="closing-date-input" className="text-[13px] font-bold text-sg-ink">
            交班營業日
          </label>
          <input
            id="closing-date-input"
            data-testid="closing-date-input"
            type="date"
            value={closingDate}
            max={todayStr}
            onChange={(e) => {
              const val = e.target.value || todayStr;
              setClosingDate(val > todayStr ? todayStr : val);
            }}
            className="px-3 py-1.5 rounded-xl border border-sg-line text-[13px] font-num font-bold text-sg-ink"
          />
          <span
            data-testid="closing-period-label"
            className="px-2.5 py-1 rounded-xl bg-sg-paper border border-sg-line text-[12px] font-bold text-sg-brown font-num"
          >
            本班區間 {formatTaipeiHHMM(closingPreview.period_start_at)}～{closingPreview.is_today ? '現在' : formatTaipeiHHMM(closingPreview.period_end_at)}
          </span>
        </div>
        <span className="text-[12px] text-sg-muted">與上方報表篩選分開，預設今天（不可交未來日期）</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left: Financial summary */}
        <div className="bg-white p-5 rounded-3xl border border-sg-line shadow-xs space-y-4">
          <div>
            <span className="text-sg-muted text-[12px] block">今日實收淨額</span>
            <span className="text-[28px] font-bold text-sg-ink font-num">
              {formatMoney(closingPreview.net_revenue)}
            </span>
          </div>

          <div className="divide-y divide-sg-line text-[13px] pt-2">
            <div className="py-2 flex justify-between text-sg-muted">
              <span>商城現金（不計入營收）</span>
              <span className="font-num">{formatMoney(closingPreview.shop_cash_income ?? closingPreview.shop?.cash_income ?? 0)}</span>
            </div>
            {((closingPreview.shop_cash_refund || 0) > 0 || (closingPreview.shop?.cash_refund || 0) > 0) && (
              <div className="py-2 flex justify-between text-sg-danger">
                <span>商城現金退（不計入營收）</span>
                <span className="font-num">{formatMinus(closingPreview.shop_cash_refund ?? closingPreview.shop?.cash_refund ?? 0)}</span>
              </div>
            )}
            {(closingPreview.shop?.non_cash_amount || 0) !== 0 && (
              <div className="py-2 flex justify-between text-sg-muted">
                <span>商城轉帳等（不計入營收、不在抽屜）</span>
                <span className="font-num">{formatMoney(closingPreview.shop?.non_cash_amount || 0)}</span>
              </div>
            )}
            {Array.isArray(closingPreview.methods) && closingPreview.methods.length > 0 ? (
              <>
                {closingPreview.methods
                  .filter((m) => m.enabled || (m.count || 0) > 0 || (m.amount || 0) !== 0 || (m.refund_count || 0) > 0)
                  .map((m) => (
                    <div key={m.key} className="py-2 flex justify-between">
                      <span className="text-sg-ink">
                        {m.label || formatPaymentMethod(m.key)}（{m.count || 0} 筆）
                      </span>
                      <span className="font-num font-bold">{formatMoney(m.amount || 0)}</span>
                    </div>
                  ))}
                {closingPreview.methods
                  .filter((m) => (m.refund_amount || 0) > 0 || (m.refund_count || 0) > 0)
                  .map((m) => (
                    <div key={`refund-${m.key}`} className="py-2 flex justify-between text-sg-danger">
                      <span>
                        {m.label || formatPaymentMethod(m.key)} 退款（{m.refund_count || 0} 筆）
                      </span>
                      <span className="font-num font-bold">{formatMinus(m.refund_amount || 0)}</span>
                    </div>
                  ))}
              </>
            ) : (
              <>
                {Object.entries(closingPreview.by_method || {}).map(([k, v]) => (
                  <div key={k} className="py-2 flex justify-between">
                    <span className="text-sg-ink">{formatPaymentMethod(k)}（{v?.count || 0} 筆）</span>
                    <span className="font-num font-bold">{formatMoney(v?.amount || 0)}</span>
                  </div>
                ))}
                {Object.entries(closingPreview.refunds || {})
                  .filter(([, v]) => (v?.amount || 0) > 0 || (v?.count || 0) > 0)
                  .map(([k, v]) => (
                    <div key={`refund-${k}`} className="py-2 flex justify-between text-sg-danger">
                      <span>{formatPaymentMethod(k)} 退款（{v?.count || 0} 筆）</span>
                      <span className="font-num font-bold">{formatMinus(v?.amount || 0)}</span>
                    </div>
                  ))}
              </>
            )}
            <div className="py-2 flex justify-between text-sg-muted">
              <span>卡券折抵（{closingPreview.passes?.count || 0} 筆，不計入）</span>
              <span className="font-num">{formatMoney(closingPreview.passes?.amount || 0)}</span>
            </div>
            <div className="py-2 flex justify-between text-sg-muted">
              <span>卡券退回 {closingPreview.pass_refunds?.count || 0} 筆（不計入營收）</span>
              <span className="font-num">{formatMoney(closingPreview.pass_refunds?.amount || 0)}</span>
            </div>
            <div className="py-2 flex justify-between text-sg-muted">
              <span>作廢（{closingPreview.voids?.count || 0} 筆，不計入）</span>
              <span className="font-num">{formatMoney(closingPreview.voids?.amount || 0)}</span>
            </div>
            <div className="py-2 flex justify-between text-sg-honey font-bold">
              <span>
                未結（{closingPreview.unpaid?.count || 0} 筆，截至交班當下
                {(closingPreview.unpaid?.no_show_count || 0) > 0 ? `；另 ${closingPreview.unpaid?.no_show_count} 筆未到未列入` : ''}）
              </span>
              <span className="font-num">{formatMoney(closingPreview.unpaid?.amount || 0)}</span>
            </div>
          </div>
        </div>

        {/* Right: Cash Float & Count verification */}
        <div className="bg-white p-5 rounded-3xl border border-sg-line shadow-xs space-y-4">
          <h3 className="text-[16px] font-bold text-sg-ink">交班點錢</h3>

          <div className="space-y-3">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-sg-muted">
                本班起始零用金{' '}
                <span className="text-[11px] font-bold text-sg-brown">
                  （{closingPreview.float_source === 'previous_shift' ? '上一班留下' : '系統設定'}）
                </span>
              </span>
              <div className="flex items-center gap-1 font-num font-bold">
                <span>NT$</span>
                <input
                  type="number"
                  data-testid="closing-float-input"
                  value={closingFloat}
                  readOnly={closingPreview.float_source === 'previous_shift'}
                  disabled={closingPreview.float_source === 'previous_shift'}
                  onChange={(e) => setClosingFloat(parseInt(e.target.value, 10) || 0)}
                  className={`w-24 px-2 py-1 rounded-xl border border-sg-line text-right ${
                    closingPreview.float_source === 'previous_shift' ? 'bg-sg-paper text-sg-muted cursor-not-allowed' : ''
                  }`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[14px]">
              <span className="text-sg-ink font-bold">現金應有總額</span>
              <span className="text-[18px] font-bold text-sg-ink font-num">
                {formatMoney(closingPreview.expected_cash)}
              </span>
            </div>

            <div className="pt-2 border-t border-sg-line space-y-3">
              <div data-testid="closing-counted-wrap">
                <MoneyInput
                  label="實點現金總額"
                  value={countedCash}
                  onChange={(v: number | string) => setCountedCash(String(v))}
                  allowEmpty={true}
                  placeholder="請輸入清點金額"
                />
              </div>
              <div data-testid="closing-handed-wrap">
                <MoneyInput
                  label="交出去的金額（收進保險箱／交給店主）"
                  value={handedOverAmount}
                  onChange={(v: number | string) => setHandedOverAmount(String(v))}
                  allowEmpty={true}
                  placeholder="必填，例如本次交出 300"
                />
                {countedCash !== '' && handedOverAmount !== '' && !isNaN(Number(countedCash)) && !isNaN(Number(handedOverAmount)) && (
                  Number(handedOverAmount) > Number(countedCash) ? (
                    <div className="text-[12px] text-sg-danger font-bold mt-1">
                      交出去的金額不能超過實點現金
                    </div>
                  ) : (
                    <div className="text-[12px] text-sg-ink font-bold mt-1 flex justify-between px-1">
                      <span className="text-sg-muted font-medium">留在抽屜（下一班零用金）</span>
                      <span className="font-num text-sg-sage-ink">
                        {formatMoney(Number(countedCash) - Number(handedOverAmount))}
                      </span>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Diff Result */}
            {(() => {
              if (countedCash === '' || countedCash === null || isNaN(Number(countedCash))) {
                return null;
              }
              const diff = Number(countedCash) - closingPreview.expected_cash;
              if (diff === 0) {
                return (
                  <div className="p-3 rounded-2xl bg-sg-sage-soft text-sg-sage-ink font-bold text-[13px] text-center">
                    相符，沒有差額
                  </div>
                );
              }
              if (diff < 0) {
                return (
                  <div className="p-3 rounded-2xl bg-sg-danger-soft text-sg-danger font-bold text-[13px] text-center">
                    短少 {formatMoney(Math.abs(diff))}
                  </div>
                );
              }
              return (
                <div className="p-3 rounded-2xl bg-sg-honey-soft text-sg-honey font-bold text-[13px] text-center">
                  多出 {formatMoney(diff)}
                </div>
              );
            })()}

            <div>
              <label className="block text-[12px] text-sg-muted font-medium mb-1">交班備註</label>
              <input
                type="text"
                value={closingNote}
                onChange={(e) => setClosingNote(e.target.value)}
                placeholder="若有差額請填寫原因..."
                className="w-full px-3 py-2 rounded-xl border border-sg-line text-[13px]"
              />
            </div>

            {(() => {
              const hasCounted = countedCash !== '' && countedCash !== null && !isNaN(Number(countedCash));
              const diff = hasCounted ? Number(countedCash) - closingPreview.expected_cash : 0;
              const hasDiff = hasCounted && diff !== 0;
              const isNoteEmpty = !closingNote || !closingNote.trim();
              if (hasDiff && isNoteEmpty) {
                return (
                  <div className="text-[12px] text-sg-danger text-center font-medium">
                    有差額，請先填寫備註
                  </div>
                );
              }
              return null;
            })()}

            <Button
              variant="primary"
              size="md"
              data-testid="submit-closing-btn"
              onClick={onSubmitClosing}
              loading={closingSubmitting}
              disabled={(() => {
                const hasCounted = countedCash !== '' && countedCash !== null && !isNaN(Number(countedCash));
                const hasHanded = handedOverAmount !== '' && handedOverAmount !== null && !isNaN(Number(handedOverAmount));
                if (!hasCounted || !hasHanded) return true;
                if (Number(handedOverAmount) < 0 || Number(handedOverAmount) > Number(countedCash)) return true;
                const diff = Number(countedCash) - closingPreview.expected_cash;
                const isNoteEmpty = !closingNote || !closingNote.trim();
                return diff !== 0 && isNoteEmpty;
              })()}
              className="w-full"
            >
              完成交班
            </Button>
          </div>
        </div>
      </div>

      {/* Previous Closings History */}
      {closingsList.length > 0 && (
        <div data-testid="closing-history-list" className="bg-white p-4 rounded-3xl border border-sg-line shadow-xs space-y-2">
          <span className="text-[13px] font-bold text-sg-ink block">交班紀錄</span>
          <div className="space-y-1.5">
            {closingsList.map((c) => {
              const pStart = c.period_start_at || c.totals_json?.period?.start_at;
              const pEnd = c.period_end_at || c.totals_json?.period?.end_at || c.created_at;
              const intervalLabel = pStart
                ? `${formatTaipeiHHMM(pStart)}～${formatTaipeiHHMM(pEnd)}`
                : formatTaipeiHHMM(pEnd);
              return (
                <div
                  key={c.id}
                  data-testid={`closing-history-item-${c.id}`}
                  className="p-2.5 rounded-2xl bg-sg-paper/40 border border-sg-line flex flex-wrap items-center justify-between gap-2 text-[12px]"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sg-ink font-num">{intervalLabel}</span>
                    <span className="text-sg-muted">{c.staff_name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-num">
                    <span className="text-sg-muted">應有 {formatMoney(c.expected_cash)}</span>
                    <span className="text-sg-ink font-bold">實點 {formatMoney(c.counted_cash)}</span>
                    {c.handed_over_amount != null && (
                      <span className="text-sg-muted">
                        交出 {formatMoney(c.handed_over_amount)}／留 {formatMoney(c.left_in_drawer ?? (c.counted_cash - c.handed_over_amount))}
                      </span>
                    )}
                    <span className={`font-bold ${c.difference === 0 ? 'text-sg-sage-ink' : 'text-sg-danger'}`}>
                      差額 {c.difference < 0 ? formatMinus(Math.abs(c.difference)) : formatMoney(c.difference)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmPanel
        isOpen={showQuickClosingConfirm}
        onClose={() => setShowQuickClosingConfirm(false)}
        onConfirm={onConfirmQuickClosing}
        title="確認再次交班"
        message="10 分鐘內已交過班，確定再交一次？"
        confirmText="確定交班"
        cancelText="取消"
        loading={closingSubmitting}
      />
    </div>
  );
}
