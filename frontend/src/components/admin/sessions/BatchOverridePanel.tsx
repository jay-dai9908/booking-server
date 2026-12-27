import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Sparkles } from 'lucide-react';

interface BatchOverridePanelProps {
  batchMode: 'selected' | 'range';
  onChangeBatchMode: (mode: 'selected' | 'range') => void;
  selectedDates: string[];
  monthSessionsMap: Record<string, number>;
  batchStartDate: string;
  onChangeBatchStartDate: (val: string) => void;
  batchEndDate: string;
  onChangeBatchEndDate: (val: string) => void;
  batchHourly: string;
  onChangeBatchHourly: (val: string) => void;
  batchClearHourly: boolean;
  onChangeBatchClearHourly: (checked: boolean) => void;
  batchUnlimited: string;
  onChangeBatchUnlimited: (val: string) => void;
  batchClearUnlimited: boolean;
  onChangeBatchClearUnlimited: (checked: boolean) => void;
  batchAllowUnlimited: 'unchanged' | 'true' | 'false';
  onChangeBatchAllowUnlimited: (val: 'unchanged' | 'true' | 'false') => void;
  batchDayType: string;
  onChangeBatchDayType: (val: string) => void;
  batchPriceType: string;
  onChangeBatchPriceType: (val: string) => void;
  batchClosedNote: string;
  onChangeBatchClosedNote: (val: string) => void;
  batchSelfAllowHourly: boolean;
  onChangeBatchSelfAllowHourly: (checked: boolean) => void;
  batchSelfAllowEquipment: boolean;
  onChangeBatchSelfAllowEquipment: (checked: boolean) => void;
  batchIronMode: string;
  onChangeBatchIronMode: (val: string) => void;
  batchIronDate: string;
  onChangeBatchIronDate: (val: string) => void;
  batchIronTime: string;
  onChangeBatchIronTime: (val: string) => void;
  anySelfEquipmentEnabled: boolean;
  isBatching: boolean;
  onSubmitBatch: (e: FormEvent<HTMLFormElement>) => void;
}

export function BatchOverridePanel({
  batchMode,
  onChangeBatchMode,
  selectedDates,
  monthSessionsMap,
  batchStartDate,
  onChangeBatchStartDate,
  batchEndDate,
  onChangeBatchEndDate,
  batchHourly,
  onChangeBatchHourly,
  batchClearHourly,
  onChangeBatchClearHourly,
  batchUnlimited,
  onChangeBatchUnlimited,
  batchClearUnlimited,
  onChangeBatchClearUnlimited,
  batchAllowUnlimited,
  onChangeBatchAllowUnlimited,
  batchDayType,
  onChangeBatchDayType,
  batchPriceType,
  onChangeBatchPriceType,
  batchClosedNote,
  onChangeBatchClosedNote,
  batchSelfAllowHourly,
  onChangeBatchSelfAllowHourly,
  batchSelfAllowEquipment,
  onChangeBatchSelfAllowEquipment,
  batchIronMode,
  onChangeBatchIronMode,
  batchIronDate,
  onChangeBatchIronDate,
  batchIronTime,
  onChangeBatchIronTime,
  anySelfEquipmentEnabled,
  isBatching,
  onSubmitBatch
}: BatchOverridePanelProps) {
  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-600" />
          批次修改價格覆蓋
        </h2>
      </div>
      <p className="text-xs text-gray-500 mb-4">
        若要管理有檔期名稱、可隨時編輯或提早結束的促銷區間，建議使用上方「期間特價／促銷檔期」。
      </p>

      <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl mb-4 text-xs font-semibold">
        <button
          type="button"
          onClick={() => onChangeBatchMode('selected')}
          className={`flex-1 py-1.5 px-2 rounded-lg transition-all ${
            batchMode === 'selected' ? 'bg-white text-gray-900 shadow-2xs font-bold' : 'text-gray-500 hover:text-gray-800'
          }`}
        >
          套用月曆已選 ({selectedDates.length} 天)
        </button>
        <button
          type="button"
          onClick={() => onChangeBatchMode('range')}
          className={`flex-1 py-1.5 px-2 rounded-lg transition-all ${
            batchMode === 'range' ? 'bg-white text-gray-900 shadow-2xs font-bold' : 'text-gray-500 hover:text-gray-800'
          }`}
        >
          自訂起訖日期
        </button>
      </div>

      <form onSubmit={onSubmitBatch} className="space-y-4">
        {batchMode === 'selected' ? (
          <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3 text-xs text-amber-900">
            <span className="font-bold">將套用至上方月曆勾選的日期：</span>
            {selectedDates.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {selectedDates.map((d) => (
                  <span key={d} className="bg-white border border-amber-200/90 px-1.5 py-0.5 rounded text-[12px] font-mono font-medium shadow-2xs">
                    {d}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-red-500 font-medium">尚未在月曆上勾選任何日期，請先至上方月曆勾選日期</p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1.5">開始日期</label>
              <input
                type="date"
                required
                value={batchStartDate}
                onChange={(e) => {
                  onChangeBatchStartDate(e.target.value);
                  if (e.target.value > batchEndDate) onChangeBatchEndDate(e.target.value);
                }}
                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-gray-900 focus:outline-none transition-all text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1.5">結束日期</label>
              <input
                type="date"
                required
                min={batchStartDate}
                value={batchEndDate}
                onChange={(e) => onChangeBatchEndDate(e.target.value)}
                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-gray-900 focus:outline-none transition-all text-sm"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-gray-700">每小時價格</label>
            <input
              type="number"
              data-testid="batch-hourly-input"
              disabled={batchClearHourly}
              value={batchHourly}
              onChange={(e) => onChangeBatchHourly(e.target.value)}
              placeholder="留空＝不變"
              className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-gray-900 focus:outline-none transition-all text-sm disabled:bg-gray-100 disabled:text-gray-400"
            />
            {!batchClearHourly && String(batchHourly).trim() === '' && (
              <p className="text-[11px] text-gray-500">留空＝不變</p>
            )}
            <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer select-none pt-0.5">
              <input
                type="checkbox"
                data-testid="batch-clear-hourly"
                checked={batchClearHourly}
                onChange={(e) => {
                  onChangeBatchClearHourly(e.target.checked);
                  if (e.target.checked) onChangeBatchHourly('');
                }}
                className="w-3.5 h-3.5 accent-[#8B5B43]"
              />
              <span>清除特價（改回全店價格）</span>
            </label>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-gray-700">不限時價格</label>
            <input
              type="number"
              data-testid="batch-unlimited-input"
              disabled={batchClearUnlimited}
              value={batchUnlimited}
              onChange={(e) => onChangeBatchUnlimited(e.target.value)}
              placeholder="留空＝不變"
              className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-gray-900 focus:outline-none transition-all text-sm disabled:bg-gray-100 disabled:text-gray-400"
            />
            {!batchClearUnlimited && String(batchUnlimited).trim() === '' && (
              <p className="text-[11px] text-gray-500">留空＝不變</p>
            )}
            <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer select-none pt-0.5">
              <input
                type="checkbox"
                data-testid="batch-clear-unlimited"
                checked={batchClearUnlimited}
                onChange={(e) => {
                  onChangeBatchClearUnlimited(e.target.checked);
                  if (e.target.checked) onChangeBatchUnlimited('');
                }}
                className="w-3.5 h-3.5 accent-[#8B5B43]"
              />
              <span>清除特價（改回全店價格）</span>
            </label>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-sm font-semibold text-gray-700">不限時</div>
          <div className="flex flex-wrap gap-2" data-testid="batch-allow-unlimited-group">
            {([
              { id: 'unchanged', label: '不變' },
              { id: 'true', label: '開放' },
              { id: 'false', label: '不開放' }
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`batch-allow-unlimited-${opt.id}`}
                onClick={() => onChangeBatchAllowUnlimited(opt.id)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition ${
                  batchAllowUnlimited === opt.id
                    ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 space-y-2.5">
          <div className="space-y-1.5">
            <label className="block text-sm font-bold text-gray-800">日期類型</label>
            <select
              data-testid="batch-day-type-select"
              value={batchDayType}
              onChange={(e) => {
                const nextType = e.target.value;
                onChangeBatchDayType(nextType);
                if (nextType === 'self' && anySelfEquipmentEnabled) {
                  onChangeBatchSelfAllowEquipment(true);
                }
              }}
              className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-800"
            >
              <option value="unchanged">不變</option>
              <option value="auto">自動（依星期與時段）</option>
              <option value="weekday">平日</option>
              <option value="holiday">假日</option>
              <option value="self">半自助日</option>
              <option value="closed">公休</option>
            </select>
          </div>
          {(batchDayType === 'self' || batchDayType === 'closed') && (
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-gray-700">價格比照</label>
              <select
                data-testid="batch-price-type-select"
                value={batchPriceType}
                onChange={(e) => onChangeBatchPriceType(e.target.value)}
                className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
              >
                <option value="">依星期</option>
                <option value="weekday">平日</option>
                <option value="holiday">假日</option>
              </select>
              {batchDayType === 'self' && (
                <div className="space-y-1 pt-0.5 text-[11px] text-gray-600">
                  <p>決定這天要套用「平日半自助價」或「假日半自助價」（平常選依星期即可）。</p>
                  <Link
                    to="/admin/settings"
                    data-testid="batch-self-price-settings-link"
                    className="font-bold text-[#8B5B43] hover:underline inline-block"
                  >
                    前往系統設定修改全店半自助預設價 →
                  </Link>
                </div>
              )}
            </div>
          )}
          {batchDayType === 'closed' && (
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-gray-700">給顧客看的說明（最多 60 字）</label>
              <input
                type="text"
                maxLength={60}
                data-testid="batch-closed-note-input"
                value={batchClosedNote}
                onChange={(e) => onChangeBatchClosedNote(e.target.value)}
                placeholder="例如：設備維修、員工旅遊"
                className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
              />
            </div>
          )}
          {batchDayType === 'self' && (
            <div className="space-y-2.5 pt-1 text-xs">
              {batchMode === 'selected' && (() => {
                const missingDates = selectedDates.filter((d) => (monthSessionsMap[d] || 0) === 0);
                if (missingDates.length === 0) return null;
                return (
                  <div
                    data-testid="batch-self-no-sessions-warning"
                    className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg px-2.5 py-2 flex items-start gap-2 font-medium"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      提醒：所選日期中有 {missingDates.length} 天尚未建立營業時段，顧客端月曆會顯示灰掉無法點選，請記得替這些日期建立營業時段。
                    </span>
                  </div>
                );
              })()}
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-gray-700">
                <input
                  type="checkbox"
                  data-testid="batch-self-allow-hourly-toggle"
                  checked={batchSelfAllowHourly}
                  onChange={(e) => onChangeBatchSelfAllowHourly(e.target.checked)}
                  className="w-4 h-4 accent-[#8B5B43]"
                />
                <span>開放一般計時（可只預約幾個小時）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-gray-700">
                <input
                  type="checkbox"
                  checked={batchSelfAllowEquipment}
                  onChange={(e) => onChangeBatchSelfAllowEquipment(e.target.checked)}
                  className="w-4 h-4 accent-[#8B5B43]"
                />
                <span>開放加租智能板</span>
              </label>
              <div className="space-y-1.5">
                <div className="font-semibold text-gray-700">熨燙時間</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'today', label: '當日下午' },
                    { id: 'next', label: '隔日' },
                    { id: 'date', label: '指定日期' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeBatchIronMode(opt.id)}
                      className={`px-2.5 py-1 rounded-lg border font-bold ${
                        batchIronMode === opt.id
                          ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                          : 'bg-white text-gray-700 border-gray-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {batchIronMode === 'date' && (
                  <input
                    type="date"
                    value={batchIronDate}
                    onChange={(e) => onChangeBatchIronDate(e.target.value)}
                    className="mt-1 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
                  />
                )}
                <div className="pt-1 space-y-1">
                  <div className="font-semibold text-gray-700">預計熨燙時間（選填，例如 17:00）</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="time"
                      data-testid="batch-iron-time-input"
                      value={batchIronTime}
                      onChange={(e) => onChangeBatchIronTime(e.target.value)}
                      className="px-2.5 py-1 bg-white border border-gray-200 rounded-lg text-xs font-mono"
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
                        data-testid={`batch-iron-time-preset-${preset.val || 'none'}`}
                        onClick={() => onChangeBatchIronTime(preset.val)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-bold ${
                          batchIronTime === preset.val
                            ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                            : 'bg-white text-gray-700 border-gray-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          data-testid="batch-submit-btn"
          disabled={isBatching || (batchMode === 'selected' && selectedDates.length === 0)}
          className="w-full bg-sg-brown hover:bg-sg-brown-hover text-white font-medium py-3 rounded-xl transition-all shadow-sm disabled:opacity-50"
        >
          {isBatching ? (
            <div className="w-5 h-5 mx-auto border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : batchMode === 'selected' ? (
            `批次儲存覆蓋 (${selectedDates.length} 天)`
          ) : (
            '批次儲存覆蓋'
          )}
        </button>
      </form>
    </div>
  );
}
