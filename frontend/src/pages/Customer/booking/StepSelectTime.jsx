import React, { useState, useMemo, useEffect, useRef } from 'react';
import { AnnouncementBar, SaveBanner, NoticeBox } from '../../../components/customer/Banners';
import StepIndicator from '../../../components/customer/StepIndicator';
import MonthBar from '../../../components/customer/MonthBar';
import DateStrip from '../../../components/customer/DateStrip';
import MonthCalendar from '../../../components/customer/MonthCalendar';
import PlanCards from '../../../components/customer/PlanCards';
import SelfServiceInfoCard from '../../../components/customer/SelfServiceInfoCard';
import { earliestEntry, formatPrepayDeadlineHour } from '../../../../../shared/selfService.js';
import SlotGrid, { SlotCell } from '../../../components/customer/SlotGrid';
import HourChips from '../../../components/customer/HourChips';
import Button from '../../../components/customer/Button';
import { Card, Divider } from '../../../components/customer/Card';
import Pill from '../../../components/customer/Pill';
import Skeleton from '../../../components/customer/Skeleton';
import EmptyState from '../../../components/customer/EmptyState';
import BottomActionBar from '../../../components/customer/BottomActionBar';
import BottomTabBar from '../../../components/customer/BottomTabBar';
import PriceInfoSheet from '../../../components/customer/sheets/PriceInfoSheet';
import { useToast } from '../../../components/customer/Toast';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import {
  parseYMD,
  unlimitedThresholdHours,
  seatPrice,
  DAY_PRICE_LABEL,
} from '../../../utils/customer/pricing';
import {
  isSessionPast,
  slotState,
  meterBeads,
  dayState,
} from '../../../utils/customer/availability';
import { tapSlot, buildUnlimitedOptions, transitionMode } from '../../../utils/customer/selection';
import { formatDateShort, formatMoney, formatMoneyBig, formatTimeRange } from '../../../utils/customer/format';
import { taipeiToday } from '../../../utils/customer/taipeiTime';

export default function StepSelectTime({
  date,
  onChangeDate,
  mode,
  onChangeMode,
  sel,
  onChangeSel,
  arrival,
  onChangeArrival,
  leave,
  onChangeLeave,
  pax = 1,
  globalSettings,
  dayPricing,
  hasPricing = true,
  globalLoading = false,
  globalError = null,
  onReloadPricing,
  sessions = [],
  sessionsLoading = false,
  sessionsByDate = {},
  selfServiceDates = {},
  dayInfoByDate = {},
  daily = null,
  equipmentConfigs = [],
  onNext,
  userRole = 'customer',
}) {
  const toast = useToast();
  const isDesktop = useIsDesktop();
  const [isMonthExpanded, setIsMonthExpanded] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => (date ? parseYMD(date) : new Date()));
  const [isPriceInfoOpen, setIsPriceInfoOpen] = useState(false);
  const dateStripRef = useRef(null);

  // Sync calendar month when date changes
  useEffect(() => {
    if (date) {
      setCalendarMonth(parseYMD(date));
    }
  }, [date]);

  // Pricing values
  const isSelfService = Boolean(daily?.is_self_service);
  const allowHourly = isSelfService ? Boolean(daily?.self_allow_hourly) : true;
  const selfUnlimitedOnly = isSelfService && !allowHourly;
  const hourly = dayPricing?.hourly;
  const cap = dayPricing?.cap;
  const allowUnlimited = isSelfService ? true : (dayPricing?.allowUnlimited ?? true);
  const dayType = dayPricing?.dayType ?? 'weekday';
  const N = useMemo(() => unlimitedThresholdHours({ hourly, cap }), [hourly, cap]);

  // If selected date does not allow unlimited mode, fallback to timed;
  // if self-service date does not allow hourly mode, fallback to unlimited
  useEffect(() => {
    if (!allowUnlimited && mode === 'unlimited') {
      onChangeMode('timed');
      toast.show('這天不開放當日不限時暢玩，已改成計時', { type: 'info' });
    } else if (isSelfService && !allowHourly && mode === 'timed') {
      onChangeSel(null);
      onChangeMode('unlimited');
    }
  }, [allowUnlimited, isSelfService, allowHourly, mode, onChangeMode, onChangeSel, toast]);

  // Today string (Taipei timezone)
  const todayStr = useMemo(() => taipeiToday(), []);

  const isSelectedDateToday = date === todayStr;

  // Sorted sessions for selected date
  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [sessions]);

  const hasSessions = sortedSessions.length > 0;

  // Usable and linked helpers for selection
  const usable = (idx) => {
    if (idx < 0 || idx >= sortedSessions.length) return false;
    const s = sortedSessions[idx];
    const state = slotState(date, s, new Date());
    return state !== 'full' && state !== 'past';
  };

  const linked = (idx) => {
    if (idx < 0 || idx >= sortedSessions.length - 1) return false;
    return sortedSessions[idx].end_time === sortedSessions[idx + 1].start_time;
  };

  const isPast = (idx) => {
    if (idx < 0 || idx >= sortedSessions.length) return true;
    return isSessionPast(date, sortedSessions[idx], new Date());
  };

  // Options for unlimited mode
  const unlimitedOptions = useMemo(() => {
    if (!hasSessions || !allowUnlimited) return { arrivals: [], leavesFor: () => [] };
    return buildUnlimitedOptions(sortedSessions, {
      N,
      usable,
      linked,
      isPast,
      fixedToClose: selfUnlimitedOnly,
    });
  }, [sortedSessions, N, hasSessions, allowUnlimited, selfUnlimitedOnly]);

  const lastTimedSelRef = useRef(sel);
  const lastUnlimitedRef = useRef(arrival != null && leave != null ? { arrival, leave } : null);

  useEffect(() => {
    if (mode === 'timed' && sel) {
      lastTimedSelRef.current = sel;
    }
  }, [mode, sel]);

  useEffect(() => {
    if (mode === 'unlimited' && arrival != null && leave != null) {
      lastUnlimitedRef.current = { arrival, leave };
    }
  }, [mode, arrival, leave]);

  // Default selection for unlimited if not set or invalid
  useEffect(() => {
    if (mode !== 'unlimited' || !allowUnlimited || !unlimitedOptions.arrivals.length) return;

    // Check if arrival is valid
    const validArrivals = unlimitedOptions.arrivals.filter((a) => a.enabled);
    if (!validArrivals.length) return;

    let curArrival = arrival;
    if (curArrival == null || !validArrivals.some((a) => a.index === curArrival)) {
      curArrival = validArrivals[0].index;
      onChangeArrival(curArrival);
    }

    // Check leave
    const leaves = unlimitedOptions.leavesFor(curArrival);
    const validLeaves = leaves.filter((l) => l.enabled);
    if (validLeaves.length > 0) {
      if (leave == null || !validLeaves.some((l) => l.endIndex === leave)) {
        // default to arrival + N if available, or first valid leave (do not greedy-select full day)
        const defaultLeaveIndex = curArrival + N;
        const matched = validLeaves.find((l) => l.endIndex === defaultLeaveIndex);
        const defaultLeave = matched ? matched.endIndex : validLeaves[0].endIndex;
        onChangeLeave(defaultLeave);
      }
    }
  }, [mode, allowUnlimited, unlimitedOptions, arrival, leave, N, onChangeArrival, onChangeLeave]);

  // Slot click handler for timed mode
  const handleSlotClick = (idx) => {
    const s = sortedSessions[idx];
    const state = slotState(date, s, new Date());
    if (state === 'full') {
      toast.show('這個時段已額滿', { type: 'info' });
      return;
    }
    if (state === 'past') {
      toast.show('這個時段已經開始了', { type: 'info' });
      return;
    }

    const res = tapSlot(sel, idx, { usable, linked });
    onChangeSel(res.sel);
  };

  // Switch mode handler
  const handleModeChange = (newMode) => {
    if (newMode === 'timed' && !allowHourly) {
      toast.show('這天僅開放當日不限時暢玩', { type: 'info' });
      return;
    }
    if (newMode === 'unlimited' && !allowUnlimited) {
      toast.show('這天不開放當日不限時暢玩', { type: 'info' });
      return;
    }
    if (newMode === mode) return;

    const res = transitionMode({
      currentMode: mode,
      targetMode: newMode,
      sel,
      arrival,
      leave,
      lastTimedSel: lastTimedSelRef.current,
      lastUnlimited: lastUnlimitedRef.current,
      N,
      unlimitedOptions,
    });

    if (res.lastTimedSel !== undefined) lastTimedSelRef.current = res.lastTimedSel;
    if (res.lastUnlimited !== undefined) lastUnlimitedRef.current = res.lastUnlimited;

    if (newMode === 'unlimited') {
      if (res.arrival != null) onChangeArrival(res.arrival);
      if (res.leave != null) onChangeLeave(res.leave);
      onChangeSel(null);
    } else {
      onChangeSel(res.sel);
      onChangeArrival(null);
      onChangeLeave(null);
    }
    onChangeMode(newMode);
  };

  // Calculate pricing & bottom action bar values
  const timedHours = sel ? sel.end - sel.start + 1 : 0;
  const seatCalc = useMemo(() => {
    if (mode === 'timed') {
      return seatPrice({
        pax,
        hours: timedHours,
        hourly,
        cap,
        allowUnlimited,
        mode: 'timed',
      });
    } else {
      return seatPrice({
        pax,
        hours: leave != null && arrival != null ? leave - arrival : 0,
        hourly,
        cap,
        allowUnlimited,
        mode: 'unlimited',
      });
    }
  }, [mode, pax, timedHours, hourly, cap, allowUnlimited, arrival, leave]);

  // Bottom action bar summary and prices
  let canProceed = false;
  let actionSummary = '';
  let strikePrice = null;
  let finalPrice = 0;

  if (mode === 'timed' && sel) {
    canProceed = true;
    const startStr = sortedSessions[sel.start]?.start_time || '';
    const endStr = sortedSessions[sel.end]?.end_time || '';
    const paxPart = pax > 1 ? ` · ${pax} 位` : '';
    actionSummary = `${startStr} 到 ${endStr} · ${timedHours} 小時${paxPart}`;
    finalPrice = seatCalc.total;
    if (seatCalc.isCapped && seatCalc.capSaving > 0) {
      strikePrice = seatCalc.raw;
    }
  } else if (
    mode === 'unlimited' &&
    arrival != null &&
    leave != null &&
    (!selfUnlimitedOnly || unlimitedOptions.arrivals.some((a) => a.index === arrival && a.enabled))
  ) {
    canProceed = true;
    const startStr = sortedSessions[arrival]?.start_time || '';
    const endStr = sortedSessions[leave - 1]?.end_time || '';
    const paxPart = pax > 1 ? ` · ${pax} 位` : '';
    actionSummary = `${startStr} 到 ${endStr} · 不限時${paxPart}`;
    finalPrice = seatCalc.total;
  }

  // Selected date status
  const currentDayState = useMemo(() => {
    return dayState(date, sortedSessions, new Date());
  }, [date, sortedSessions]);

  const isClosed = currentDayState === 'closed';

  // Subtitle explanation text for unlimited mode
  const unlimitedRuleLine1 = useMemo(() => {
    const dayPrefix = isSelectedDateToday ? '今天' : '這天';
    const typeLabel = dayType === 'special' ? '' : dayType === 'weekend' ? '假日' : '平日';
    return `${dayPrefix}${typeLabel}每小時 ${formatMoney(hourly)}，玩滿 ${N} 小時才會超過不限時價 ${formatMoney(cap)}`;
  }, [isSelectedDateToday, dayType, hourly, N, cap]);

  // Unlimited availability pill status
  const unlimitedPillStatus = useMemo(() => {
    if (arrival == null || leave == null || leave <= arrival) return null;
    const selectedSess = sortedSessions.slice(arrival, leave);
    if (!selectedSess.length) return null;
    const allGood = selectedSess.every((s) => s.remaining_capacity / s.max_capacity >= 0.5);
    const startStr = selectedSess[0].start_time;
    const endStr = selectedSess[selectedSess.length - 1].end_time;
    return {
      variant: allGood ? 'ok' : 'low',
      text: allGood ? `${startStr} 到 ${endStr} 都有空位` : `${startStr} 到 ${endStr} 名額不多`,
    };
  }, [arrival, leave, sortedSessions]);

  const dateSection = (
    <>
      <MonthBar
        selectedDate={date}
        isExpanded={isMonthExpanded}
        onToggleExpand={() => setIsMonthExpanded((prev) => !prev)}
        calendarMonth={calendarMonth}
        onChangeCalendarMonth={setCalendarMonth}
      />

      {isMonthExpanded ? (
        <MonthCalendar
          selectedDate={date}
          currentMonth={calendarMonth}
          sessionsByDate={sessionsByDate}
          selfServiceDates={selfServiceDates}
          dayInfoByDate={dayInfoByDate}
          onSelectDate={(newDate) => {
            onChangeDate(newDate);
            setIsMonthExpanded(false);
          }}
        />
      ) : (
        <DateStrip
          ref={dateStripRef}
          selectedDate={date}
          sessionsByDate={sessionsByDate}
          selfServiceDates={selfServiceDates}
          onSelectDate={onChangeDate}
        />
      )}
    </>
  );

  const selfServiceCardNode = isSelfService ? (
    <SelfServiceInfoCard
      ruleConfig={daily?.self_service?.rule_config}
      cashOpen={Boolean(daily?.self_service?.cash_open)}
      ironText={daily?.self_service?.iron_text}
      ironMode={daily?.iron_mode}
      ironDate={daily?.iron_date}
      ironTime={daily?.iron_time ?? daily?.self_service?.iron_time ?? null}
      date={date}
      earlyMinutes={daily?.self_service?.early_minutes ?? 30}
      deadlineHour={daily?.self_service?.prepay_deadline_hour ?? 12}
      showPaymentLine
    />
  ) : null;

  const mainSelectionContent = isClosed ? (
    <EmptyState
      title={daily?.day_type === 'closed' ? '今日臨時公休' : '這天沒有開放'}
      description={daily?.closed_note || '可以選有色條的其他日子'}
    />
  ) : (
    <>
      {!isDesktop && selfServiceCardNode}
      {isSelfService && daily?.self_service?.transfer_open === false && (
        <div
          data-testid="step1-self-deadline-banner"
          className={
            daily?.self_service?.cash_open
              ? 'rounded-[14px] border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[13px] font-bold text-amber-900 leading-relaxed'
              : 'rounded-[14px] border border-sg-danger/40 bg-sg-danger-soft px-3.5 py-2.5 text-[13px] font-bold text-sg-danger leading-relaxed'
          }
        >
          {daily?.self_service?.cash_open
            ? `已超過線上匯款期限（前一日 ${formatPrepayDeadlineHour(daily?.self_service?.prepay_deadline_hour ?? 12)}），您仍可於最後一步選擇「當天現金結帳」或使用計次不限時卡折抵完成預約。`
            : `已超過付款期限（前一日 ${formatPrepayDeadlineHour(daily?.self_service?.prepay_deadline_hour ?? 12)}）。這天只能全員用計次不限時卡預約，而且不能租智能板；沒有卡的話請選其他日期。`}
        </div>
      )}
      {globalError && !hasPricing ? (
        <EmptyState
          title="暫時抓不到價格"
          description="請檢查網路後重新整理"
          action={<Button size="sm" onClick={onReloadPricing}>重新整理</Button>}
        />
      ) : !hasPricing || !dayPricing ? (
        <div className="grid gap-2 w-full">
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="min-h-[96px] rounded-[16px]" />
            <Skeleton className="min-h-[96px] rounded-[16px]" />
          </div>
          <div className="flex justify-between items-center text-[12px] px-1">
            <Skeleton className="h-4 w-28 rounded" />
            <Skeleton className="h-4 w-16 rounded" />
          </div>
        </div>
      ) : (
        <PlanCards
          mode={mode}
          onChangeMode={handleModeChange}
          hourlyPrice={hourly}
          unlimitedPrice={cap}
          allowHourly={allowHourly}
          allowUnlimited={allowUnlimited}
          dateStr={date}
          dayPricing={dayPricing}
          onOpenPriceInfo={() => setIsPriceInfoOpen(true)}
        />
      )}

      {/* 5. Timed Mode content */}
      {mode === 'timed' && (
        <div className="grid gap-2">
          <div className="sg-small -mb-1">
            每一格是 1 小時，可以連續選多格
          </div>

          {sessionsLoading ? (
            <div className="grid grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
              {Array.from({ length: 9 }).map((_, i) => (
                <Skeleton key={i} className="min-h-[76px]" />
              ))}
            </div>
          ) : hasSessions ? (
            <SlotGrid>
              {sortedSessions.map((s, idx) => {
                const state = slotState(date, s, new Date());
                const isSelected = !!sel && idx >= sel.start && idx <= sel.end;
                const beads = meterBeads(s.remaining_capacity, s.max_capacity);
                return (
                  <SlotCell
                    key={s.session_id || s.id || s.start_time}
                    session={s}
                    startTime={s.start_time}
                    endTime={s.end_time}
                    remaining={s.remaining_capacity}
                    maxCapacity={s.max_capacity}
                    state={state}
                    beads={beads}
                    isSelected={isSelected}
                    onClick={() => handleSlotClick(idx)}
                  />
                );
              })}
            </SlotGrid>
          ) : (
            <EmptyState
              title="這天沒有時段"
              description="請選擇其他開放的日期"
            />
          )}

          {seatCalc.isCapped && seatCalc.capSaving > 0 && (
            <SaveBanner
              message={`已達當日不限時暢玩價：每人最高只收 ${formatMoney(cap)}`}
            />
          )}
        </div>
      )}

      {/* 6. Unlimited Mode content */}
      {mode === 'unlimited' && (
        <div className="grid gap-3">
          <NoticeBox>
            <span><b>當日不限時暢玩封頂價格，</b>中途可離場，我們會為您保留座位。</span>
          </NoticeBox>

          {unlimitedOptions.arrivals.length === 0 || (selfUnlimitedOnly && !unlimitedOptions.arrivals.some((a) => a.enabled)) ? (
            selfUnlimitedOnly ? (
              <EmptyState
                title="這天剩下的時段都額滿或已經開始了"
                description="請選擇其他日期"
              />
            ) : (
              <EmptyState
                title={`這天剩下的時間不夠玩滿 ${N} 小時`}
                description="可以改用計時，玩幾小時算幾小時"
                actionLabel="改用計時"
                onAction={() => handleModeChange('timed')}
              />
            )
          ) : (
            <>
              <div className="grid gap-[6px]">
                <div className="text-[14px] font-bold">預計幾點到？</div>
                <HourChips
                  options={unlimitedOptions.arrivals.map((a) => ({
                    time: a.time,
                    value: a.index,
                    disabled: !a.enabled,
                  }))}
                  selectedValue={arrival}
                  onSelect={(val) => {
                    onChangeArrival(val);
                    const leaves = unlimitedOptions.leavesFor(val).filter((l) => l.enabled);
                    if (leaves.length && (!leave || !leaves.some((l) => l.endIndex === leave))) {
                      onChangeLeave(leaves[leaves.length - 1].endIndex);
                    }
                  }}
                />
              </div>

              {arrival != null && (
                selfUnlimitedOnly ? (
                  <div
                    data-testid="self-unlimited-closing-line"
                    className="rounded-[12px] border border-sg-line/70 bg-sg-paper px-3 py-2 text-[13.5px] font-bold text-sg-ink"
                  >
                    離開時間：玩到打烊 {sortedSessions[sortedSessions.length - 1]?.end_time || ''}
                  </div>
                ) : (
                  <div className="grid gap-[6px]">
                    <div className="text-[14px] font-bold">預計幾點離開？</div>
                    <HourChips
                      options={unlimitedOptions.leavesFor(arrival).map((l) => ({
                        time: l.isClosing ? `玩到打烊 ${l.time}` : l.time,
                        value: l.endIndex,
                        disabled: !l.enabled,
                        isWide: l.isClosing,
                      }))}
                      selectedValue={leave}
                      onSelect={onChangeLeave}
                    />
                    <div className="sg-small mt-1">
                      <div>{unlimitedRuleLine1}</div>
                      <div>未滿 {N} 小時請選「計時」。</div>
                    </div>
                  </div>
                )
              )}

              {unlimitedPillStatus && (
                <div className="flex justify-center mt-1">
                  <Pill variant={unlimitedPillStatus.variant}>
                    {unlimitedPillStatus.text}
                  </Pill>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {isSelfService && (
        (mode === 'timed' && sel && sortedSessions[sel.start]?.start_time) ||
        (mode === 'unlimited' && arrival != null && leave != null && sortedSessions[arrival]?.start_time)
      ) && (
        <div data-testid="self-earliest-entry-hint" className="text-[13px] font-bold text-sg-brown px-1">
          最早可在{' '}
          <span className="font-num">
            {earliestEntry(
              mode === 'timed'
                ? sortedSessions[sel.start]?.start_time
                : sortedSessions[arrival]?.start_time,
              daily?.self_service?.early_minutes ?? 30
            )}
          </span>{' '}
          進場
        </div>
      )}
    </>
  );

  return (
    <>
      {/* 1. Announcement bar */}
      {globalSettings?.show_announcement && globalSettings?.announcement_text && (
        <AnnouncementBar text={globalSettings.announcement_text} />
      )}

      {/* 2. Step Indicator */}
      <StepIndicator currentStep="時段" />

      {isDesktop ? (
        <div className="grid grid-cols-12 gap-6 items-start">
          <div className="col-span-7 flex flex-col gap-3 min-w-0">
            {dateSection}
            {mainSelectionContent}
          </div>

          <div className="col-span-5 sticky top-24 flex flex-col gap-3 min-w-0">
            {selfServiceCardNode}

            <Card gap={10}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[15px] font-bold text-sg-ink">預約時段摘要</span>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  isSelfService ? 'bg-sg-brown-soft text-sg-brown' : 'bg-sg-bg text-sg-muted'
                }`}>
                  {isSelfService ? '半自助日' : '一般營業日'}
                </span>
              </div>

              <div className="text-[13px] text-sg-muted space-y-1">
                <div>日期：<b className="text-sg-ink">{formatDateShort(date)}</b></div>
                <div>
                  時段：{canProceed ? <b className="text-sg-ink font-num">{actionSummary}</b> : '請先從左側選擇時段'}
                </div>
              </div>

              <Divider />

              <div className="flex items-baseline justify-between">
                <span className="text-[13px] text-sg-muted">預估座位費用</span>
                <div className="font-num font-extrabold text-[24px] leading-none text-sg-brown">
                  {!hasPricing || !dayPricing ? (
                    <Skeleton className="h-[24px] w-20" />
                  ) : canProceed ? (
                    <>
                      {strikePrice != null && strikePrice > finalPrice && (
                        <span className="font-num font-semibold text-[14px] text-sg-muted line-through mr-1.5">
                          {formatMoney(strikePrice)}
                        </span>
                      )}
                      <span>{formatMoneyBig(finalPrice)}</span>
                    </>
                  ) : (
                    <span className="text-[16px] text-sg-muted font-semibold">—</span>
                  )}
                </div>
              </div>

              <Button
                variant="primary"
                size="md"
                onClick={onNext}
                disabled={!canProceed || !hasPricing || !dayPricing}
                className="w-full"
              >
                下一步
              </Button>
            </Card>
          </div>
        </div>
      ) : (
        <>
          {dateSection}
          {mainSelectionContent}

          {/* Bottom bar & Bottom tabs */}
          {((canProceed && hasPricing && !!dayPricing) || userRole === 'customer') && (
            <div className="sticky bottom-0 z-40 -mx-4 -mb-5 mt-auto">
              {canProceed && hasPricing && !!dayPricing && (
                <BottomActionBar
                  summary={actionSummary}
                  price={finalPrice}
                  strikePrice={strikePrice}
                  actionLabel="下一步"
                  onAction={onNext}
                  hasTabBarBelow={userRole === 'customer'}
                />
              )}
              {userRole === 'customer' && (
                <BottomTabBar
                  shopEnabled={globalSettings?.shop_enabled !== false && globalSettings?.show_shop_button !== false}
                />
              )}
            </div>
          )}
        </>
      )}

      {/* Price Info Sheet */}
      <PriceInfoSheet
        isOpen={isPriceInfoOpen}
        onClose={() => setIsPriceInfoOpen(false)}
        globalSettings={globalSettings}
        dayPricing={dayPricing}
        dateStr={date}
        equipmentConfigs={equipmentConfigs}
        error={globalError}
        onReload={onReloadPricing}
      />
    </>
  );
}
