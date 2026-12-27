import { Link } from 'react-router-dom';
import { Sliders } from 'lucide-react';
import type { ClosureImpactResponse } from '../../../api/sessions';
import { formatPrepayDeadlineHour } from '@shared/selfService.js';
import ConfirmPanel from '../ConfirmPanel';
import CheckoutWorkbench from '../checkout/CheckoutWorkbench';
import {
  renderClosurePreview,
  type AffectConfirmState,
  type BatchConfirmState,
  type KioskSettingsSummary
} from './sessionsTypes';

interface SharedKioskCardProps {
  kioskSettings: KioskSettingsSummary;
  canSettings: boolean;
}

export function SharedKioskSettingsCard({ kioskSettings, canSettings }: SharedKioskCardProps) {
  return (
    <div
      className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 space-y-4 flex flex-col justify-between"
      data-testid="sessions-kiosk-settings-card"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-gray-900">半自助日共用設定（進場規則）</h2>
            <p className="text-xs text-gray-500 mt-0.5">唯讀顯示；全店共用，統一於「報到機設定」修改</p>
          </div>
          {canSettings ? (
            <Link
              to="/admin/kiosk"
              data-testid="link-to-kiosk-settings"
              className="text-xs font-bold text-[#8B5B43] hover:underline shrink-0"
            >
              到報到機頁修改 →
            </Link>
          ) : (
            <span data-testid="kiosk-settings-readonly-notice" className="text-xs font-bold text-gray-400 shrink-0">
              需要系統全域設定權限
            </span>
          )}
        </div>

        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
            <span className="font-semibold text-gray-700">付款期限：前一日</span>
            <span className="font-bold text-gray-900">{formatPrepayDeadlineHour(kioskSettings.prepay_deadline_hour)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
            <span className="font-semibold text-gray-700">最早提前進場</span>
            <span className="font-bold text-gray-900">{kioskSettings.early_minutes} 分鐘進場</span>
          </div>
          <div className="flex items-center justify-between gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
            <span className="font-semibold text-gray-700">打烊後仍可進門</span>
            <span className="font-bold text-gray-900">{kioskSettings.after_close_minutes} 分鐘內</span>
          </div>
          <div className="flex items-center justify-between gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
            <span className="font-semibold text-gray-700">同一位會員最多同時待付款預約</span>
            <span className="font-bold text-gray-900">{kioskSettings.max_unpaid_self_bookings} 筆</span>
          </div>
        </div>
      </div>

      {canSettings ? (
        <Link
          to="/admin/kiosk"
          className="block w-full text-center bg-[#FAF7F2] hover:bg-[#F2ECE4] text-[#8B5B43] border border-[#E8DEC8] font-bold py-3 rounded-xl transition-all text-sm"
        >
          到報到機頁修改
        </Link>
      ) : (
        <div className="w-full text-center py-3 bg-gray-50 text-gray-400 border border-gray-200 font-bold rounded-xl text-sm">
          需要系統全域設定權限
        </div>
      )}
    </div>
  );
}

export function SessionsSettingsShortcutBanner() {
  return (
    <div className="bg-[#FAF7F2] p-5 sm:p-6 rounded-2xl shadow-xs border border-[#E8DEC8] mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-white border border-[#E8DEC8] text-[#8B5B43] shrink-0">
          <Sliders className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-[#3E332B]">
            顧客端首頁顯示、LINE 每次登入驗證與空位預覽開關已整合至「系統全域設定」
          </h2>
          <p className="text-xs text-[#6D5D52] mt-0.5 leading-relaxed">
            欲調整頂部公告欄、入場價格說明卡、官方 LINE 按鈕、空位預覽頁 (`/preview`) 維護開關或「每次使用皆須從 LINE 登入」，請前往系統全域設定頁面。
          </p>
        </div>
      </div>
      <a
        href="/admin/settings"
        className="px-5 py-2.5 bg-[#8B5B43] hover:bg-[#724a35] text-white font-bold rounded-xl text-xs sm:text-sm shadow-xs transition-all text-center shrink-0"
      >
        前往系統全域設定 →
      </a>
    </div>
  );
}

interface ClosureImpactModalProps {
  listDate: string;
  closedNote: string;
  deleteSessionTargetId: number | null;
  onCloseDeleteSession: () => void;
  onConfirmDeleteSession: () => Promise<void>;
  showDeleteAllConfirm: boolean;
  onCloseDeleteAll: () => void;
  onConfirmDeleteAll: () => Promise<void>;
  affectConfirmState: AffectConfirmState | null;
  onCloseAffectConfirm: () => void;
  onConfirmAffect: () => Promise<void>;
  batchConfirmState: BatchConfirmState | null;
  onCloseBatchConfirm: () => void;
  onConfirmBatchSubmit: () => Promise<void>;
  showClosureCancelModal: boolean;
  selectedClosureRefs: string[];
  closureNotifyLine: boolean;
  onChangeClosureNotifyLine: (val: boolean) => void;
  closureAnnouncement: string;
  onChangeClosureAnnouncement: (val: string) => void;
  closureImpact: ClosureImpactResponse | null;
  closureCancelling: boolean;
  onCloseClosureCancelModal: () => void;
  onConfirmBatchClosureCancel: () => Promise<void>;
  closureCheckoutRef: string | null;
  onCloseClosureCheckout: () => void;
  onClosurePaymentSuccess: () => void;
}

export function ClosureImpactModal({
  listDate,
  closedNote,
  deleteSessionTargetId,
  onCloseDeleteSession,
  onConfirmDeleteSession,
  showDeleteAllConfirm,
  onCloseDeleteAll,
  onConfirmDeleteAll,
  affectConfirmState,
  onCloseAffectConfirm,
  onConfirmAffect,
  batchConfirmState,
  onCloseBatchConfirm,
  onConfirmBatchSubmit,
  showClosureCancelModal,
  selectedClosureRefs,
  closureNotifyLine,
  onChangeClosureNotifyLine,
  closureAnnouncement,
  onChangeClosureAnnouncement,
  closureImpact,
  closureCancelling,
  onCloseClosureCancelModal,
  onConfirmBatchClosureCancel,
  closureCheckoutRef,
  onCloseClosureCheckout,
  onClosurePaymentSuccess
}: ClosureImpactModalProps) {
  return (
    <>
      <ConfirmPanel
        isOpen={Boolean(deleteSessionTargetId)}
        onClose={onCloseDeleteSession}
        onConfirm={onConfirmDeleteSession}
        title="刪除時段"
        message="確定要刪除此時段嗎？"
        confirmText="刪除"
        danger
      />

      <ConfirmPanel
        isOpen={showDeleteAllConfirm}
        onClose={onCloseDeleteAll}
        onConfirm={onConfirmDeleteAll}
        title="刪除當日所有時段"
        message={`確定要刪除 ${listDate} 的所有未被預約時段嗎？已有預約的時段會自動保留。`}
        confirmText="確認刪除"
        danger
      />

      <ConfirmPanel
        isOpen={Boolean(affectConfirmState)}
        onClose={onCloseAffectConfirm}
        onConfirm={onConfirmAffect}
        title="變更將影響舊未付款預約"
        message={affectConfirmState?.message || ''}
        confirmText="確定套用"
      />

      {batchConfirmState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          data-testid="batch-confirm-modal"
        >
          <div className="bg-white rounded-3xl p-6 max-w-md w-full space-y-4 shadow-xl animate-fade-in">
            <h3 className="text-lg font-bold text-gray-900">確認批次修改日期設定？</h3>
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2 text-sm text-gray-800">
              <div className="flex justify-between">
                <span className="text-gray-500">套用天數</span>
                <span className="font-bold">{batchConfirmState.daysCount} 天</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">每小時價格</span>
                <span className="font-bold">{batchConfirmState.hourlySummary}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">不限時價格</span>
                <span className="font-bold">{batchConfirmState.unlimitedSummary}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">不限時開放</span>
                <span className="font-bold">{batchConfirmState.allowUnlimitedSummary}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">半自助日設定</span>
                <span className="font-bold">{batchConfirmState.selfServiceSummary}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                data-testid="batch-confirm-cancel-btn"
                onClick={onCloseBatchConfirm}
                className="px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100 rounded-xl"
              >
                先不要
              </button>
              <button
                type="button"
                data-testid="batch-confirm-submit-btn"
                onClick={() => void onConfirmBatchSubmit()}
                className="px-5 py-2 text-sm font-bold text-white bg-[#8B5B43] hover:bg-[#724a35] rounded-xl shadow-xs"
              >
                確認送出
              </button>
            </div>
          </div>
        </div>
      )}

      {showClosureCancelModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          data-testid="closure-cancel-modal"
        >
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-xl border border-gray-200">
            <h3 className="text-lg font-bold text-gray-900">
              批次取消並推送 LINE 公告（{selectedClosureRefs.length} 筆）
            </h3>

            <label className="flex items-center gap-2 cursor-pointer text-sm font-bold text-gray-800">
              <input
                type="checkbox"
                data-testid="closure-notify-checkbox"
                checked={closureNotifyLine}
                onChange={(e) => onChangeClosureNotifyLine(e.target.checked)}
                className="w-4 h-4 accent-[#8B5B43]"
              />
              <span>取消成功後同時推送 LINE 公告給有綁定帳號的客人</span>
            </label>

            {closureNotifyLine && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-gray-700">
                      公告文字（可使用 {'{日期}'} {'{時段}'} {'{人數}'} {'{店家說明}'}）
                    </span>
                    <span className="text-gray-400">{closureAnnouncement.length}/300</span>
                  </div>
                  <textarea
                    rows={4}
                    maxLength={300}
                    data-testid="closure-announcement-input"
                    value={closureAnnouncement}
                    onChange={(e) => onChangeClosureAnnouncement(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
                  />
                </div>

                {(() => {
                  const firstTarget =
                    (closureImpact?.groups?.direct_cancel || []).find((i) =>
                      selectedClosureRefs.includes(i.booking_ref)
                    ) || closureImpact?.groups?.direct_cancel?.[0];
                  const previewText = firstTarget
                    ? renderClosurePreview(closureAnnouncement, {
                        dateStr: listDate,
                        timeRange: firstTarget.time_range,
                        pax: firstTarget.pax,
                        closedNote: closureImpact?.closed_note || closedNote
                      })
                    : '';
                  return (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
                      <div className="text-xs font-bold text-amber-900">
                        公告預覽{firstTarget ? `（以 ${firstTarget.user_name} 帶入）` : ''}
                      </div>
                      <p className="text-xs text-gray-800 whitespace-pre-wrap" data-testid="closure-announcement-preview">
                        {previewText}
                      </p>
                    </div>
                  );
                })()}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCloseClosureCancelModal}
                className="px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100 rounded-xl"
              >
                先不要
              </button>
              <button
                type="button"
                data-testid="closure-cancel-submit-btn"
                disabled={closureCancelling}
                onClick={() => void onConfirmBatchClosureCancel()}
                className="px-5 py-2 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs disabled:opacity-50"
              >
                {closureCancelling ? '處理中...' : '確認取消'}
              </button>
            </div>
          </div>
        </div>
      )}

      {closureCheckoutRef && (
        <CheckoutWorkbench
          isOpen={Boolean(closureCheckoutRef)}
          bookingRef={closureCheckoutRef}
          onClose={onCloseClosureCheckout}
          onPaymentSuccess={onClosurePaymentSuccess}
        />
      )}
    </>
  );
}
