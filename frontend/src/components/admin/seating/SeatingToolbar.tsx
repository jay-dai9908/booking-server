import type { RefObject } from 'react';
import {
  AlertTriangle,
  Sparkles,
  Plus,
  ChevronDown,
  Calendar,
  Monitor,
  DoorOpen
} from 'lucide-react';
import SegmentedTabs from '../SegmentedTabs';
import Button from '../../customer/Button';
import DateStrip from '../../customer/DateStrip';
import MonthBar from '../../customer/MonthBar';
import MonthCalendar from '../../customer/MonthCalendar';
import MiniMap from '../floor/MiniMap';
import AlertList from '../floor/AlertList';
import { formatTimeHHmm } from '@shared/time.js';
import { parseYMD } from '../../../utils/customer/pricing';
import { FLOOR_OFFLINE_MSG } from '../../../contexts/FloorOfflineContext';
import type { FloorAlert, FloorLayout, FloorTable } from '@shared/types/floor.js';
import type { ActiveDisplayMsgState, SeatingFilterMode, SeatingTabId } from './seatingTypes';

export interface SeatingToolbarProps {
  floorOffline: boolean;
  lastOkAt: string | null;
  getServerNow: () => Date;
  toastMessage: string | null;
  selectedDate: string;
  todayStr: string;
  showDatePicker: boolean;
  onToggleDatePicker: () => void;
  isMonthExpanded: boolean;
  onToggleMonthExpanded: () => void;
  calendarMonth: Date;
  onChangeCalendarMonth: (d: Date) => void;
  sessionsByDate: Record<string, Array<Record<string, unknown>>>;
  adminDateItems: Array<{ dateStr: string; state: string }>;
  onSelectSeatingDate: (newDate: string) => void;
  inUsePax: number;
  pendingPax: number;
  emptySeatCount: number;
  waitPax: number;
  activeTab: SeatingTabId;
  onTabChange: (tab: SeatingTabId) => void;
  isSelfServiceDay: boolean;
  onOpenKioskQuick: () => void;
  activeDisplayMsg: ActiveDisplayMsgState | null;
  onClearDisplayMessage: () => void;
  onOpenPushDisplayMsg: () => void;
  onOpenForceAdd: () => void;
  alerts: FloorAlert[];
  pendingCount: number;
  filterMode: SeatingFilterMode;
  onChangeFilterMode: (mode: SeatingFilterMode) => void;
  mobileStickyHeaderRef: RefObject<HTMLDivElement>;
  isMobileAlertsOpen: boolean;
  onToggleMobileAlerts: () => void;
  onSelectAlert: (al: FloorAlert) => void;
  onMarkNoShow: (bookingRef: string) => void;
  onMarkLeftAll: (bookingRef: string) => void;
  layout: Partial<FloorLayout>;
  seatStatesMap: Record<string, unknown>;
  activeMobileTableId: number | null;
  onMiniMapTableClick: (table: FloorTable) => void;
}

export function SeatingToolbar(props: SeatingToolbarProps) {
  const filterChips: Array<{ key: SeatingFilterMode; label: string }> = [
    { key: 'all', label: '全部' },
    { key: 'alert', label: `需要注意 ${props.alerts.length ? props.alerts.length : ''}` },
    { key: 'pending', label: `待入座 ${props.pendingCount}` },
    { key: 'empty', label: `空位 ${props.emptySeatCount}` }
  ];

  const tabs = [
    { id: 'list', label: '名單' },
    { id: 'floor', label: '平面圖' },
    { id: 'timeline', label: '時間軸' }
  ];

  return (
    <>
      {props.floorOffline && (
        <div
          data-testid="floor-offline-banner"
          className="sticky top-0 z-40 rounded-2xl bg-sg-danger text-white px-4 py-2.5 shadow-md text-[13px] font-bold flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>連線中斷，資料停在 {formatTimeHHmm(props.lastOkAt || props.getServerNow())}。恢復後會自動更新。</span>
        </div>
      )}

      {props.toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-sg-ink text-white px-4 py-2.5 rounded-2xl shadow-lg text-[13px] font-bold flex items-center gap-2 animate-fade-in">
          <Sparkles className="w-4 h-4 text-sg-peach" />
          <span>{props.toastMessage}</span>
        </div>
      )}

      <div className="flex items-center justify-between bg-white px-4 py-2.5 rounded-3xl border border-sg-line shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="seating-date-toggle"
            onClick={props.onToggleDatePicker}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-sg-paper/60 border border-sg-line hover:border-sg-brown text-[12px] font-bold text-sg-ink transition cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 text-sg-brown" />
            <span className="font-num">{props.selectedDate}</span>
            <ChevronDown className={`w-3.5 h-3.5 text-sg-muted transition-transform ${props.showDatePicker ? 'rotate-180' : ''}`} />
          </button>
          {props.selectedDate !== props.todayStr && (
            <button
              type="button"
              data-testid="seating-back-today-btn"
              onClick={() => props.onSelectSeatingDate(props.todayStr)}
              className="text-[11px] px-2.5 py-1 rounded-xl bg-sg-honey-soft text-sg-honey font-bold hover:underline cursor-pointer"
            >
              回到今天
            </button>
          )}
        </div>
      </div>

      {props.showDatePicker && (
        <div data-testid="seating-date-picker-card" className="bg-white p-4 rounded-3xl border border-sg-line shadow-sm space-y-3 animate-fade-in">
          <MonthBar
            selectedDate={props.selectedDate}
            isExpanded={props.isMonthExpanded}
            onToggleExpand={props.onToggleMonthExpanded}
            calendarMonth={props.calendarMonth}
            onChangeCalendarMonth={(val) => {
              props.onChangeCalendarMonth((typeof val === 'string' ? parseYMD(`${val}-01`) : val) as Date);
            }}
          />
          {props.isMonthExpanded ? (
            <MonthCalendar
              selectedDate={props.selectedDate}
              currentMonth={props.calendarMonth}
              sessionsByDate={props.sessionsByDate}
              allowPast
              allowClosed
              onSelectDate={props.onSelectSeatingDate}
            />
          ) : (
            <DateStrip
              dates={props.adminDateItems}
              selectedDate={props.selectedDate}
              allowClosed
              onSelectDate={props.onSelectSeatingDate}
              onVisibleMonthChange={(dStr) => props.onChangeCalendarMonth(parseYMD(dStr) as Date)}
            />
          )}
        </div>
      )}

      <div className="hidden lg:flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-2xl border border-sg-line shadow-xs">
        <div className="min-w-0">
          <div className="text-[12.5px] text-sg-muted truncate">
            全店使用中 <span className="font-bold text-sg-ink font-num">{props.inUsePax}</span> 位 · 待入座 <span className="font-bold text-sg-ink font-num">{props.pendingPax}</span> 位 · 空位 <span className="font-bold text-sg-ink font-num">{props.emptySeatCount}</span> 個
            {props.waitPax > 0 && <span className="ml-2 font-bold text-sg-brown font-num">· 等待區 {props.waitPax} 位</span>}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <SegmentedTabs tabs={tabs} activeTab={props.activeTab} onChange={(t) => props.onTabChange(t as SeatingTabId)} />
          {props.isSelfServiceDay && (
            <Button variant="secondary" size="sm" data-testid="seating-kiosk-btn" onClick={props.onOpenKioskQuick}>
              <DoorOpen className="w-4 h-4 mr-1 text-sg-brown" />
              報到機
            </Button>
          )}
          {props.activeDisplayMsg ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={props.floorOffline}
              title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              data-testid="seating-clear-display-msg-btn"
              onClick={props.onClearDisplayMessage}
              className="border-sg-honey bg-sg-honey-soft text-sg-honey-ink"
            >
              <Monitor className="w-4 h-4 mr-1" />
              收回顯示屏訊息
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={props.floorOffline}
              title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              data-testid="seating-push-display-msg-btn"
              onClick={props.onOpenPushDisplayMsg}
            >
              <Monitor className="w-4 h-4 mr-1 text-sg-brown" />
              推到顯示屏
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={props.floorOffline}
            title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
            onClick={props.onOpenForceAdd}
          >
            <Plus className="w-4 h-4 mr-1 text-sg-brown" />
            現場加人
          </Button>
        </div>
      </div>

      <div className="hidden lg:flex items-center gap-2 overflow-x-auto pb-1">
        {filterChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => props.onChangeFilterMode(chip.key)}
            className={`px-3 py-1.5 rounded-2xl text-[12px] font-bold whitespace-nowrap transition border ${
              props.filterMode === chip.key
                ? 'bg-sg-brown text-white border-sg-brown'
                : 'bg-white text-sg-ink border-sg-line hover:border-sg-muted'
            }`}
          >
            {chip.label}
          </button>
        ))}
        {props.activeTab === 'timeline' && (
          <span className="text-[11px] text-sg-muted whitespace-nowrap shrink-0 ml-1">時間軸不篩選</span>
        )}
      </div>

      <div
        ref={props.mobileStickyHeaderRef}
        className="lg:hidden sticky top-0 z-20 bg-sg-bg/95 backdrop-blur-md pt-2 pb-2 space-y-2 border-b border-sg-line/50 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedTabs tabs={tabs} activeTab={props.activeTab} onChange={(t) => props.onTabChange(t as SeatingTabId)} />
          <div className="flex items-center gap-1.5 flex-wrap">
            {props.isSelfServiceDay && (
              <Button variant="secondary" size="sm" data-testid="seating-mobile-kiosk-btn" onClick={props.onOpenKioskQuick}>
                <DoorOpen className="w-4 h-4 mr-0.5 text-sg-brown" />
                報到機
              </Button>
            )}
            {props.activeDisplayMsg ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={props.floorOffline}
                title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                data-testid="seating-mobile-clear-display-msg-btn"
                onClick={props.onClearDisplayMessage}
                className="border-sg-honey bg-sg-honey-soft text-sg-honey-ink"
              >
                <Monitor className="w-4 h-4 mr-0.5" />
                收回訊息
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                disabled={props.floorOffline}
                title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
                data-testid="seating-mobile-push-display-msg-btn"
                onClick={props.onOpenPushDisplayMsg}
              >
                <Monitor className="w-4 h-4 mr-0.5 text-sg-brown" />
                推到顯示屏
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={props.floorOffline}
              title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
              onClick={props.onOpenForceAdd}
            >
              <Plus className="w-4 h-4 mr-0.5 text-sg-brown" />
              加人
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {filterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => props.onChangeFilterMode(chip.key)}
              className={`px-3 py-1 rounded-2xl text-[12px] font-bold whitespace-nowrap transition border ${
                props.filterMode === chip.key
                  ? 'bg-sg-brown text-white border-sg-brown'
                  : 'bg-white text-sg-ink border-sg-line'
              }`}
            >
              {chip.label}
            </button>
          ))}
          {props.activeTab === 'timeline' && (
            <span className="text-[11px] text-sg-muted whitespace-nowrap shrink-0 ml-1">時間軸不篩選</span>
          )}
        </div>

        {props.alerts.length > 0 && (
          <div className="rounded-2xl bg-sg-honey-soft/50 border border-sg-honey/40 overflow-hidden">
            <button
              type="button"
              data-testid="mobile-alerts-toggle"
              onClick={props.onToggleMobileAlerts}
              className="w-full px-3 py-2 flex items-center justify-between text-left"
            >
              <span className="flex items-center gap-1.5 text-sg-honey-ink font-bold text-[12px]">
                <AlertTriangle className="w-3.5 h-3.5 text-sg-honey" />
                <span>需要注意 {props.alerts.length}</span>
              </span>
              <ChevronDown className={`w-4 h-4 text-sg-honey transition-transform ${props.isMobileAlertsOpen ? 'rotate-180' : ''}`} />
            </button>
            {props.isMobileAlertsOpen && (
              <div className="px-2.5 pb-2.5 max-h-[240px] overflow-y-auto" data-testid="mobile-alerts-list">
                <AlertList
                  alerts={props.alerts}
                  disabled={props.floorOffline}
                  disabledMessage={FLOOR_OFFLINE_MSG}
                  onSelectAlert={props.onSelectAlert}
                  onMarkNoShow={props.onMarkNoShow}
                  onMarkLeftAll={props.onMarkLeftAll}
                />
              </div>
            )}
          </div>
        )}

        {props.activeTab === 'floor' && (
          <div className="pt-1">
            <MiniMap
              layout={props.layout}
              seatStates={props.seatStatesMap}
              activeTableId={props.activeMobileTableId}
              onTableClick={props.onMiniMapTableClick}
              waitingPaxCount={props.waitPax}
              waitPax={props.waitPax}
            />
          </div>
        )}
      </div>
    </>
  );
}
