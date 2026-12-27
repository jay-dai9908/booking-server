import { Bell, Save, Trash2 } from 'lucide-react';
import type { KioskAccessLogDto, KioskAlertCandidateDto, KioskOverviewResponse } from '../../../api/kiosk';
import { METHOD_LABELS, RESULT_LABELS, RESULT_STYLES } from '../../../utils/admin/kioskLabels';
import { formatTaipeiDateTime } from './kioskFormatters';

interface KioskLogsTabProps {
  overview: KioskOverviewResponse | null;
  alertUserIds: number[];
  alertCandidates: KioskAlertCandidateDto[];
  searchPhone: string;
  setSearchPhone: (val: string) => void;
  testingAlert: boolean;
  savingRecipients: boolean;
  onAddRecipientByPhone: () => void;
  onRemoveRecipient: (userId: number) => void;
  onSendTestAlert: () => Promise<void>;
  onSaveRecipients: () => Promise<void>;
  logDate: string;
  setLogDate: (val: string) => void;
  logs: KioskAccessLogDto[];
  logsLoading: boolean;
}

export function KioskLogsTab({
  overview,
  alertUserIds,
  alertCandidates,
  searchPhone,
  setSearchPhone,
  testingAlert,
  savingRecipients,
  onAddRecipientByPhone,
  onRemoveRecipient,
  onSendTestAlert,
  onSaveRecipients,
  logDate,
  setLogDate,
  logs,
  logsLoading
}: KioskLogsTabProps) {
  return (
    <>
      <section
        data-testid="kiosk-alerts-section"
        className="lg:col-span-2 bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-800 flex items-center gap-2">
            <Bell className="w-4 h-4 text-sg-brown" />
            通知對象
          </h2>
          <button
            type="button"
            onClick={() => void onSendTestAlert()}
            disabled={testingAlert || alertUserIds.length === 0}
            className="px-2.5 py-1 text-xs border border-stone-300 rounded-lg text-stone-700 hover:bg-stone-50 disabled:opacity-50 font-medium"
          >
            {testingAlert ? '發送中...' : '發一則測試通知'}
          </button>
        </div>

        {alertUserIds.length === 0 && overview?.has_self_service_in_7_days && (
          <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-sm font-medium">
            沒有設定通知對象（未來 7 天內有半自助日，請盡快設定）
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            type="text"
            value={searchPhone}
            onChange={(e) => setSearchPhone(e.target.value)}
            placeholder="輸入會員電話加入"
            className="px-2.5 py-1.5 border border-stone-300 rounded text-xs min-w-[180px]"
          />
          <button
            type="button"
            onClick={onAddRecipientByPhone}
            disabled={alertUserIds.length >= 3}
            className="px-3 py-1.5 bg-stone-800 text-white text-xs font-bold rounded hover:bg-stone-700 disabled:opacity-50"
          >
            加入
          </button>
          <span className="text-[11px] text-stone-500">（最多 3 位，限已綁定 LINE 會員）</span>
        </div>

        <div className="space-y-2 pt-2">
          <div className="text-xs font-semibold text-stone-700">目前通知清單（{alertUserIds.length}/3）：</div>
          {alertUserIds.length === 0 ? (
            <div className="text-xs text-stone-400 py-3 border border-dashed border-stone-200 rounded text-center">
              尚未設定任何通知對象
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {alertUserIds.map((userId) => {
                const candidate = alertCandidates.find((c) => c.id === userId);
                return (
                  <div
                    key={userId}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-emerald-300 bg-emerald-50/60 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-emerald-950">{candidate?.name || `會員 #${userId}`}</div>
                      <div className="text-[11px] text-stone-500 font-mono">{candidate?.phone || '無電話'}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveRecipient(userId)}
                      className="p-1 text-stone-400 hover:text-rose-600 rounded"
                      title="移除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => void onSaveRecipients()}
              disabled={savingRecipients}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sg-brown text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingRecipients ? '儲存中...' : '儲存通知對象'}
            </button>
          </div>
        </div>
      </section>

      <section className="lg:col-span-2 bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-stone-800">進出紀錄</h2>
          <input
            type="date"
            value={logDate}
            onChange={(e) => setLogDate(e.target.value)}
            className="px-3 py-1.5 border border-stone-300 rounded-lg text-sm"
          />
        </div>

        {logsLoading ? (
          <div className="py-6 text-center text-sm text-stone-500">載入紀錄中...</div>
        ) : logs.length === 0 ? (
          <div className="py-6 text-center text-sm text-stone-400">這一天沒有報到機進出紀錄</div>
        ) : (
          <div className="divide-y divide-stone-100 border border-stone-200 rounded-lg overflow-hidden">
            <div className="hidden sm:grid sm:grid-cols-4 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-500">
              <div>時間</div>
              <div>顧客</div>
              <div>方式</div>
              <div>結果</div>
            </div>
            {logs.map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 items-center px-3 py-2.5 text-sm bg-white"
              >
                <div className="font-mono text-xs sm:text-sm text-stone-700">
                  {item.at_unknown
                    ? `發生時間不明，補報於 ${formatTaipeiDateTime(item.at, false)}`
                    : formatTaipeiDateTime(item.at, false)}
                </div>
                <div className="text-stone-800 font-medium truncate">
                  {item.user_name || (item.hint ? `末碼 ${item.hint}` : '—')}
                </div>
                <div className="text-xs sm:text-sm text-stone-600">{METHOD_LABELS[item.method] || item.method}</div>
                <div className="flex justify-end sm:justify-start">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                      RESULT_STYLES[item.result] || 'bg-stone-100 text-stone-600 border-stone-200'
                    }`}
                  >
                    {RESULT_LABELS[item.result] || item.result}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
