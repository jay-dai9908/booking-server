import type { FormEvent } from 'react';
import { addMonths, format, isSameMonth, subMonths } from 'date-fns';
import { AlertTriangle, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, RotateCcw } from 'lucide-react';
import type { DailyRangeItemDto } from '../../../api/sessions';
import HourRangeScrollPicker from '../../HourRangeScrollPicker';
import { toTaipeiDateString } from '@shared/time.js';
import type { BusinessHoursConfig } from './sessionsTypes';

interface SessionCalendarGridProps {
  currentMonth: Date;
  onChangeMonth: (next: Date) => void;
  calendarDays: Date[];
  selectedDates: string[];
  listDate: string;
  monthSessionsMap: Record<string, number>;
  monthDayInfoMap: Record<string, DailyRangeItemDto>;
  businessHours: BusinessHoursConfig;
  startTime: string;
  onChangeStartTime: (val: string) => void;
  endTime: string;
  onChangeEndTime: (val: string) => void;
  maxCapacity: number | string;
  onChangeMaxCapacity: (val: string) => void;
  seatCount: number;
  isSubmitting: boolean;
  onSelectWeekdays: () => void;
  onSelectMonToFri: () => void;
  onSelectWeekends: () => void;
  onSelectUnscheduledDays: () => void;
  onSelectAllMonth: () => void;
  onClearSelected: () => void;
  onDateCellClick: (date: Date) => void;
  onCreateSession: (e: FormEvent<HTMLFormElement>) => void;
}

export function SessionCalendarGrid({
  currentMonth,
  onChangeMonth,
  calendarDays,
  selectedDates,
  listDate,
  monthSessionsMap,
  monthDayInfoMap,
  businessHours,
  startTime,
  onChangeStartTime,
  endTime,
  onChangeEndTime,
  maxCapacity,
  onChangeMaxCapacity,
  seatCount,
  isSubmitting,
  onSelectWeekdays,
  onSelectMonToFri,
  onSelectWeekends,
  onSelectUnscheduledDays,
  onSelectAllMonth,
  onClearSelected,
  onDateCellClick,
  onCreateSession
}: SessionCalendarGridProps) {
  return (
    <div className="xl:col-span-1">
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-200 sticky top-8 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Plus className="w-5 h-5 text-[#8B5B43]" />
            新增時段 (多日批次)
          </h2>
          <span className="text-xs bg-[#FAF4EB] text-[#8B5B43] border border-[#E8DEC8] px-2.5 py-1 rounded-full font-bold">
            已選 {selectedDates.length} 天
          </span>
        </div>

        <form onSubmit={onCreateSession} className="space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-gray-700 flex items-center gap-1.5">
                <CalendarIcon className="w-4 h-4 text-[#8B5B43]" />
                點擊月曆選取日期 (可複選)
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeMonth(subMonths(currentMonth, 1))}
                  className="p-1 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
                  title="上個月"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-bold text-gray-800 tracking-wide px-1">
                  {format(currentMonth, 'yyyy年 MM月')}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeMonth(addMonths(currentMonth, 1))}
                  className="p-1 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
                  title="下個月"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={onSelectWeekdays}
                className="px-2 py-0.5 text-[12px] font-medium bg-[#FAF7F2] text-[#6E5D4F] border border-[#E8DEC8] hover:bg-[#8B5B43] hover:text-white rounded-full transition-all"
              >
                平日 (二~五)
              </button>
              <button
                type="button"
                onClick={onSelectMonToFri}
                className="px-2 py-0.5 text-[12px] font-medium bg-[#FAF7F2] text-[#6E5D4F] border border-[#E8DEC8] hover:bg-[#8B5B43] hover:text-white rounded-full transition-all"
              >
                週一~五
              </button>
              <button
                type="button"
                onClick={onSelectWeekends}
                className="px-2 py-0.5 text-[12px] font-medium bg-[#FAF7F2] text-[#6E5D4F] border border-[#E8DEC8] hover:bg-[#8B5B43] hover:text-white rounded-full transition-all"
              >
                週末 (六~日)
              </button>
              <button
                type="button"
                onClick={onSelectUnscheduledDays}
                className="px-2 py-0.5 text-[12px] font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-600 hover:text-white rounded-full transition-all"
                title="一鍵選取本月尚未排班的未來日期"
              >
                選取未排班日
              </button>
              <button
                type="button"
                onClick={onSelectAllMonth}
                className="px-2 py-0.5 text-[12px] font-medium bg-[#FAF7F2] text-[#6E5D4F] border border-[#E8DEC8] hover:bg-[#8B5B43] hover:text-white rounded-full transition-all"
              >
                全選本月
              </button>
              <button
                type="button"
                onClick={onClearSelected}
                className="px-2 py-0.5 text-[12px] font-medium bg-gray-50 text-gray-500 border border-gray-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 rounded-full transition-all flex items-center gap-0.5"
              >
                <RotateCcw className="w-3 h-3" /> 清空
              </button>
            </div>

            <div className="bg-[#FAF7F2]/60 border border-[#E8DEC8] rounded-2xl p-2.5 select-none">
              <div className="grid grid-cols-7 gap-1 text-center mb-1">
                {['日', '一', '二', '三', '四', '五', '六'].map((dayName, idx) => (
                  <div
                    key={dayName}
                    className={`text-[12px] font-bold py-0.5 ${idx === 0 || idx === 6 ? 'text-[#8B5B43]' : 'text-gray-400'}`}
                  >
                    {dayName}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((date, i) => {
                  const dateStr = format(date, 'yyyy-MM-dd');
                  const isSelected = selectedDates.includes(dateStr);
                  const isCurrentMonth = isSameMonth(date, currentMonth);
                  const isPast = dateStr < toTaipeiDateString(new Date());
                  const isViewingList = dateStr === listDate;
                  const sessionCount = monthSessionsMap[dateStr] || 0;
                  const dayInfo = monthDayInfoMap[dateStr];
                  const typeChar =
                    dayInfo?.day_type === 'closed'
                      ? '休'
                      : dayInfo?.day_type === 'self'
                        ? '半'
                        : dayInfo?.day_type === 'holiday'
                          ? '假'
                          : dayInfo?.day_type === 'weekday'
                            ? '平'
                            : '';
                  const isManualType = dayInfo?.day_type_source === 'manual';
                  const periodName = dayInfo?.price_period_name || '';
                  const typeBadgeClass = isSelected
                    ? 'text-white/90'
                    : dayInfo?.day_type === 'closed'
                      ? 'text-rose-600'
                      : dayInfo?.day_type === 'self'
                        ? 'text-amber-700'
                        : dayInfo?.day_type === 'holiday'
                          ? 'text-orange-600'
                          : 'text-gray-500';

                  return (
                    <div key={i} className="flex justify-center items-center">
                      <button
                        type="button"
                        data-testid={`admin-calendar-day-${dateStr}`}
                        onClick={() => onDateCellClick(date)}
                        className={`relative w-9 h-10 sm:w-10 sm:h-11 rounded-xl text-xs font-semibold transition-all duration-150 flex flex-col items-center justify-center ${
                          !isCurrentMonth
                            ? 'text-gray-300 opacity-40 hover:opacity-80'
                            : isPast
                              ? 'text-gray-400 bg-gray-50/60 hover:bg-gray-100'
                              : isSelected
                                ? 'bg-sg-brown text-white shadow-sm font-bold scale-[1.03]'
                                : 'text-gray-700 hover:bg-amber-50 hover:text-amber-900'
                        } ${isViewingList ? 'ring-2 ring-amber-500 ring-offset-1' : ''}`}
                        title={`${dateStr}${typeChar ? ` [${typeChar}${isManualType ? '・手動' : ''}]` : ''}${periodName ? `【檔期：${periodName}】` : ''}${sessionCount > 0 ? ` (已建立 ${sessionCount} 個時段)` : ''}${isViewingList ? ' [右側時段列表檢視中]' : ''}`}
                      >
                        {periodName && (
                          <span
                            data-testid={`period-dot-${dateStr}`}
                            className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-violet-600"
                          />
                        )}
                        {isManualType && (
                          <span
                            data-testid={`manual-dot-${dateStr}`}
                            className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-500"
                          />
                        )}
                        <span className="leading-none">{format(date, 'd')}</span>
                        <div className="flex items-center gap-0.5 mt-0.5">
                          {typeChar && (
                            <span className={`text-[10px] leading-none font-bold ${typeBadgeClass}`}>
                              {typeChar}
                            </span>
                          )}
                          {sessionCount > 0 && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isSelected ? 'bg-emerald-300' : 'bg-emerald-500'
                              }`}
                            />
                          )}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between text-[12px] text-gray-500 px-1">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  已有時段
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-sg-brown inline-block" />
                  已勾選
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded border-2 border-amber-500 inline-block" />
                  右側檢視中
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
                  手動類型
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-600 inline-block" />
                  特價檔期
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <span className="text-xs font-semibold text-gray-500">快速時段預設：</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  data-testid="preset-weekday-btn"
                  onClick={() => {
                    onChangeStartTime(businessHours.weekday.start);
                    onChangeEndTime(businessHours.weekday.end);
                  }}
                  className={`px-2.5 py-1 text-[12px] font-bold rounded-xl border transition-all ${
                    startTime === businessHours.weekday.start && endTime === businessHours.weekday.end
                      ? 'bg-sg-brown text-white border-sg-brown'
                      : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown'
                  }`}
                >
                  平日 {businessHours.weekday.start} 到 {businessHours.weekday.end}
                </button>
                <button
                  type="button"
                  data-testid="preset-saturday-btn"
                  onClick={() => {
                    onChangeStartTime(businessHours.saturday.start);
                    onChangeEndTime(businessHours.saturday.end);
                  }}
                  className={`px-2.5 py-1 text-[12px] font-bold rounded-xl border transition-all ${
                    startTime === businessHours.saturday.start && endTime === businessHours.saturday.end
                      ? 'bg-sg-brown text-white border-sg-brown'
                      : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown'
                  }`}
                >
                  週六 {businessHours.saturday.start} 到 {businessHours.saturday.end}
                </button>
                <button
                  type="button"
                  data-testid="preset-sunday-btn"
                  onClick={() => {
                    onChangeStartTime(businessHours.sunday.start);
                    onChangeEndTime(businessHours.sunday.end);
                  }}
                  className={`px-2.5 py-1 text-[12px] font-bold rounded-xl border transition-all ${
                    startTime === businessHours.sunday.start && endTime === businessHours.sunday.end
                      ? 'bg-sg-brown text-white border-sg-brown'
                      : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown'
                  }`}
                >
                  週日 {businessHours.sunday.start} 到 {businessHours.sunday.end}
                </button>
              </div>
            </div>
            <HourRangeScrollPicker
              startTime={startTime}
              setStartTime={onChangeStartTime}
              endTime={endTime}
              setEndTime={onChangeEndTime}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-semibold text-gray-700">可預約人數</label>
              <span className="text-xs text-gray-400">目前座位數：{seatCount} 個</span>
            </div>
            <input
              type="number"
              min="1"
              data-testid="session-capacity-input"
              value={maxCapacity}
              onChange={(e) => onChangeMaxCapacity(e.target.value)}
              className="w-full px-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-sg-brown"
              placeholder="請輸入可預約人數"
            />
            {parseInt(String(maxCapacity), 10) > seatCount && (
              <p className="mt-1.5 text-xs text-amber-600 font-medium flex items-center gap-1" data-testid="capacity-exceed-warning">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>可預約人數比座位多 {parseInt(String(maxCapacity), 10) - seatCount} 位，可能會有人沒位子坐</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || selectedDates.length === 0}
            className="w-full bg-sg-brown hover:bg-sg-brown-hover text-white font-medium py-3 rounded-xl transition-all shadow-sm disabled:opacity-50 mt-2 flex justify-center items-center gap-2"
          >
            {isSubmitting ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <Plus className="w-4 h-4" />
                確認新增 ({selectedDates.length} 天)
              </>
            )}
          </button>

          {selectedDates.length === 0 && (
            <p className="text-center text-xs text-red-500 font-medium">
              請在月曆上勾選至少一個欲新增時段的日期
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
