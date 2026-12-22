import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Grid, Sparkles } from 'lucide-react';
import CustomerLayout from '../../components/customer/CustomerLayout';
import AppBar from '../../components/customer/AppBar';
import Pill from '../../components/customer/Pill';
import Button from '../../components/customer/Button';
import { Card } from '../../components/customer/Card';
import MonthBar from '../../components/customer/MonthBar';
import DateStrip from '../../components/customer/DateStrip';
import MonthCalendar from '../../components/customer/MonthCalendar';
import PriceCard from '../../components/customer/PriceCard';
import SlotGrid, { SlotCell } from '../../components/customer/SlotGrid';
import Skeleton from '../../components/customer/Skeleton';
import EmptyState from '../../components/customer/EmptyState';
import { AnnouncementBar } from '../../components/customer/Banners';
import PriceInfoSheet from '../../components/customer/sheets/PriceInfoSheet';
import SelfServiceInfoCard from '../../components/customer/SelfServiceInfoCard';
import GuestLineLoginButton from '../../components/customer/GuestLineLoginButton';
import { useGlobalSettings } from '../../hooks/customer/useGlobalSettings';
import { useDayPricing } from '../../hooks/customer/useDayPricing';
import { useSessions, useSessionRange, useSelfServiceRange, BOOKING_LOOKAHEAD_DAYS } from '../../hooks/customer/useSessions';
import { slotState, meterBeads, dayState } from '../../utils/customer/availability';
import { parseYMD, buildDiscountConfig } from '../../utils/customer/pricing';
import { boardDiscountTexts } from '../../utils/customer/discountText';
import { formatMoney } from '../../utils/customer/format';
import { taipeiToday, taipeiAddDays } from '../../utils/customer/taipeiTime';
import api from '../../api/axios';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { useToast } from '../../components/customer/Toast';

export default function Preview() {
  const isDesktop = useIsDesktop();
  const toast = useToast();
  const todayStr = useMemo(() => taipeiToday(), []);
  const lookaheadEndStr = useMemo(() => taipeiAddDays(todayStr, BOOKING_LOOKAHEAD_DAYS - 1), [todayStr]);

  const [date, setDate] = useState(todayStr);
  const [isMonthExpanded, setIsMonthExpanded] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => parseYMD(todayStr));
  const [isPriceInfoOpen, setIsPriceInfoOpen] = useState(false);
  const [equipmentConfigs, setEquipmentConfigs] = useState([]);
  const [equipmentsLoaded, setEquipmentsLoaded] = useState(false);

  const dateSectionRef = useRef(null);
  const monthBarRef = useRef(null);

  const {
    settings: globalSettings,
    loading: globalLoading,
    error: globalError,
    reload: reloadGlobalSettings,
    hasPricing,
  } = useGlobalSettings();

  const { daily: selectedDaily, dayPricing: selectedDayPricing } = useDayPricing(date, globalSettings);
  const { sessions, loading: sessionsLoading } = useSessions(date, { autoRefresh: true });
  const { sessionsByDate } = useSessionRange(todayStr, lookaheadEndStr);
  const { selfServiceDates, dayInfoByDate } = useSelfServiceRange(todayStr, lookaheadEndStr);

  useEffect(() => {
    api.get(`/equipment/availability?date=${date}`)
      .then((res) => {
        setEquipmentConfigs(res.data?.equipments || []);
        setEquipmentsLoaded(true);
      })
      .catch(() => {
        setEquipmentsLoaded(true);
      });
  }, [date]);

  const isPreviewEnabled = globalSettings?.enable_preview_page !== false;
  const previewDisabledText = globalSettings?.preview_disabled_text || '時段預覽暫停開放';

  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [sessions]);

  const currentDayState = useMemo(() => {
    return dayState(date, sortedSessions, new Date());
  }, [date, sortedSessions]);

  const isClosed = currentDayState === 'closed';

  // Discount config & text
  const discountConfig = useMemo(() => buildDiscountConfig(globalSettings || {}), [globalSettings]);
  const discountTexts = useMemo(() => (hasPricing ? boardDiscountTexts(discountConfig) : null), [hasPricing, discountConfig]);

  // Min hourly rate for smart boards
  const minBoardRate = useMemo(() => {
    const active = equipmentConfigs.filter((e) => e.visibility_status === 'ACTIVE' && e.id !== 'bring_own');
    if (!active.length) return null;
    return Math.min(...active.map((e) => e.hourly_rate));
  }, [equipmentConfigs]);

  const smartBoardSubtext = useMemo(() => {
    if (!hasPricing) {
      return <Skeleton className="h-4 w-32 rounded inline-block" />;
    }
    if (discountTexts) {
      return discountTexts.home;
    }
    if (minBoardRate != null) {
      return `每小時 ${formatMoney(minBoardRate)} 起`;
    }
    if (!equipmentsLoaded) {
      return <Skeleton className="h-4 w-28 rounded inline-block" />;
    }
    return null;
  }, [hasPricing, discountTexts, minBoardRate, equipmentsLoaded]);

  const handleScrollToDateSection = () => {
    const targetEl = monthBarRef.current || dateSectionRef.current;
    if (targetEl) {
      const headerEl = document.querySelector('header');
      const headerHeight = headerEl ? headerEl.offsetHeight : 53;
      const elementTop = targetEl.getBoundingClientRect().top;
      const targetScrollY = elementTop + window.pageYOffset - headerHeight;
      window.scrollTo({
        top: Math.max(0, Math.round(targetScrollY)),
        behavior: 'smooth',
      });
    }
  };

  const bookingReturnPath = date && date !== todayStr ? `/booking?date=${date}` : '/booking';

  const priceCardSection = globalError && !hasPricing ? (
    <EmptyState
      title="暫時抓不到價格"
      description="請檢查網路後重新整理"
      action={<Button size="sm" onClick={reloadGlobalSettings}>重新整理</Button>}
    />
  ) : !hasPricing || !selectedDayPricing ? (
    <Skeleton className="h-[150px] w-full" />
  ) : (
    <PriceCard
      variant="full"
      selectedDate={date}
      dayPricing={selectedDayPricing}
      globalSettings={globalSettings}
      onOpenPriceInfo={() => setIsPriceInfoOpen(true)}
    />
  );

  const isSelfServiceDate = Boolean(selfServiceDates?.[date] || selectedDaily?.is_self_service);
  const selfServiceCardSection = isSelfServiceDate ? (
    <SelfServiceInfoCard
      ruleConfig={selectedDaily?.self_service?.rule_config}
      cashOpen={Boolean(selectedDaily?.self_service?.cash_open)}
      ironText={selectedDaily?.self_service?.iron_text}
      ironMode={selectedDaily?.iron_mode ?? dayInfoByDate?.[date]?.iron_mode}
      ironDate={selectedDaily?.iron_date ?? dayInfoByDate?.[date]?.iron_date}
      ironTime={selectedDaily?.iron_time ?? selectedDaily?.self_service?.iron_time ?? null}
      date={date}
      earlyMinutes={selectedDaily?.self_service?.early_minutes ?? 30}
      deadlineHour={selectedDaily?.self_service?.prepay_deadline_hour ?? 12}
      showPaymentLine
    />
  ) : null;

  const sellPointsCard = (
    <Card gap={12}>
      <div className="flex items-center gap-2">
        <Grid className="w-[18px] h-[18px] text-sg-brown shrink-0" />
        <div className="text-[14px] font-bold text-sg-ink">
          不限板，不限量，時間內任你拼
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Sparkles className="w-[18px] h-[18px] text-sg-brown shrink-0" />
        <div>
          <div className="text-[14px] font-bold text-sg-ink">
            智能板可加租
          </div>
          {smartBoardSubtext && (
            <div className="sg-small">
              {smartBoardSubtext}
            </div>
          )}
        </div>
      </div>
    </Card>
  );

  const handlePreviewSlotClick = (s, state) => {
    if (state === 'full' || state === 'past') return;
    toast.show(`喜歡 ${s.start_time}～${s.end_time} 嗎？請點「加入官方 LINE 預約」保留座位`, {
      type: 'info',
    });
  };

  const renderDatePickerBlock = () => (
    <>
      <div ref={monthBarRef}>
        <MonthBar
          selectedDate={date}
          isExpanded={isMonthExpanded}
          onToggleExpand={() => setIsMonthExpanded((prev) => !prev)}
          calendarMonth={calendarMonth}
          onChangeCalendarMonth={setCalendarMonth}
        />
      </div>

      {isMonthExpanded ? (
        <MonthCalendar
          selectedDate={date}
          currentMonth={calendarMonth}
          sessionsByDate={sessionsByDate}
          selfServiceDates={selfServiceDates}
          dayInfoByDate={dayInfoByDate}
          onSelectDate={(newDate) => {
            setDate(newDate);
            setIsMonthExpanded(false);
          }}
        />
      ) : (
        <DateStrip
          selectedDate={date}
          sessionsByDate={sessionsByDate}
          selfServiceDates={selfServiceDates}
          onSelectDate={setDate}
        />
      )}
    </>
  );

  const renderSlotListBlock = () => {
    if (isClosed) {
      return (
        <EmptyState
          title="這天沒有開放"
          description="可以選有色條的其他日子"
        />
      );
    }
    if (sessionsLoading) {
      return (
        <div className="grid grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="min-h-[76px]" />
          ))}
        </div>
      );
    }
    if (sortedSessions.length > 0) {
      return (
        <SlotGrid>
          {sortedSessions.map((s) => {
            const state = slotState(date, s, new Date());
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
                isSelected={false}
                readOnly={true}
                onClick={state === 'full' || state === 'past' ? undefined : () => handlePreviewSlotClick(s, state)}
              />
            );
          })}
        </SlotGrid>
      );
    }
    return (
      <EmptyState
        title="這天沒有時段"
        description="請選擇其他開放的日期"
      />
    );
  };

  return (
    <CustomerLayout
      desktopWidth="wide"
      header={
        <AppBar
          variant="brandTwoLine"
          subtitle="拼豆時段預覽"
          right={<Pill variant="full">未登入</Pill>}
        />
      }
    >
      {!isPreviewEnabled ? (
        <EmptyState
          title="時段預覽暫停開放"
          description={previewDisabledText}
        />
      ) : isDesktop ? (
        <div className="grid grid-cols-12 gap-6 items-start">
          {/* Desktop Left Column: Calendar + Selected Date Price + Login CTA */}
          <div className="col-span-5 sticky top-24 flex flex-col gap-3 min-w-0">
            {renderDatePickerBlock()}
            {selfServiceCardSection}
            {priceCardSection}
            {sellPointsCard}
            <Card gap={8}>
              <GuestLineLoginButton
                page="preview"
                globalSettings={globalSettings}
                returnPath={bookingReturnPath}
              />
            </Card>
          </div>

          {/* Desktop Right Column: Announcement + Slot Grid */}
          <div className="col-span-7 flex flex-col gap-3 min-w-0" data-testid="preview-date-section">
            {globalSettings?.show_announcement && globalSettings?.announcement_text && (
              <AnnouncementBar text={globalSettings.announcement_text} />
            )}

            <div className="flex items-center justify-between gap-2 bg-sg-paper border border-sg-line rounded-2xl px-4 py-3">
              <div>
                <div className="text-[15px] font-bold text-sg-ink">{date} 時段空位一覽</div>
                <div className="text-[12px] text-sg-muted">點擊時段查看預約提示，預覽僅供參考，請以實際預約為主</div>
              </div>
              {date !== todayStr && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDate(todayStr);
                    setCalendarMonth(parseYMD(todayStr));
                  }}
                >
                  回到今天
                </Button>
              )}
            </div>

            {renderSlotListBlock()}
          </div>
        </div>
      ) : (
        <div className="flex flex-col min-h-[calc(100dvh-53px)]">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 flex-1 pb-8">
            {/* 1. 公告 */}
            {globalSettings?.show_announcement && globalSettings?.announcement_text && (
              <AnnouncementBar text={globalSettings.announcement_text} />
            )}

            {/* 2. 所選日期價格卡（含回到今天捷徑） */}
            <div className="space-y-2">
              {date !== todayStr && (
                <div className="flex items-center justify-between text-[12px] text-sg-muted px-1">
                  <span>目前檢視：{date}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDate(todayStr);
                      setCalendarMonth(parseYMD(todayStr));
                    }}
                    className="font-bold text-sg-brown underline"
                  >
                    回到今天
                  </button>
                </div>
              )}
              {priceCardSection}
            </div>

            {/* 3. 特色卡片：「不限板，不限量…」「智能板可加租」 */}
            {sellPointsCard}

            {/* 4. 主按鈕「加入官方 LINE 預約」，下面是說明文字 */}
            <div className="pt-1">
              <GuestLineLoginButton
                page="preview"
                globalSettings={globalSettings}
                returnPath={bookingReturnPath}
              />
            </div>

            {/* 5. 次要按鈕「先看看空位」 */}
            <Button
              variant="secondary"
              size="sm"
              onClick={handleScrollToDateSection}
              className="w-full"
              data-testid="preview-scroll-to-slots-button"
            >
              先看看空位
            </Button>

            {/* 日期列和時段格（放在下方） */}
            <div
              ref={dateSectionRef}
              className="pt-2 flex flex-col gap-3 min-w-0 min-h-[calc(100dvh-53px)] scroll-mt-16"
              data-testid="preview-date-section"
            >
              {renderDatePickerBlock()}
              {selfServiceCardSection}
              {renderSlotListBlock()}
            </div>
          </div>
        </div>
      )}

      <PriceInfoSheet
        isOpen={isPriceInfoOpen}
        onClose={() => setIsPriceInfoOpen(false)}
        globalSettings={globalSettings}
        dayPricing={selectedDayPricing}
        dateStr={date}
        equipmentConfigs={equipmentConfigs}
        error={globalError}
        onReload={reloadGlobalSettings}
      />
    </CustomerLayout>
  );
}
