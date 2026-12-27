import type { Dispatch, SetStateAction } from 'react';
import { Copy, Grid, QrCode, Search, Share2 } from 'lucide-react';
import type { NavigateFunction } from 'react-router-dom';
import type { HistoryReservationDto } from '../../../api/history';
import Button from '../Button';
import Pill from '../Pill';
import { Card, KV } from '../Card';
import { buildLineShareUrl, buildCompanionGuideText } from '../../../utils/customer/clipboard';
import {
  formatDateShort,
  weekdayChar,
  formatMoney,
  formatBookingRef,
  formatYMD
} from '../../../utils/customer/format';
import { shortBoardName } from '../../../utils/customer/pricing';
import { reservationStatusPill, resolveReservationWindow } from '../../../utils/customer/reservationStatus';
import { formatBoardDetails, isTodayReservation, type ActiveBarcodeData } from './historyFormatters';
import SelfServiceBookingStatus from './SelfServiceBookingStatus';

export interface ReservationDesktopSplitViewProps {
  reservationsCount: number;
  upcomingList: HistoryReservationDto[];
  pastList: HistoryReservationDto[];
  filteredPastList: HistoryReservationDto[];
  pastLimit: number;
  setPastLimit: Dispatch<SetStateAction<number>>;
  resSearch: string;
  setResSearch: (q: string) => void;
  selectedDesktopRes: HistoryReservationDto | null;
  setDesktopSelectedRef: (ref: string | null) => void;
  serverNow: Date;
  discountConfig: Record<string, unknown>;
  globalSettings?: Record<string, unknown> | null;
  user: { name?: string; phone?: string } | null;
  editingPrepayLast5: Record<string, boolean>;
  setEditingPrepayLast5: Dispatch<SetStateAction<Record<string, boolean>>>;
  onRefresh: () => void | Promise<void>;
  onRefreshSilent: () => void | Promise<void>;
  onCopyCompanionGuide: (r: HistoryReservationDto) => void | Promise<void>;
  setActiveAddonRes: (r: HistoryReservationDto | null) => void;
  setActiveBarcodeData: (v: ActiveBarcodeData | null) => void;
  navigate: NavigateFunction;
}

export default function ReservationDesktopSplitView({
  reservationsCount,
  upcomingList,
  pastList,
  filteredPastList,
  pastLimit,
  setPastLimit,
  resSearch,
  setResSearch,
  selectedDesktopRes,
  setDesktopSelectedRef,
  serverNow,
  discountConfig,
  globalSettings,
  user,
  editingPrepayLast5,
  setEditingPrepayLast5,
  onRefresh,
  onRefreshSilent,
  onCopyCompanionGuide,
  setActiveAddonRes,
  setActiveBarcodeData,
  navigate
}: ReservationDesktopSplitViewProps) {
  return (
    <div className="grid grid-cols-12 gap-6 items-start">
      <div className="col-span-5 flex flex-col gap-2.5 min-w-0">
        {upcomingList.map((r) => {
          const pill = reservationStatusPill(r, serverNow);
          const cleanResDate = formatYMD(r.session_date || r.session?.session_date);
          const resParts = cleanResDate ? cleanResDate.split('-') : [];
          const monthDay = resParts.length === 3 ? `${resParts[1]}/${resParts[2]}` : cleanResDate;
          const weekday = cleanResDate ? `週${weekdayChar(cleanResDate)}` : '';
          const timeDesc = `${r.start_time} 到 ${r.end_time} · ${r.pax} 位 · ${formatMoney(r.total_amount)}`;
          const isSelected = selectedDesktopRes?.booking_ref === r.booking_ref;

          return (
            <Card
              key={r.booking_ref}
              gap={8}
              className={`cursor-pointer transition select-none ${
                isSelected ? 'border-sg-brown bg-sg-selected ring-1 ring-sg-brown/30' : 'hover:border-sg-brown'
              }`}
              onClick={() => setDesktopSelectedRef(r.booking_ref)}
            >
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Pill variant={pill.variant}>{pill.text}</Pill>
                  {r.is_self_service && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sg-honey-soft text-sg-honey-ink border border-sg-honey">
                      半自助
                    </span>
                  )}
                </div>
                <span className="font-num sg-small">{formatBookingRef(r.booking_ref)}</span>
              </div>
              <div>
                <div className="flex items-baseline">
                  <span className="font-num font-extrabold text-[22px] leading-[1.2] text-sg-ink mr-2">
                    {monthDay}
                  </span>
                  <span className="font-body text-[14px] font-bold text-sg-ink">
                    {weekday}
                  </span>
                </div>
                <div className="text-[13px] text-sg-muted mt-0.5">{timeDesc}</div>
              </div>
            </Card>
          );
        })}

        {pastList.length > 0 && (
          <div className="grid gap-2 mt-2">
            <div className="sg-small px-1">過去的預約</div>
            {reservationsCount > 10 && (
              <div className="flex items-center gap-2 rounded-[12px] border border-sg-line bg-sg-paper px-3 py-2">
                <Search className="w-4 h-4 text-sg-muted shrink-0" />
                <input
                  type="text"
                  value={resSearch}
                  onChange={(e) => setResSearch(e.target.value)}
                  placeholder="搜尋日期或預約編號"
                  className="w-full bg-transparent text-[14px] text-sg-ink placeholder:text-sg-full focus:outline-none"
                />
              </div>
            )}
            {filteredPastList.slice(0, pastLimit).map((r) => {
              const pill = reservationStatusPill(r, serverNow);
              const cleanPastDate = formatYMD(r.session_date || r.session?.session_date);
              const dateShort = formatDateShort(cleanPastDate);
              const isSelected = selectedDesktopRes?.booking_ref === r.booking_ref;

              return (
                <Card
                  key={r.booking_ref}
                  gap={4}
                  className={`opacity-[.88] cursor-pointer transition ${
                    isSelected ? 'border-sg-brown bg-sg-selected opacity-100' : 'hover:border-sg-brown'
                  }`}
                  onClick={() => setDesktopSelectedRef(r.booking_ref)}
                >
                  <div className="flex justify-between items-center">
                    <span className="font-num font-bold text-[14px] text-sg-ink">{dateShort}</span>
                    <Pill variant={pill.variant}>{pill.text}</Pill>
                  </div>
                  <div className="sg-small">{r.start_time} 到 {r.end_time} · {r.pax} 位</div>
                </Card>
              );
            })}
            {filteredPastList.length > pastLimit && (
              <Button
                variant="text"
                size="sm"
                onClick={() => setPastLimit((prev) => prev + 10)}
                className="justify-self-center text-sg-brown font-bold"
              >
                看更多
              </Button>
            )}
          </div>
        )}
      </div>

      {selectedDesktopRes && (() => {
        const r = selectedDesktopRes;
        const pill = reservationStatusPill(r, serverNow);
        const cleanResDate = formatYMD(r.session_date || r.session?.session_date);
        const resParts = cleanResDate ? cleanResDate.split('-') : [];
        const monthDay = resParts.length === 3 ? `${resParts[1]}/${resParts[2]}` : cleanResDate;
        const weekday = cleanResDate ? `週${weekdayChar(cleanResDate)}` : '';
        const dateShort = formatDateShort(cleanResDate);
        const boards = r.equipments || [];
        const hasBoards = boards.some((e) => e.equipment_id !== 'bring_own');
        const { endDt } = resolveReservationWindow(r);
        const canAddon = !r.is_self_service && r.status !== 'cancelled' && serverNow.getTime() < endDt.getTime() - 120 * 60 * 1000;
        const isEndedRes = r.status === 'cancelled' || serverNow.getTime() >= endDt.getTime();
        const isToday = isTodayReservation(r, serverNow);

        return (
          <div className="col-span-7 sticky top-24 min-w-0">
            <Card gap={12}>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Pill variant={pill.variant}>{pill.text}</Pill>
                  {r.is_self_service && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sg-honey-soft text-sg-honey-ink border border-sg-honey">
                      半自助
                    </span>
                  )}
                </div>
                <span className="font-num sg-small">{formatBookingRef(r.booking_ref)}</span>
              </div>

              <div className="flex items-baseline">
                <span className="font-num font-extrabold text-[28px] leading-[1.2] text-sg-ink mr-2">
                  {monthDay}
                </span>
                <span className="font-body text-[15px] font-bold text-sg-ink">
                  {weekday}
                </span>
              </div>

              <div className="grid gap-1.5 text-[14px]">
                <KV label="時段" value={<b>{r.start_time} 到 {r.end_time}{r.is_unlimited ? '（不限時）' : ''}</b>} />
                <KV label="人數" value={<b>{r.pax} 位</b>} />
                <KV label={r.is_paid ? '金額（已付款）' : '預估金額'} value={<b className="font-num">{formatMoney(r.total_amount)}</b>} />
              </div>

              {!isEndedRes && canAddon && (
                <div className="flex items-center gap-2 rounded-[12px] bg-sg-bg p-[10px]">
                  <Grid className="w-[18px] h-[18px] text-sg-muted shrink-0" />
                  <div className="text-[13px] flex-1 text-sg-ink">
                    {!hasBoards
                      ? '尚未加租智能板'
                      : boards
                          .filter((e) => e.equipment_id !== 'bring_own')
                          .map((e) => {
                            const name = shortBoardName(e.equipment_name_snapshot || e.name || '智能板');
                            const { timeStr } = formatBoardDetails(e, r.start_time || r.session?.start_time, discountConfig);
                            return `${name} ×${e.quantity || 1} · ${timeStr}`;
                          })
                          .join('、')}
                  </div>
                  <Button
                    variant="text"
                    size="sm"
                    onClick={() => setActiveAddonRes(r)}
                    className="text-sg-brown font-bold"
                  >
                    {hasBoards ? '修改' : '加租'}
                  </Button>
                </div>
              )}

              {r.status !== 'cancelled' && (
                isToday && r.is_self_service ? (
                  <SelfServiceBookingStatus
                    variant="list"
                    reservation={r}
                    isToday
                    customerPhone={user?.phone || r.customer_phone}
                    globalSettings={globalSettings}
                    editingPrepayLast5={editingPrepayLast5}
                    setEditingPrepayLast5={setEditingPrepayLast5}
                    onRefresh={onRefresh}
                    onRefreshSilent={onRefreshSilent}
                    onCopyCompanionGuide={onCopyCompanionGuide}
                  />
                ) : (
                  <div className="grid gap-2">
                    {r.is_self_service && r.prepay && (
                      <SelfServiceBookingStatus
                        variant="list"
                        reservation={r}
                        isToday={false}
                        customerPhone={user?.phone || r.customer_phone}
                        globalSettings={globalSettings}
                        editingPrepayLast5={editingPrepayLast5}
                        setEditingPrepayLast5={setEditingPrepayLast5}
                        onRefresh={onRefresh}
                        onRefreshSilent={onRefreshSilent}
                        onCopyCompanionGuide={onCopyCompanionGuide}
                      />
                    )}
                    {!isEndedRes && !r.is_self_service && (
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<QrCode className="w-4 h-4" />}
                        onClick={() =>
                          setActiveBarcodeData({
                            ref: r.booking_ref,
                            summary: `${dateShort} ${r.start_time} 到 ${r.end_time} · ${r.pax} 位`
                          })
                        }
                        className="w-full"
                      >
                        出示到店 QR
                      </Button>
                    )}
                  </div>
                )
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sg-line">
                {r.status !== 'cancelled' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      data-testid="copy-companion-guide-btn"
                      icon={<Copy className="w-4 h-4" />}
                      onClick={() => onCopyCompanionGuide(r)}
                    >
                      複製給同行友人的進場指南
                    </Button>
                    <a
                      href={buildLineShareUrl(buildCompanionGuideText(r, globalSettings ?? {}))}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="companion-line-share-btn"
                      className="min-h-[38px] rounded-[12px] bg-[#085E2B] hover:bg-[#054921] text-white text-[13px] font-bold px-3.5 py-1.5 inline-flex items-center justify-center gap-1.5 no-underline"
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
                      <span>用 LINE 傳給同行友人</span>
                    </a>
                  </div>
                )}
                <Button
                  variant="text"
                  size="sm"
                  onClick={() => navigate(`/history?tab=bookings&ref=${r.booking_ref}`)}
                  className="text-sg-brown font-bold ml-auto"
                >
                  完整詳情與取消 ›
                </Button>
              </div>
            </Card>
          </div>
        );
      })()}
    </div>
  );
}
