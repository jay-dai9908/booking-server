import { Copy, Grid, Share2 } from 'lucide-react';
import type { NavigateFunction } from 'react-router-dom';
import type { HistoryReservationDto } from '../../../api/history';
import CustomerLayout from '../CustomerLayout';
import AppBar from '../AppBar';
import Button from '../Button';
import Pill from '../Pill';
import { Card, KV } from '../Card';
import StoreContactCard from '../StoreContactCard';
import { buildLineShareUrl, buildCompanionGuideText } from '../../../utils/customer/clipboard';
import {
  formatDateShort,
  weekdayChar,
  formatMoney,
  formatBookingRef,
  formatPhone,
  formatYMD
} from '../../../utils/customer/format';
import { shortBoardName } from '../../../utils/customer/pricing';
import { reservationStatusPill } from '../../../utils/customer/reservationStatus';
import { resolveNonCancellableNotice } from '../../../utils/customer/orderStatus';
import { formatBoardDetails, isTodayReservation, type ActiveBarcodeData, type CopyFallbackState } from './historyFormatters';
import SelfServiceBookingStatus from './SelfServiceBookingStatus';
import { HistoryNotesCard, HistoryCancelSheets } from './HistoryNotesModal';
import SelfEntryPassModal from './SelfEntryPassModal';
import type { Dispatch, SetStateAction } from 'react';

export interface ReservationDetailViewProps {
  reservation: HistoryReservationDto;
  serverNow: Date;
  shopEnabled: boolean;
  globalSettings?: Record<string, unknown> | null;
  discountConfig: Record<string, unknown>;
  user: { name?: string; phone?: string } | null;
  navigate: NavigateFunction;
  noteChips: readonly string[];
  editingNote: boolean;
  setEditingNote: (editing: boolean) => void;
  noteDraft: string;
  setNoteDraft: (draft: string) => void;
  savingNote: boolean;
  onSaveNote: () => void | Promise<void>;
  canModifyAddon: boolean;
  isDetailEnded: boolean;
  canCancel: boolean;
  showCancelPolicy: boolean;
  setShowCancelPolicy: (open: boolean) => void;
  showCancelConfirm: boolean;
  setShowCancelConfirm: (open: boolean) => void;
  showPoolCancelConfirm: boolean;
  setShowPoolCancelConfirm: (open: boolean) => void;
  cancelling: boolean;
  onCancelBooking: (opts?: { confirmNoTransfer?: boolean }) => void | Promise<void>;
  editingPrepayLast5: Record<string, boolean>;
  setEditingPrepayLast5: Dispatch<SetStateAction<Record<string, boolean>>>;
  onCopyCompanionGuide: (r: HistoryReservationDto) => void | Promise<void>;
  activeBarcodeData: ActiveBarcodeData | null;
  setActiveBarcodeData: (v: ActiveBarcodeData | null) => void;
  activeAddonRes: HistoryReservationDto | null;
  setActiveAddonRes: (r: HistoryReservationDto | null) => void;
  copyFallbackState: CopyFallbackState | null;
  setCopyFallbackState: (v: CopyFallbackState | null) => void;
  onRefresh: () => void | Promise<void>;
  onRefreshSilent: () => void | Promise<void>;
}

export default function ReservationDetailView({
  reservation: r,
  serverNow,
  shopEnabled,
  globalSettings,
  discountConfig,
  user,
  navigate,
  noteChips,
  editingNote,
  setEditingNote,
  noteDraft,
  setNoteDraft,
  savingNote,
  onSaveNote,
  canModifyAddon,
  isDetailEnded,
  canCancel,
  showCancelPolicy,
  setShowCancelPolicy,
  showCancelConfirm,
  setShowCancelConfirm,
  showPoolCancelConfirm,
  setShowPoolCancelConfirm,
  cancelling,
  onCancelBooking,
  editingPrepayLast5,
  setEditingPrepayLast5,
  onCopyCompanionGuide,
  activeBarcodeData,
  setActiveBarcodeData,
  activeAddonRes,
  setActiveAddonRes,
  copyFallbackState,
  setCopyFallbackState,
  onRefresh,
  onRefreshSilent
}: ReservationDetailViewProps) {
  const pill = reservationStatusPill(r, serverNow);
  const cleanDateStr = formatYMD(r.session_date || r.session?.session_date);
  const dateParts = cleanDateStr ? cleanDateStr.split('-') : [];
  const monthDay = dateParts.length === 3 ? `${dateParts[1]}/${dateParts[2]}` : cleanDateStr;
  const weekday = cleanDateStr ? `週${weekdayChar(cleanDateStr)}` : '';
  const timeRange = `${r.start_time} 到 ${r.end_time}${r.is_unlimited ? '（不限時）' : ''}`;
  const amountLabel = r.is_paid ? '金額（已付款）' : '預估金額';
  const isSelfPrepay = Boolean(r.is_self_service && r.prepay);
  const prepayTotal = Number(r.prepay?.total_amount ?? r.total_amount ?? 0);
  const prepayDue = Number(r.prepay?.amount_due ?? r.total_amount ?? 0);
  const prepayPassDiscount = Math.max(0, prepayTotal - prepayDue);
  const isNormalLate = !r.is_self_service && r.status !== 'cancelled' && pill.text === '已過開始時間';
  const contactInfo = `${r.customer_name || user?.name || ''} · ${formatPhone(r.customer_phone || user?.phone || '')}`;

  const boards = r.equipments || [];
  const hasBoards = boards.some((e) => e.equipment_id !== 'bring_own');
  const cancelSummary = `${cleanDateStr ? formatDateShort(cleanDateStr) : ''} ${r.start_time} 到 ${r.end_time} · ${r.pax} 位`;
  const nonCancelMsg = resolveNonCancellableNotice(r, { canCancel, isDetailEnded });

  return (
    <CustomerLayout
      desktopWidth="wide"
      header={
        <AppBar
          variant="backTwoLine"
          subtitle="預約詳情"
          showDesktopNav
          shopEnabled={shopEnabled}
          onBack={() => navigate('/history?tab=bookings')}
        />
      }
    >
      <div className="grid gap-3 pb-8 mx-auto w-full max-w-[680px]">
        <Card gap={8}>
          <div className="flex justify-between items-center">
            <Pill variant={pill.variant}>{pill.text}</Pill>
            <span className="font-num sg-small">{formatBookingRef(r.booking_ref)}</span>
          </div>

          <div className="flex items-baseline my-1">
            <span className="font-num font-extrabold text-[26px] leading-[1.2] text-sg-ink mr-2">
              {monthDay}
            </span>
            <span className="font-body text-[15px] font-bold text-sg-ink">
              {weekday}
            </span>
          </div>

          <KV label="時段" value={<b>{timeRange}</b>} />
          <KV label="人數" value={<b>{r.pax} 位</b>} />
          <KV
            label="智能板"
            value={
              !hasBoards ? (
                '尚未加租'
              ) : (
                <div className="text-right">
                  {boards
                    .filter((e) => e.equipment_id !== 'bring_own')
                    .map((e, idx) => {
                      const name = shortBoardName(e.equipment_name_snapshot || e.name || '智能板');
                      const { timeStr, discountNote } = formatBoardDetails(e, r.start_time || r.session?.start_time, discountConfig);
                      return (
                        <div key={idx}>
                          {name} ×{e.quantity || 1}（{timeStr}）
                          {discountNote ? <span className="text-xs text-sg-muted ml-1">（{discountNote}）</span> : null}
                        </div>
                      );
                    })}
                </div>
              )
            }
          />
          {isSelfPrepay && r.prepay ? (
            <>
              <KV label="預約總額" value={<span className="font-num">{formatMoney(prepayTotal)}</span>} />
              <KV
                label="計次卡折抵"
                value={
                  <span className={`font-num ${prepayPassDiscount > 0 ? 'text-sg-sage-ink font-bold' : 'text-sg-muted'}`}>
                    {prepayPassDiscount > 0
                      ? `-${formatMoney(prepayPassDiscount)}${r.prepay?.pass_persons ? `（${r.prepay.pass_persons} 位）` : ''}`
                      : formatMoney(0)}
                  </span>
                }
              />
              <KV
                label={
                  r.prepay.status === 'verified'
                    ? '已匯款'
                    : r.prepay.status === 'pay_at_store'
                    ? '現場應付現金'
                    : '需匯款'
                }
                value={<b className="font-num">{formatMoney(prepayDue)}</b>}
              />
            </>
          ) : (
            <KV label={amountLabel} value={<b className="font-num">{formatMoney(r.total_amount)}</b>} />
          )}
          <KV label="聯絡人" value={contactInfo} />
        </Card>

        {isNormalLate && (
          <StoreContactCard
            title="已經到店了？請告訴櫃檯人員"
            message="來不及到請傳 LINE 告訴我們"
            globalSettings={globalSettings}
          />
        )}

        <SelfServiceBookingStatus
          variant="detail"
          reservation={r}
          isToday={isTodayReservation(r, serverNow)}
          customerPhone={user?.phone || r.customer_phone}
          globalSettings={globalSettings}
          editingPrepayLast5={editingPrepayLast5}
          setEditingPrepayLast5={setEditingPrepayLast5}
          onRefresh={onRefresh}
          onRefreshSilent={onRefreshSilent}
          onCopyCompanionGuide={onCopyCompanionGuide}
        />

        <HistoryNotesCard
          customerNote={r.customer_note}
          editingNote={editingNote}
          setEditingNote={setEditingNote}
          noteDraft={noteDraft}
          setNoteDraft={setNoteDraft}
          noteChips={noteChips}
          savingNote={savingNote}
          onSaveNote={onSaveNote}
        />

        {r.status !== 'cancelled' && (
          <div className="grid gap-2">
            <Button
              variant="secondary"
              size="sm"
              data-testid="copy-companion-guide-btn"
              icon={<Copy className="w-4 h-4" />}
              onClick={() => onCopyCompanionGuide(r)}
              className="w-full"
            >
              複製給同行友人的進場指南
            </Button>
            <a
              href={buildLineShareUrl(buildCompanionGuideText(r, globalSettings ?? {}))}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="companion-line-share-btn"
              className="w-full min-h-[42px] rounded-[12px] bg-[#085E2B] hover:bg-[#054921] text-white text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5 no-underline"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>用 LINE 傳給同行友人</span>
            </a>
          </div>
        )}

        {canModifyAddon && (
          <Button
            variant="secondary"
            size="sm"
            icon={<Grid className="w-4 h-4" />}
            onClick={() => setActiveAddonRes(r)}
            className="w-full"
          >
            {hasBoards ? '修改智能板' : '加租智能板'}
          </Button>
        )}
        {!isDetailEnded && !canModifyAddon && !r.is_self_service && (
          <div className="sg-small text-center">
            距離結束不到 2 小時，智能板請洽現場
          </div>
        )}

        <div className="grid gap-[2px] text-center mt-2">
          {canCancel && (
            <>
              <Button
                variant="dangerText"
                onClick={() => setShowCancelConfirm(true)}
                className="justify-self-center"
              >
                取消這筆預約
              </Button>
              <div className="sg-small">
                開始前都可以線上取消；已付款請洽門市
              </div>
            </>
          )}
          {nonCancelMsg ? <div className="sg-small">{nonCancelMsg}</div> : null}
          <button
            type="button"
            data-testid="open-cancel-policy-btn"
            onClick={() => setShowCancelPolicy(true)}
            className="text-[12.5px] font-bold text-sg-brown underline justify-self-center mt-1 py-1"
          >
            看取消與退款規則
          </button>
        </div>
      </div>

      <HistoryCancelSheets
        reservation={r}
        cancelSummary={cancelSummary}
        globalSettings={globalSettings}
        showCancelPolicy={showCancelPolicy}
        setShowCancelPolicy={setShowCancelPolicy}
        showCancelConfirm={showCancelConfirm}
        setShowCancelConfirm={setShowCancelConfirm}
        showPoolCancelConfirm={showPoolCancelConfirm}
        setShowPoolCancelConfirm={setShowPoolCancelConfirm}
        cancelling={cancelling}
        onConfirmCancel={onCancelBooking}
      />

      <SelfEntryPassModal
        showBarcodeSheet={false}
        activeBarcodeData={activeBarcodeData}
        onCloseBarcode={() => setActiveBarcodeData(null)}
        activeAddonRes={activeAddonRes}
        onCloseAddon={() => setActiveAddonRes(null)}
        copyFallbackState={copyFallbackState}
        onCloseCopyFallback={() => setCopyFallbackState(null)}
        onAddonSuccess={onRefresh}
      />
    </CustomerLayout>
  );
}
