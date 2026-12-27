import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import type { ClosureCancelResult, ClosureImpactResponse, SessionItemDto } from '../../../api/sessions';
import SelfServiceInfoCard from '../../customer/SelfServiceInfoCard';
import { ironText as buildIronText } from '@shared/selfService.js';
import type { KioskSettingsSummary } from './sessionsTypes';
import { ClosureImpactPanel } from './ClosureImpactPanel';

interface DailyDayTypePanelProps {
  listDate: string;
  selectedDayType: string;
  onChangeSelectedDayType: (val: string) => void;
  selectedPriceType: string;
  onChangeSelectedPriceType: (val: string) => void;
  closedNote: string;
  onChangeClosedNote: (val: string) => void;
  onChangeIsSelfService: (val: boolean) => void;
  selfAllowHourly: boolean;
  onChangeSelfAllowHourly: (val: boolean) => void;
  selfAllowEquipment: boolean;
  onChangeSelfAllowEquipment: (val: boolean) => void;
  anySelfEquipmentEnabled: boolean;
  ironMode: string;
  onChangeIronMode: (val: string) => void;
  ironDate: string;
  onChangeIronDate: (val: string) => void;
  ironTime: string;
  onChangeIronTime: (val: string) => void;
  savingDailySelf: boolean;
  dailySelfError: string;
  onClearDailySelfError: () => void;
  isLoading: boolean;
  monthSessionsMap: Record<string, number>;
  sessions: SessionItemDto[];
  kioskSettings: KioskSettingsSummary;
  onSubmitDailyDayType: (e: FormEvent<HTMLFormElement>) => void;
  closureImpact: ClosureImpactResponse | null;
  closureLoading: boolean;
  closureResult: ClosureCancelResult | null;
  selectedClosureRefs: string[];
  onChangeSelectedClosureRefs: Dispatch<SetStateAction<string[]>>;
  onOpenClosureCancelModal: () => void;
  onDownloadClosureCsv: () => void;
  onOpenClosureCheckout: (bookingRef: string) => void;
  onSendSingleClosureNotice: (bookingRef: string) => void;
}

export function DailyDayTypePanel({
  listDate,
  selectedDayType,
  onChangeSelectedDayType,
  selectedPriceType,
  onChangeSelectedPriceType,
  closedNote,
  onChangeClosedNote,
  onChangeIsSelfService,
  selfAllowHourly,
  onChangeSelfAllowHourly,
  selfAllowEquipment,
  onChangeSelfAllowEquipment,
  anySelfEquipmentEnabled,
  ironMode,
  onChangeIronMode,
  ironDate,
  onChangeIronDate,
  ironTime,
  onChangeIronTime,
  savingDailySelf,
  dailySelfError,
  onClearDailySelfError,
  isLoading,
  monthSessionsMap,
  sessions,
  kioskSettings,
  onSubmitDailyDayType,
  closureImpact,
  closureLoading,
  closureResult,
  selectedClosureRefs,
  onChangeSelectedClosureRefs,
  onOpenClosureCancelModal,
  onDownloadClosureCsv,
  onOpenClosureCheckout,
  onSendSingleClosureNotice
}: DailyDayTypePanelProps) {
  return (
    <form onSubmit={onSubmitDailyDayType} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 space-y-4">
      <div className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">{listDate} 日期類型與營業設定</h2>
          <p className="text-xs text-gray-500 mt-0.5">已預約的客人照預約時的價格，新預約才用新的類型</p>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-gray-700">日期類型</label>
          <div className="flex flex-wrap gap-1.5" data-testid="day-type-selector">
            {[
              { id: 'auto', label: '自動（依星期與時段）' },
              { id: 'weekday', label: '平日' },
              { id: 'holiday', label: '假日' },
              { id: 'self', label: '半自助' },
              { id: 'closed', label: '公休' }
            ].map((opt) => {
              const active = selectedDayType === opt.id;
              if (opt.id === 'self') {
                return (
                  <label
                    key={opt.id}
                    data-testid="day-type-opt-self"
                    className={`cursor-pointer px-3 py-1.5 rounded-xl border text-xs font-bold transition select-none ${
                      active
                        ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      data-testid="daily-self-service-toggle"
                      className="sr-only"
                      checked={selectedDayType === 'self'}
                      onChange={(e) => {
                        const next = e.target.checked ? 'self' : 'auto';
                        if (next === 'self' && selectedDayType !== 'self' && !selfAllowEquipment && anySelfEquipmentEnabled) {
                          onChangeSelfAllowEquipment(true);
                        }
                        onChangeSelectedDayType(next);
                        onChangeIsSelfService(next === 'self');
                        onClearDailySelfError();
                      }}
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              }
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`day-type-opt-${opt.id}`}
                  onClick={() => {
                    onChangeSelectedDayType(opt.id);
                    onChangeIsSelfService(false);
                    onClearDailySelfError();
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                    active
                      ? opt.id === 'closed'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-[#8B5B43] text-white border-[#8B5B43]'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {(selectedDayType === 'self' || selectedDayType === 'closed') && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-gray-700">價格比照</label>
            <select
              data-testid="price-type-select"
              value={selectedPriceType}
              onChange={(e) => onChangeSelectedPriceType(e.target.value)}
              className="w-full sm:w-64 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
            >
              <option value="">依星期</option>
              <option value="weekday">平日</option>
              <option value="holiday">假日</option>
            </select>
            {selectedDayType === 'self' && (
              <div className="space-y-1 text-xs text-gray-600">
                <p>決定這天要套用「平日半自助價」或「假日半自助價」（平常選依星期即可）。</p>
                <Link
                  to="/admin/settings"
                  data-testid="self-price-settings-link"
                  className="font-bold text-[#8B5B43] hover:underline inline-block"
                >
                  前往系統設定修改全店半自助預設價 →
                </Link>
              </div>
            )}
          </div>
        )}

        {selectedDayType === 'self' && !isLoading && (monthSessionsMap[listDate] || 0) === 0 && sessions.length === 0 && (
          <div
            data-testid="self-day-no-sessions-warning"
            className="bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold rounded-xl px-3.5 py-2.5 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              提醒：{listDate} 尚未建立任何營業時段，顧客端月曆會顯示灰掉無法點選，請先至上方建立營業時段。
            </span>
          </div>
        )}

        {selectedDayType === 'closed' && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-gray-700">給顧客看的說明（最多 60 字）</label>
            <input
              type="text"
              maxLength={60}
              data-testid="closed-note-input"
              value={closedNote}
              onChange={(e) => onChangeClosedNote(e.target.value)}
              placeholder="例如：設備維修、員工旅遊"
              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
            />
          </div>
        )}
      </div>

      {dailySelfError && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl px-3 py-2">
          {dailySelfError}
        </div>
      )}

      {selectedDayType === 'self' ? (
        <div className="space-y-4 pt-2 border-t border-gray-100">
          <div className="space-y-2 text-sm">
            <div className="font-semibold text-gray-700">開放方案</div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-gray-800 font-medium">
                <input type="checkbox" checked readOnly className="w-4 h-4 accent-[#8B5B43]" />
                <span>不限時（沿用上方價格）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-gray-800 font-medium">
                <input
                  type="checkbox"
                  data-testid="daily-self-allow-hourly-toggle"
                  checked={selfAllowHourly}
                  onChange={(e) => onChangeSelfAllowHourly(e.target.checked)}
                  className="w-4 h-4 accent-[#8B5B43]"
                />
                <span>一般計時</span>
                <span className="text-xs text-gray-400">可只預約幾個小時</span>
              </label>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-gray-700">開放加租智能板</div>
                <div className="text-xs text-gray-400">價格和數量在「智能板庫存管理」設定。</div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  data-testid="daily-self-allow-equipment-toggle"
                  checked={selfAllowEquipment}
                  onChange={(e) => onChangeSelfAllowEquipment(e.target.checked)}
                  className="w-4 h-4 accent-[#8B5B43]"
                />
                <span className="text-xs font-bold text-gray-700">{selfAllowEquipment ? '已開放' : '未開放'}</span>
              </label>
            </div>
            {selfAllowEquipment && !anySelfEquipmentEnabled && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span>目前沒有任何一款智能板在半自助日開放租借，顧客端仍看不到板子。</span>
                <a href="/admin/equipment" className="font-bold text-[#8B5B43] underline shrink-0">
                  前往智能板庫存管理 →
                </a>
              </div>
            )}
            {!selfAllowEquipment && anySelfEquipmentEnabled && (
              <div
                data-testid="self-day-equipment-disabled-hint"
                className="bg-amber-50/70 border border-amber-200 text-amber-800 text-xs rounded-xl px-3 py-2"
              >
                店內已有智能板開放半自助租借，若要讓顧客在這天租板，請勾選上方開關並儲存。
              </div>
            )}
          </div>

          <div className="space-y-2 text-sm">
            <div className="font-semibold text-gray-700">熨燙時間</div>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'today', label: '當日下午' },
                { id: 'next', label: '隔日' },
                { id: 'date', label: '指定日期' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`iron-mode-${opt.id}`}
                  onClick={() => onChangeIronMode(opt.id)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                    ironMode === opt.id
                      ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {ironMode === 'date' && (
              <input
                type="date"
                min={listDate}
                value={ironDate}
                onChange={(e) => onChangeIronDate(e.target.value)}
                className="mt-1 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
              />
            )}
            <div className="pt-1 space-y-1.5">
              <div className="text-xs font-semibold text-gray-700">預計熨燙時間（選填，例如 17:00）</div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="time"
                  data-testid="daily-iron-time-input"
                  value={ironTime}
                  onChange={(e) => onChangeIronTime(e.target.value)}
                  className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-mono"
                />
                {[
                  { val: '', label: '不指定' },
                  { val: '16:00', label: '16:00' },
                  { val: '17:00', label: '17:00' },
                  { val: '18:00', label: '18:00' }
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    data-testid={`daily-iron-time-preset-${preset.val || 'none'}`}
                    onClick={() => onChangeIronTime(preset.val)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition ${
                      ironTime === preset.val
                        ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-gray-500">預覽：顧客在預約頁會看到的說明卡</div>
              <Link
                to="/admin/kiosk?tab=guide#sec-self-rule-copy"
                data-testid="sessions-edit-self-rule-link"
                className="text-xs font-bold text-[#8B5B43] hover:underline shrink-0"
              >
                編輯說明卡文字 →
              </Link>
            </div>
            <div className="max-w-sm">
              <SelfServiceInfoCard
                ruleConfig={kioskSettings.guide_config}
                cashOpen={Boolean(kioskSettings.self_cash_open)}
                ironText={buildIronText({
                  iron_mode: ironMode,
                  iron_date: ironDate,
                  iron_time: ironTime.trim() || null,
                  date: listDate
                })}
                ironMode={ironMode}
                ironDate={ironDate}
                ironTime={ironTime.trim() || null}
                earlyMinutes={kioskSettings.early_minutes}
                deadlineHour={kioskSettings.prepay_deadline_hour}
                showPaymentLine
              />
            </div>
          </div>
        </div>
      ) : selectedDayType === 'closed' ? (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
          臨時公休：這天會停止接受新預約，且報到機不開門。已存在的預約不受影響，請於下方處理。
        </div>
      ) : (
        <div className="text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-xl p-3">
          一般營業日：照設定的平假日價格和不限時開關運作，顧客現場報到、離場結帳。
        </div>
      )}

      <button
        type="submit"
        disabled={savingDailySelf}
        data-testid="save-daily-self-service-btn"
        className="w-full bg-sg-brown hover:bg-sg-brown-hover text-white font-medium py-3 rounded-xl transition-all shadow-sm disabled:opacity-50"
      >
        {savingDailySelf ? '儲存中...' : `儲存 ${listDate} 日期與營業設定`}
      </button>

      <ClosureImpactPanel
        listDate={listDate}
        closureImpact={closureImpact}
        closureLoading={closureLoading}
        closureResult={closureResult}
        selectedClosureRefs={selectedClosureRefs}
        onChangeSelectedClosureRefs={onChangeSelectedClosureRefs}
        onOpenCancelModal={onOpenClosureCancelModal}
        onDownloadCsv={onDownloadClosureCsv}
        onOpenCheckout={onOpenClosureCheckout}
        onSendSingleNotice={onSendSingleClosureNotice}
      />
    </form>
  );
}
