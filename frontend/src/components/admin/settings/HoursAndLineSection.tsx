import type { Dispatch, SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, MessageCircle } from 'lucide-react';
import StaffAccountsCard from '../StaffAccountsCard';
import type { BusinessHoursConfig } from './settingsTypes';

interface HoursAndLineSectionProps {
  canSettings: boolean;
  saving: boolean;
  defaultSessionCapacity: number | string;
  onChangeDefaultSessionCapacity: (val: string) => void;
  layoutSeatCount: number;
  maxActiveBookingsPerUser: number | string;
  onChangeMaxActiveBookingsPerUser: (val: string) => void;
  maxPaxPerBooking: number | string;
  onChangeMaxPaxPerBooking: (val: string) => void;
  businessHours: BusinessHoursConfig;
  onChangeBusinessHours: Dispatch<SetStateAction<BusinessHoursConfig>>;
  hasLineMessagingToken: boolean;
  lineAutoNotifyBooking: boolean;
  lineAutoNotifyCancel: boolean;
  onSaveAll: () => Promise<void>;
}

export function HoursAndLineSection({
  canSettings,
  saving,
  defaultSessionCapacity,
  onChangeDefaultSessionCapacity,
  layoutSeatCount,
  maxActiveBookingsPerUser,
  onChangeMaxActiveBookingsPerUser,
  maxPaxPerBooking,
  onChangeMaxPaxPerBooking,
  businessHours,
  onChangeBusinessHours,
  hasLineMessagingToken,
  lineAutoNotifyBooking,
  lineAutoNotifyCancel,
  onSaveAll
}: HoursAndLineSectionProps) {
  const parsedCapacity = parseInt(String(defaultSessionCapacity), 10) || 0;

  return (
    <>
      <fieldset
        id="sec-hours"
        disabled={!canSettings}
        className={`scroll-mt-24 bg-white rounded-2xl shadow-sm border border-[#E8DEC8] p-6 space-y-5 ${!canSettings ? 'opacity-65' : ''}`}
        data-testid="business-hours-setting-card"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div>
            <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2 mb-1">
              <Clock className="w-5 h-5 text-[#8B5B43]" />
              營業時間預設（時段快選範本）
            </h2>
            <p className="text-xs text-gray-500">
              設定平日、週六與週日的標準營業時段。在「營業時段設定」中，快捷按鈕將直接帶入此處設定的時間。
            </p>
          </div>
          <button
            type="button"
            data-testid="save-business-hours-btn"
            onClick={() => void onSaveAll()}
            disabled={saving}
            className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white font-bold rounded-xl text-xs sm:text-sm transition-all"
          >
            {saving ? '儲存中...' : '儲存營業時間預設'}
          </button>
        </div>

        <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#E8DEC8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <label className="block text-sm font-bold text-[#3E332B] mb-0.5">每個時段可預約人數（預設）</label>
            <div className="text-xs">
              {parsedCapacity > layoutSeatCount ? (
                <span className="text-amber-700 font-bold flex items-center gap-1" data-testid="capacity-exceed-warning">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                  <span>比座位多 {parsedCapacity - layoutSeatCount} 個，可能會有人沒位子坐</span>
                </span>
              ) : (
                <span className="text-gray-500">
                  座位 {layoutSeatCount} 個，保留 {layoutSeatCount - parsedCapacity} 個給現場
                </span>
              )}
            </div>
          </div>
          <div className="w-full sm:w-36">
            <input
              type="number"
              min="1"
              data-testid="default-session-capacity-input"
              value={defaultSessionCapacity}
              onChange={(e) => onChangeDefaultSessionCapacity(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#E8DEC8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label className="block text-sm font-bold text-[#3E332B] mb-0.5">每位會員有效預約筆數上限</label>
              <div className="text-xs text-gray-500">0 代表不限（一般日與半自助合計未結束筆數）</div>
            </div>
            <div className="w-full sm:w-28 shrink-0">
              <input
                type="number"
                min="0"
                data-testid="max-active-bookings-input"
                value={maxActiveBookingsPerUser}
                onChange={(e) => onChangeMaxActiveBookingsPerUser(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
              />
            </div>
          </div>

          <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#E8DEC8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label className="block text-sm font-bold text-[#3E332B] mb-0.5">單筆線上預約人數上限</label>
              <div className="text-xs text-gray-500">0 代表不限（超過時引導用 LINE 聯繫）</div>
            </div>
            <div className="w-full sm:w-28 shrink-0">
              <input
                type="number"
                min="0"
                data-testid="max-pax-per-booking-input"
                value={maxPaxPerBooking}
                onChange={(e) => onChangeMaxPaxPerBooking(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {([
            { key: 'weekday', label: '平日（週一至週五）', testPrefix: 'weekday' },
            { key: 'saturday', label: '週六', testPrefix: 'saturday' },
            { key: 'sunday', label: '週日', testPrefix: 'sunday' }
          ] as const).map((item) => (
            <div key={item.key} className="bg-[#FAF7F2] p-4 rounded-xl border border-[#E8DEC8] space-y-3">
              <span className="block text-sm font-bold text-[#3E332B]">{item.label}</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">開始時間</label>
                  <input
                    type="time"
                    data-testid={`${item.testPrefix}-start-input`}
                    value={businessHours[item.key].start}
                    onChange={(e) =>
                      onChangeBusinessHours((prev) => ({
                        ...prev,
                        [item.key]: { ...prev[item.key], start: e.target.value }
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">結束時間</label>
                  <input
                    type="time"
                    data-testid={`${item.testPrefix}-end-input`}
                    value={businessHours[item.key].end}
                    onChange={(e) =>
                      onChangeBusinessHours((prev) => ({
                        ...prev,
                        [item.key]: { ...prev[item.key], end: e.target.value }
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#8B5B43]"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <StaffAccountsCard />

      <section
        id="sec-line"
        data-testid="settings-line-redirect-card"
        className="scroll-mt-24 bg-white rounded-2xl shadow-sm border border-[#E8DEC8] p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-[#06C755]" />
              5. LINE 官方帳號管理中心
            </h2>
            <p className="text-xs text-[#6D5D52] leading-relaxed">
              Messaging API 金鑰、Channel Secret、Webhook 收發、顧客訊息收件匣、發送紀錄與圖片保存天數已整合至「LINE 管理中心」。
            </p>
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  hasLineMessagingToken
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {hasLineMessagingToken ? 'Token 已設定' : 'Token 未設定'}
              </span>
              <span className="text-[11px] text-[#6D5D52]">
                預約自動通知：{lineAutoNotifyBooking ? '開啟' : '關閉'} · 取消自動通知：{lineAutoNotifyCancel ? '開啟' : '關閉'}
              </span>
            </div>
          </div>
          <Link
            to="/admin/line?tab=settings"
            data-testid="settings-goto-line-admin-btn"
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#085E2B] hover:bg-[#064a22] text-white text-xs sm:text-sm font-bold shrink-0 transition"
          >
            <MessageCircle className="w-4 h-4" />
            前往 LINE 管理中心
          </Link>
        </div>
      </section>
    </>
  );
}
