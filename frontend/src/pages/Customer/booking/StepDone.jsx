import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Clock, Copy, QrCode } from 'lucide-react';
import { Card, Divider } from '../../../components/customer/Card';
import Button from '../../../components/customer/Button';
import BarcodeSheet from '../../../components/customer/sheets/BarcodeSheet';
import CopyFallbackSheet from '../../../components/customer/sheets/CopyFallbackSheet';
import PrepayTransferCard from '../../../components/customer/PrepayTransferCard';
import SelfServiceInfoCard from '../../../components/customer/SelfServiceInfoCard';
import StoreInfoCard from '../../../components/customer/StoreInfoCard';
import StoreContactCard from '../../../components/customer/StoreContactCard';
import { BeadLoader } from '../../../components/customer/Bead';
import { useToast } from '../../../components/customer/Toast';
import { useGlobalSettings } from '../../../hooks/customer/useGlobalSettings';
import { formatBookingRef, formatDateShort, weekdayChar, formatYMD } from '../../../utils/customer/format';
import { copyTextReliable } from '../../../utils/customer/clipboard';
import { taipeiToday } from '../../../utils/customer/taipeiTime';
import { shortBoardName, buildDiscountConfig } from '../../../utils/customer/pricing';
import { boardDiscountNote } from '../../../utils/customer/discountText';
import { getGoogleCalendarUrl, downloadIcsFile } from '../../../utils/calendarHelper';
import { earliestEntry } from '../../../../../shared/selfService.js';
import api from '../../../api/axios';

export default function StepDone({ result }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const { settings: globalSettings } = useGlobalSettings();
  const discountConfig = useMemo(() => buildDiscountConfig(globalSettings || {}), [globalSettings]);
  const [showBarcode, setShowBarcode] = useState(false);
  const [copyFallbackText, setCopyFallbackText] = useState('');

  const refParam = searchParams.get('ref') || result?.reservation?.booking_ref || result?.booking_ref || '';
  const initialRes = useMemo(() => {
    if (result?.reservation && result.reservation.session_date) {
      return {
        ...result.reservation,
        prepay: result.prepay ?? result.reservation.prepay ?? null,
        self_info: result.self_info ?? result.reservation.self_info ?? null,
        is_self_service: Boolean(
          result.reservation.is_self_service || result.prepay || result.self_info
        ),
      };
    }
    return null;
  }, [result]);

  const [reservation, setReservation] = useState(initialRes);
  const [loading, setLoading] = useState(!initialRes);
  const [notFound, setNotFound] = useState(false);

  const reloadReservation = useCallback(async () => {
    if (!refParam) return;
    const res = await api.get('/reservations/my');
    const list = Array.isArray(res.data) ? res.data : (res.data?.reservations || []);
    const found = list.find((r) => r.booking_ref === refParam);
    if (found) {
      setReservation(found);
      setNotFound(false);
    }
  }, [refParam]);

  useEffect(() => {
    let isMounted = true;
    if (!refParam) {
      if (!initialRes) {
        setNotFound(true);
        setLoading(false);
      }
      return;
    }

    setLoading(!initialRes);
    api.get('/reservations/my')
      .then((res) => {
        if (!isMounted) return;
        const list = Array.isArray(res.data) ? res.data : (res.data?.reservations || []);
        const found = list.find((r) => r.booking_ref === refParam);
        if (found) {
          setReservation(found);
          setNotFound(false);
        } else if (!initialRes) {
          setNotFound(true);
        }
      })
      .catch((err) => {
        console.error('Failed to load my reservations on done step', err);
        if (!isMounted) return;
        if (!initialRes) {
          setNotFound(true);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [refParam, initialRes]);

  if (loading) {
    return (
      <div className="flex flex-col flex-1">
        <div className="flex flex-col items-center justify-center py-12 text-center flex-1">
          <BeadLoader />
          <p className="text-[13px] text-sg-muted mt-3">載入預約資訊中...</p>
        </div>
      </div>
    );
  }

  if (notFound || !reservation) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center flex-1">
        <div className="text-[18px] font-bold text-sg-ink mb-2">找不到這筆預約</div>
        <p className="text-[14px] text-sg-muted mb-6">請確認預約編號是否正確，或至「我的預約」查看。</p>
        <Button variant="primary" onClick={() => navigate('/history?tab=bookings')}>
          回到我的預約
        </Button>
      </div>
    );
  }

  const bookingRef = reservation.booking_ref || refParam || '';
  const dateStr = reservation.session_date || reservation.session?.session_date || '';
  const pax = reservation.pax || 1;
  const isUnlimited = !!reservation.is_unlimited;

  // Time range calculation
  let startTime = reservation.start_time || reservation.session?.start_time || '';
  let endTime = reservation.end_time || reservation.session?.end_time || '';
  if (Array.isArray(reservation.sessions) && reservation.sessions.length > 0) {
    const sorted = [...reservation.sessions].sort((a, b) => a.start_time.localeCompare(b.start_time));
    startTime = sorted[0].start_time;
    endTime = sorted[sorted.length - 1].end_time;
  }

  // Equipment summary
  const filteredEquipments = (reservation.equipments || []).filter(
    (e) => (e.equipment_id || e.id) !== 'bring_own'
  );
  const eqSummary = filteredEquipments
    .map((e) => {
      const name = shortBoardName(e.equipment_name_snapshot || e.name || '智能板');
      let timeSpan = '';
      let hours = e.rental_hours || 0;
      if (Array.isArray(e.covered_sessions) && e.covered_sessions.length > 0) {
        const first = e.covered_sessions[0];
        const last = e.covered_sessions[e.covered_sessions.length - 1];
        const st = first.includes('-') ? first.split('-')[0] : first;
        const et = last.includes('-') ? last.split('-')[1] : last;
        timeSpan = `${st} 到 ${et}`;
        hours = e.covered_sessions.length;
      } else if (startTime && e.rental_hours) {
        const [sh, sm] = startTime.split(':').map(Number);
        const eh = sh + e.rental_hours;
        timeSpan = `${startTime} 到 ${String(eh).padStart(2, '0')}:${String(sm || 0).padStart(2, '0')}`;
      }
      const rawNote = boardDiscountNote(hours, discountConfig);
      const discountNote = rawNote ? `，${rawNote}` : '';
      const timePart = timeSpan ? ` · ${timeSpan} · ${hours} 小時` : ` · ${hours} 小時`;
      return `${name} ×${e.quantity || 1}${timePart}${discountNote ? `（${discountNote.replace(/^，/, '')}）` : ''}`;
    })
    .join('、');

  // Formatted date string
  const cleanDateStr = formatYMD(dateStr);
  const dateShort = cleanDateStr ? formatDateShort(cleanDateStr) : '';
  const dateParts = cleanDateStr ? cleanDateStr.split('-') : [];
  const monthDay = dateParts.length === 3 ? `${dateParts[1]}/${dateParts[2]}` : '';
  const weekday = cleanDateStr ? `週${weekdayChar(cleanDateStr)}` : '';

  // Summary line: e.g. "11/10 週二 14:00 到 17:00 · 2 位 · 中板 ×1"
  let summaryDetails = `${startTime} 到 ${endTime} · ${isUnlimited ? '不限時 · ' : ''}${pax} 位`;
  if (eqSummary) {
    summaryDetails += ` · ${eqSummary}`;
  }

  const barcodeSummaryText = `${dateShort ? `${dateShort} ` : ''}${summaryDetails}`;

  const handleCopyRef = async () => {
    const formatted = formatBookingRef(bookingRef);
    const res = await copyTextReliable(formatted);
    if (res.ok) {
      toast.show('已複製預約編號', { type: 'success' });
    } else {
      setCopyFallbackText(formatted);
    }
  };

  const calendarRes = {
    ...reservation,
    session_date: cleanDateStr,
    start_time: startTime,
    end_time: endTime,
    pax,
    booking_ref: bookingRef,
  };

  const isSelfService = Boolean(reservation.is_self_service || reservation.prepay);
  const prepay = reservation.prepay || null;
  const selfInfo = reservation.self_info || null;
  const prepayStatus = prepay?.status || (reservation.status === 'confirmed' ? 'verified' : 'pending_payment');
  const isPrepayPending = isSelfService && (prepayStatus === 'pending_payment' || prepayStatus === 'mismatch');
  const isPrepayReported = isSelfService && prepayStatus === 'reported_pending_verify';
  const isPrepayPayAtStore = isSelfService && prepayStatus === 'pay_at_store';
  const isPrepayVerified = isSelfService && prepayStatus === 'verified';
  const openAt = selfInfo?.earliest_entry || earliestEntry(startTime, selfInfo?.early_minutes ?? 30);
  const holds = Array.isArray(prepay?.pass_holds) ? prepay.pass_holds : [];
  const totalPassUnits = holds.reduce((s, h) => s + (Number(h.units) || 0), 0) || prepay?.pass_persons || 0;

  return (
    <div className="flex flex-col flex-1 mx-auto w-full max-w-[560px]">
      {/* 1. Hero status */}
      <div className="flex flex-col items-center justify-center py-4 text-center">
        {isPrepayPending ? (
          <>
            <div className="h-14 w-14 rounded-full bg-sg-orange text-white grid place-items-center shadow-sg-pop mb-1">
              <Clock className="w-[28px] h-[28px]" strokeWidth={2.2} />
            </div>
            <div className="text-[17px] font-bold text-sg-ink mt-1">預約已保留，付款後才成立</div>
          </>
        ) : isPrepayReported ? (
          <>
            <div className="h-14 w-14 rounded-full bg-sg-honey text-white grid place-items-center shadow-sg-pop mb-1">
              <Clock className="w-[28px] h-[28px]" strokeWidth={2.2} />
            </div>
            <div className="text-[17px] font-bold text-sg-ink mt-1">已回報，等店員對帳</div>
          </>
        ) : isPrepayPayAtStore ? (
          <>
            <div className="h-14 w-14 rounded-full bg-sg-sage text-white grid place-items-center shadow-sg-pop mb-1">
              <Check className="w-[30px] h-[30px]" strokeWidth={2.4} />
            </div>
            <div className="text-[17px] font-bold text-sg-ink mt-1">預約成立（當天現場現金結帳）</div>
            <p className="text-[13px] text-sg-muted">當天 {openAt} 起可進場，請於現場以現金結帳</p>
          </>
        ) : isPrepayVerified ? (
          <>
            <div className="h-14 w-14 rounded-full bg-sg-sage text-white grid place-items-center shadow-sg-pop mb-1">
              <Check className="w-[30px] h-[30px]" strokeWidth={2.4} />
            </div>
            <div className="text-[17px] font-bold text-sg-ink mt-1">預約成立</div>
            <p className="text-[13px] text-sg-muted">當天 {openAt} 起可進場</p>
          </>
        ) : (
          <>
            <div className="h-14 w-14 rounded-full bg-sg-sage text-white grid place-items-center shadow-sg-pop mb-1">
              <Check className="w-[30px] h-[30px]" strokeWidth={2.4} />
            </div>
            <p className="text-[13px] text-sg-muted">
              感謝預約，我們期待您的到來！
            </p>
          </>
        )}
      </div>

      {/* 2. Content */}
      <div className="grid gap-2.5 px-4 pt-2 pb-4 flex-1">
        <Card gap={6}>
          {/* Date line */}
          <div className="flex items-baseline">
            <span className="font-num font-extrabold text-[24px] leading-[1.2] text-sg-ink mr-2">
              {monthDay}
            </span>
            <span className="font-body text-[15px] font-bold text-sg-ink">
              {weekday}
            </span>
          </div>

          {/* Time & pax & equipment with test id */}
          <div className="text-[15px] font-bold text-sg-ink leading-[1.4]" data-testid="booking-summary-text">
            {summaryDetails}
          </div>

          <Divider className="my-[6px]" />

          {/* Booking Ref + Copy */}
          <div className="flex justify-between items-center">
            <div>
              <div className="sg-small">預約編號</div>
              <div className="font-num font-extrabold tracking-[.04em] text-[18px] text-sg-ink">
                {formatBookingRef(bookingRef)}
              </div>
            </div>
            <Button
              variant="text"
              size="sm"
              icon={<Copy className="w-4 h-4" />}
              onClick={handleCopyRef}
              className="text-sg-brown"
            >
              複製
            </Button>
          </div>
        </Card>

        {isPrepayPending && prepay && (
          <PrepayTransferCard reservation={reservation} onReported={reloadReservation} />
        )}

        {isPrepayReported && (
          <>
            <div
              data-testid="self-reported-card"
              className="rounded-[16px] border border-sg-honey bg-sg-honey-soft p-3.5 grid gap-1.5 text-sg-ink"
            >
              <div className="text-[15px] font-bold">已回報，等店員對帳</div>
              <div className="text-[13.5px]">
                帳號末五碼：<span className="font-num font-bold">{prepay?.remittance_last5 || '—'}</span>
              </div>
              <div className="text-[12.5px] text-sg-muted">
                對帳完成後，這裡會變成「已確認」，也會用 LINE 通知你。對帳沒完成前，報到機不會開門。
              </div>
            </div>
            {cleanDateStr === taipeiToday() && (
              <StoreContactCard
                urgent
                title="若即將到進場時間仍未對帳"
                message="對帳未完成前報到機不會開門，請先透過 LINE 或電話聯絡我們"
                globalSettings={globalSettings}
              />
            )}
          </>
        )}

        {isPrepayPayAtStore && (
          <div
            data-testid="self-pay-at-store-card"
            className="rounded-[16px] border border-sky-200 bg-sky-50 p-3.5 grid gap-1.5 text-sg-ink"
          >
            <div className="text-[14.5px] font-bold text-sky-900">當天現場現金結帳（免提前匯款）</div>
            <div className="text-[13.5px] font-bold text-sg-ink">
              現場應付現金：<span className="font-num text-sg-brown">NT${Number(prepay?.amount_due ?? reservation.total_amount ?? 0).toLocaleString()}</span>
            </div>
            {(prepay?.pass_persons ?? 0) > 0 && (
              <div className="text-[12.5px] font-semibold text-sg-sage-ink">
                已同步扣抵計次不限時卡 {totalPassUnits} 次（進場費折抵）
              </div>
            )}
            <div className="text-[12.5px] text-sg-muted leading-relaxed">
              預約已成立，當天 <span className="font-num font-bold text-sg-ink">{openAt}</span> 起打開「我的預約」掃描動態進場 QR，或在門口報到機輸入手機號碼即可進場，現場由門市人員協助現金結帳。
            </div>
          </div>
        )}

        {isPrepayVerified && (
          <div
            data-testid="self-verified-card"
            className="rounded-[16px] border border-sg-sage/50 bg-sg-sage-soft p-3.5 grid gap-1.5 text-sg-ink"
          >
            {prepay?.amount_due === 0 && (prepay?.pass_persons ?? 0) > 0 ? (
              <>
                <div className="text-[14.5px] font-bold text-sg-sage-ink">
                  已用計次不限時卡付款，扣 {totalPassUnits} 次
                </div>
                <div className="text-[13px]">
                  當天 <span className="font-num font-bold">{openAt}</span> 起可進場；取消預約會把次數退回卡片。
                </div>
              </>
            ) : (
              <>
                <div className="text-[14.5px] font-bold text-sg-sage-ink">付款已確認</div>
                <div className="text-[13px]">
                  當天 <span className="font-num font-bold">{openAt}</span> 起可進場
                </div>
              </>
            )}
          </div>
        )}

        {isSelfService && (
          <SelfServiceInfoCard
            title="半自助時段提醒"
            useCustomTitle={false}
            ruleConfig={selfInfo?.rule_config}
            cashOpen={Boolean(selfInfo?.cash_open)}
            ironText={selfInfo?.iron_text}
            ironTime={selfInfo?.iron_time ?? null}
            earlyMinutes={selfInfo?.early_minutes ?? 30}
            deadlineHour={selfInfo?.prepay_deadline_hour ?? 12}
            showPaymentLine={false}
          />
        )}

        {/* Small Notice */}
        <div className="sg-small px-1 text-sg-muted">
          {isSelfService
            ? isPrepayVerified || isPrepayPayAtStore
              ? `當天 ${openAt} 起，打開「我的預約」會出現進場 QR，對準門口報到機掃碼。QR 每 5 分鐘換一組，截圖無效；也可以在報到機輸入手機號碼報到。`
              : '對帳沒完成前，報到機不會開門。'
            : '到店時出示 QR 就能報到。要改時間的話，先取消再重新預約。'}
        </div>

        <StoreInfoCard globalSettings={globalSettings} data-testid="stepdone-store-info" />

        {/* Add to Calendar */}
        <div className="flex items-center justify-center gap-1 sg-small text-sg-muted mt-1">
          <span>加入行事曆：</span>
          <a
            href={getGoogleCalendarUrl(calendarRes)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sg-brown font-bold hover:underline px-1 py-0.5"
          >
            Google
          </a>
          <span>·</span>
          <button
            type="button"
            onClick={() => downloadIcsFile(calendarRes)}
            className="text-sg-brown font-bold hover:underline px-1 py-0.5"
          >
            Apple
          </button>
        </div>
      </div>

      {/* 3. Fixed Bottom Area */}
      <div className="sticky bottom-0 z-40 bg-sg-paper border-t border-sg-line px-4 pt-3 pb-[max(18px,env(safe-area-inset-bottom))] grid gap-2">
        {!isSelfService && (
          <Button
            variant="primary"
            size="md"
            icon={<QrCode className="w-5 h-5" />}
            onClick={() => setShowBarcode(true)}
            className="w-full"
          >
            查看到店 QR
          </Button>
        )}
        <Button
          variant={isSelfService ? 'primary' : 'secondary'}
          size={isSelfService ? 'md' : 'sm'}
          onClick={() => navigate('/history?tab=bookings')}
          className="w-full"
        >
          回到我的預約
        </Button>
      </div>

      {/* Barcode Sheet (normal day only) */}
      {!isSelfService && (
        <BarcodeSheet
          isOpen={showBarcode}
          onClose={() => setShowBarcode(false)}
          bookingRef={bookingRef}
          summaryText={barcodeSummaryText}
        />
      )}

      <CopyFallbackSheet
        isOpen={Boolean(copyFallbackText)}
        onClose={() => setCopyFallbackText('')}
        title="複製預約編號"
        text={copyFallbackText}
      />
    </div>
  );
}
