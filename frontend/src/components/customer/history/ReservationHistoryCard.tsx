import type { Dispatch, SetStateAction } from 'react';
import { Grid, QrCode, Search } from 'lucide-react';
import type { NavigateFunction } from 'react-router-dom';
import type { HistoryReservationDto } from '../../../api/history';
import Button from '../Button';
import Pill from '../Pill';
import { Card } from '../Card';
import EmptyState from '../EmptyState';
import { BeadLoader } from '../Bead';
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
import ReservationDesktopSplitView from './ReservationDesktopSplitView';

export interface ReservationHistoryCardProps {
  loadingReservations: boolean;
  reservations: HistoryReservationDto[];
  isDesktop: boolean;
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

export default function ReservationHistoryCard({
  loadingReservations,
  reservations,
  isDesktop,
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
}: ReservationHistoryCardProps) {
  return (
    <div className="grid gap-3">
      {loadingReservations ? (
        <div className="py-12 flex justify-center">
          <BeadLoader />
        </div>
      ) : reservations.length === 0 ? (
        <EmptyState
          title="還沒有預約"
          description="選一個時段，來拼一段屬於你的時光"
          actionLabel="去預約"
          onAction={() => navigate('/booking')}
        />
      ) : isDesktop ? (
        <ReservationDesktopSplitView
          reservationsCount={reservations.length}
          upcomingList={upcomingList}
          pastList={pastList}
          filteredPastList={filteredPastList}
          pastLimit={pastLimit}
          setPastLimit={setPastLimit}
          resSearch={resSearch}
          setResSearch={setResSearch}
          selectedDesktopRes={selectedDesktopRes}
          setDesktopSelectedRef={setDesktopSelectedRef}
          serverNow={serverNow}
          discountConfig={discountConfig}
          globalSettings={globalSettings}
          user={user}
          editingPrepayLast5={editingPrepayLast5}
          setEditingPrepayLast5={setEditingPrepayLast5}
          onRefresh={onRefresh}
          onRefreshSilent={onRefreshSilent}
          onCopyCompanionGuide={onCopyCompanionGuide}
          setActiveAddonRes={setActiveAddonRes}
          setActiveBarcodeData={setActiveBarcodeData}
          navigate={navigate}
        />
      ) : (
        <>
          {upcomingList.map((r, idx) => {
            const pill = reservationStatusPill(r, serverNow);
            const cleanResDate = formatYMD(r.session_date || r.session?.session_date);
            const resParts = cleanResDate ? cleanResDate.split('-') : [];
            const monthDay = resParts.length === 3 ? `${resParts[1]}/${resParts[2]}` : cleanResDate;
            const weekday = cleanResDate ? `週${weekdayChar(cleanResDate)}` : '';
            const dateShort = formatDateShort(cleanResDate);
            const timeDesc = `${r.start_time} 到 ${r.end_time} · ${r.pax} 位 · ${formatMoney(r.total_amount)}`;
            const boards = r.equipments || [];
            const hasBoards = boards.some((e) => e.equipment_id !== 'bring_own');

            const { endDt } = resolveReservationWindow(r);
            const canAddon = !r.is_self_service && serverNow.getTime() < endDt.getTime() - 120 * 60 * 1000;
            const isNearest = idx === 0;
            const isToday = isTodayReservation(r, serverNow);

            return (
              <Card
                key={r.booking_ref}
                gap={10}
                className="cursor-pointer active:scale-[0.99] transition hover:border-sg-brown select-none"
                onClick={() => navigate(`/history?tab=bookings&ref=${r.booking_ref}`)}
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

                <div className="text-left group">
                  <div className="flex items-baseline">
                    <span className="font-num font-extrabold text-[26px] leading-[1.2] text-sg-ink mr-2 group-hover:text-sg-brown transition">
                      {monthDay}
                    </span>
                    <span className="font-body text-[15px] font-bold text-sg-ink">
                      {weekday}
                    </span>
                  </div>
                  <div className="text-[14px] text-sg-muted mt-[2px]">
                    {timeDesc}
                  </div>
                </div>

                {canAddon && (
                  <div
                    className="flex items-center gap-2 rounded-[12px] bg-sg-bg p-[10px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Grid className="w-[18px] h-[18px] text-sg-muted shrink-0" />
                    <div className="text-[13px] flex-1 text-sg-ink">
                      {!hasBoards ? (
                        '尚未加租智能板'
                      ) : (() => {
                        const filteredBoards = boards.filter((e) => e.equipment_id !== 'bring_own');
                        const totalCount = filteredBoards.reduce((sum, e) => sum + (e.quantity || 1), 0);
                        if (totalCount >= 3) {
                          return <span>智能板 {totalCount} 台</span>;
                        }
                        return (
                          <span>
                            {filteredBoards
                              .map((e) => {
                                const name = shortBoardName(e.equipment_name_snapshot || e.name || '智能板');
                                const { timeStr, discountNote } = formatBoardDetails(e, r.start_time || r.session?.start_time, discountConfig);
                                return `${name} ×${e.quantity || 1} · ${timeStr}${discountNote ? `（${discountNote}）` : ''}`;
                              })
                              .join('、')}
                          </span>
                        );
                      })()}
                    </div>
                    <Button
                      variant="text"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveAddonRes(r);
                      }}
                      className="text-sg-brown font-bold"
                    >
                      {hasBoards ? '修改' : '加租'}
                    </Button>
                  </div>
                )}

                {r.is_self_service && isToday && r.status !== 'cancelled' ? (
                  <div className="grid gap-2" onClick={(e) => e.stopPropagation()}>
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
                  </div>
                ) : (
                  <>
                    {r.is_self_service && r.prepay && (
                      <div className="grid gap-2" onClick={(e) => e.stopPropagation()}>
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
                      </div>
                    )}

                    {r.is_self_service ? (
                      <div className="text-[12px] text-sg-muted pt-0.5">
                        當天這裡會出現動態進場 QR，截圖無效
                      </div>
                    ) : (
                      <Button
                        variant={isNearest ? 'primary' : 'secondary'}
                        size="sm"
                        icon={<QrCode className="w-4 h-4" />}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveBarcodeData({
                            ref: r.booking_ref,
                            summary: `${dateShort} ${r.start_time} 到 ${r.end_time} · ${r.pax} 位`
                          });
                        }}
                        className="w-full mt-1"
                      >
                        出示到店 QR
                      </Button>
                    )}
                  </>
                )}

                <div className="flex justify-end pt-0.5">
                  <span className="text-[13px] font-bold text-sg-brown hover:underline inline-flex items-center">
                    詳情與取消 ›
                  </span>
                </div>
              </Card>
            );
          })}

          {pastList.length > 0 && (
            <div className="grid gap-2 mt-4">
              <div className="sg-small px-1">過去的預約</div>

              {reservations.length > 10 && (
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
                const timeDesc = `${r.start_time} 到 ${r.end_time} · ${r.pax} 位`;

                return (
                  <Card
                    key={r.booking_ref}
                    gap={4}
                    className="opacity-[.85] cursor-pointer hover:border-sg-brown transition"
                    onClick={() => navigate(`/history?tab=bookings&ref=${r.booking_ref}`)}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-num font-bold text-[14px] text-sg-ink">
                        {dateShort}
                      </span>
                      <Pill variant={pill.variant}>{pill.text}</Pill>
                    </div>
                    <div className="sg-small">{timeDesc}</div>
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
        </>
      )}
    </div>
  );
}
