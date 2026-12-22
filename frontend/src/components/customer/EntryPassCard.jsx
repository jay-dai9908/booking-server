import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  Copy,
  LayoutGrid,
  MessageCircle,
  Phone,
  Share2,
  ZoomIn
} from 'lucide-react';
import { showCustomerToast } from './Toast';
import { formatPhone } from '../../utils/customer/format';
import { buildLineShareUrl, buildCompanionGuideText } from '../../utils/customer/clipboard';
import api from '../../api/axios';
import FloorGuideMap from '../common/FloorGuideMap';
import { toTaipeiDateString } from '../../../../shared/time.js';
import { safeHttpUrl } from '../../../../shared/safeUrl.js';
import {
  CAROUSEL_SLOT_KEYS,
  DEFAULT_GUIDE_CONFIG,
  SELF_GUIDE_SLOT_MAP,
  buildEmptyPublicSelfGuide,
  fetchPublicSelfGuide,
  resolveSelfGuideAssetUrl
} from '../../utils/customer/selfGuideDefaults';
import SelfGuidePhotoCarousel from './selfGuide/SelfGuidePhotoCarousel';
import StorePracticalAccordion from './selfGuide/StorePracticalAccordion';
import DepartureChecklist from './selfGuide/DepartureChecklist';
import SelfGuideLightbox from './selfGuide/SelfGuideLightbox';
import SelfServiceInfoCard from './SelfServiceInfoCard';

const floorMapCache = new Map();

function formatCountdown(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatCheckinTime(isoStr) {
  if (!isoStr) return '';
  try {
    const dt = new Date(isoStr);
    return dt.toLocaleTimeString('zh-TW', {
      timeZone: 'Asia/Taipei',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  } catch {
    return '';
  }
}

function computeTimeLeftInfo(untilStr, nowMs) {
  if (!untilStr || !/^\d{2}:\d{2}$/.test(String(untilStr).trim())) {
    return { label: '', remainingMins: null, isClosingSoon: false };
  }
  const cleanUntil = String(untilStr).trim();
  const todayTaipei = toTaipeiDateString(new Date(nowMs));
  const untilMs = new Date(`${todayTaipei}T${cleanUntil}:00+08:00`).getTime();
  if (!Number.isFinite(untilMs)) {
    return { label: `可使用到 ${cleanUntil}`, remainingMins: null, isClosingSoon: false };
  }
  const diffMins = Math.ceil((untilMs - nowMs) / 60000);
  if (diffMins <= 0) {
    return { label: `可使用到 ${cleanUntil}`, remainingMins: 0, isClosingSoon: false };
  }
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  const remainPart =
    hrs > 0
      ? mins > 0
        ? `剩 ${hrs} 小時 ${mins} 分`
        : `剩 ${hrs} 小時`
      : `剩 ${mins} 分`;
  return {
    label: `可使用到 ${cleanUntil} · ${remainPart}`,
    remainingMins: diffMins,
    isClosingSoon: diffMins <= 30
  };
}

/**
 * EntryPassCard (Round 26 -> Round 61 Upgrade)
 * 顧客手機進場憑證卡片：
 * confirmed: 付款已確認，說明最早進場時間
 * open: 顯示動態 QR、倒數 5 分鐘刷新、報到機掃碼口實景（IMG-06）、電話備援
 * in: 已進場整合剩餘時間與「要再進門」QR、座位平面圖、5步實景輪播 + PixDotDot 教學、實用小抄 + 5F 路線圖、離場確認清單與聯絡區
 * ended / cancelled / unpaid: 對應提示卡片
 */
export default function EntryPassCard({
  bookingRef,
  reservation,
  customerPhone,
  globalSettings,
  onCheckInSuccess,
  onRefreshParent,
  onCopyCompanionGuide
}) {
  const [entryData, setEntryData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showQr, setShowQr] = useState(false);
  const [countdownSec, setCountdownSec] = useState(300);
  const [floorMapData, setFloorMapData] = useState(null);
  const [selfGuide, setSelfGuide] = useState(() => buildEmptyPublicSelfGuide());
  const [lightboxItem, setLightboxItem] = useState(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  const canvasRef = useRef(null);
  const isMountedRef = useRef(true);
  const prevStateRef = useRef(null);
  const prevSnapshotRef = useRef(null);
  const refreshingRef = useRef(false);

  // 載入公開半自助引導設定與圖片 URL（模組級快取避免多卡重複打 API）
  useEffect(() => {
    let cancelled = false;
    fetchPublicSelfGuide().then((data) => {
      if (!cancelled && data) {
        setSelfGuide(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 地圖資料依版本快取在記憶體，避免 60 秒輪詢時重複下載
  useEffect(() => {
    const url = entryData?.floor_map_url;
    if (!url || entryData?.state !== 'in') {
      if (entryData?.state !== 'in') setFloorMapData(null);
      return;
    }
    if (floorMapCache.has(url)) {
      setFloorMapData(floorMapCache.get(url));
      return;
    }
    let cancelled = false;
    const reqUrl = url.startsWith('/api/') ? url.replace(/^\/api/, '') : url;
    api.get(reqUrl)
      .then((res) => {
        if (!cancelled && res.data) {
          floorMapCache.set(url, res.data);
          setFloorMapData(res.data);
        }
      })
      .catch((err) => {
        console.warn('Failed to fetch floor map for entry pass:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [entryData?.floor_map_url, entryData?.state]);

  // 1. 抓取進場資訊 API
  const fetchPass = async ({ silent = false } = {}) => {
    if (!bookingRef) return;
    if (!silent && !entryData) setLoading(true);
    try {
      const res = await api.get(`/reservations/${bookingRef}/entry`);
      const data = res.data;
      if (!isMountedRef.current) return;

      if (data?.server_now) {
        const srvMs = new Date(data.server_now).getTime();
        if (Number.isFinite(srvMs)) {
          setClockOffsetMs(srvMs - Date.now());
        }
      }

      const snapshot = JSON.stringify({
        state: data.state,
        seats: data.seats || [],
        zone: data.zone || '',
        until: data.until || '',
        iron_text: data.iron_text || '',
        boards: data.boards || []
      });

      if (prevStateRef.current && prevStateRef.current !== 'in' && data.state === 'in') {
        showCustomerToast('報到成功，歡迎光臨', { type: 'success' });
        onCheckInSuccess?.();
      } else if (prevSnapshotRef.current && prevSnapshotRef.current !== snapshot) {
        onRefreshParent?.();
      }
      prevStateRef.current = data.state;
      prevSnapshotRef.current = snapshot;
      setEntryData(data);

      if (data.code_expires_at) {
        const nowSec = Math.floor(Date.now() / 1000);
        setCountdownSec(Math.max(0, data.code_expires_at - nowSec));
      }
    } catch (err) {
      console.error('Failed to fetch entry pass:', err);
    } finally {
      if (isMountedRef.current && !silent) {
        setLoading(false);
      }
      refreshingRef.current = false;
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    fetchPass();
    return () => {
      isMountedRef.current = false;
    };
  }, [bookingRef]);

  // 2. 輪詢邏輯：confirmed / open 每 5 秒；in 每 60 秒；切到背景暫停
  useEffect(() => {
    if (!entryData?.state) return;
    const currentState = entryData.state;
    const shouldPoll = currentState === 'confirmed' || currentState === 'open' || currentState === 'in';
    if (!shouldPoll) return;

    const intervalMs = currentState === 'in' ? 60000 : 5000;
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchPass({ silent: true });
    };

    const pollTimer = setInterval(tick, intervalMs);
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [entryData?.state]);

  // 已進場剩餘時間刷新（每 30 秒）
  useEffect(() => {
    if (entryData?.state !== 'in') return undefined;
    setNowTickMs(Date.now());
    const t = setInterval(() => setNowTickMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, [entryData?.state]);

  // 3. QR 倒數計時與到期前 5 秒向伺服器換新
  useEffect(() => {
    if (!entryData?.code_expires_at) return;
    const isBarcodeVisible = entryData?.state === 'open' || (entryData?.state === 'in' && showQr);
    if (!isBarcodeVisible) return;

    const timer = setInterval(() => {
      const nowSec = Math.floor(Date.now() / 1000);
      const remaining = Math.max(0, entryData.code_expires_at - nowSec);
      setCountdownSec(remaining);
      if (remaining <= 5 && !refreshingRef.current) {
        refreshingRef.current = true;
        fetchPass({ silent: true });
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [entryData?.code_expires_at, entryData?.state, showQr]);

  // 4. 繪製高解析 QR Canvas
  useEffect(() => {
    const isBarcodeVisible = entryData?.state === 'open' || (entryData?.state === 'in' && showQr);
    if (!canvasRef.current || !entryData?.code || !isBarcodeVisible) return;

    const canvas = canvasRef.current;
    let cancelled = false;
    QRCode.toCanvas(canvas, entryData.code, {
      scale: 16,
      margin: 2,
      color: {
        dark: '#2E2620',
        light: '#FFFFFF'
      }
    })
      .then(() => {
        if (!cancelled && canvas) {
          canvas.style.width = '220px';
          canvas.style.height = '220px';
        }
      })
      .catch((err) => {
        console.error('Failed to draw QR canvas:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [entryData?.code, entryData?.state, showQr]);

  // 5. 螢幕防休眠（Wake Lock API）
  useEffect(() => {
    const isBarcodeVisible = entryData?.state === 'open' || (entryData?.state === 'in' && showQr);
    if (!isBarcodeVisible) return;

    let wakeLock = null;
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      navigator.wakeLock
        .request('screen')
        .then((w) => {
          wakeLock = w;
        })
        .catch(() => {});
    }
    return () => {
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [entryData?.state, showQr]);

  if (loading && !entryData) {
    return (
      <div className="rounded-[14px] border border-[#DFDDD7] bg-white p-4 text-center text-[#524D48] text-[13px] animate-pulse">
        載入進場資訊中...
      </div>
    );
  }

  if (!entryData) return null;

  const rawPhone = customerPhone || reservation?.customer_phone || reservation?.user?.phone || '';
  const phoneDisplay = rawPhone ? formatPhone(rawPhone) : '';
  const guideAssets = selfGuide?.assets || {};
  const guideConfig = { ...DEFAULT_GUIDE_CONFIG, ...(selfGuide?.guide_config || {}) };
  const hiddenSlots = Array.isArray(guideConfig.hidden_slots) ? guideConfig.hidden_slots : [];
  const hiddenSlotSet = new Set(hiddenSlots);
  const hasVisibleCarouselSlots = CAROUSEL_SLOT_KEYS.some((k) => !hiddenSlotSet.has(k));
  const kioskScannerUrl = resolveSelfGuideAssetUrl(guideAssets['IMG-06']);
  const kioskSpec = SELF_GUIDE_SLOT_MAP['IMG-06'];

  if (entryData.state === 'confirmed') {
    const earlyMins = entryData.early_minutes ?? 30;
    const isPayAtStore = reservation?.prepay?.status === 'pay_at_store';
    return (
      <div
        data-testid={`entry-pass-confirmed-${bookingRef}`}
        className="rounded-[14px] border border-[#8FB295] bg-[#EAF2EC] p-4 grid gap-3 text-[#1C4223]"
      >
        <div className="flex items-center gap-1.5 font-bold text-[17px] text-[#1C4223]">
          {isPayAtStore ? '預約已確認（當天現場現金結帳）' : '付款已確認'}
        </div>
        <div>
          <div className="text-[20px] font-bold font-num text-[#1C4223]">
            當天 {entryData.open_at || '—'} 起可進場
          </div>
          <div className="text-[13px] text-[#285230] mt-1 leading-relaxed">
            預約 {entryData.start || reservation?.start_time} 開始，最早可提前 {earlyMins} 分鐘。進場 QR 到時候會出現在這裡。
          </div>
        </div>
        <SelfServiceInfoCard
          title="半自助時段提醒"
          useCustomTitle={false}
          ruleConfig={guideConfig}
          ironText={entryData.iron_text}
          earlyMinutes={earlyMins}
          showPaymentLine={false}
          defaultExpanded={true}
          extraItems={[
            {
              label: '同行進門',
              text: '同行友人分開抵達時，請在門口報到機點「輸入手機」，輸入預約人手機號碼即可開門。'
            }
          ]}
        />
      </div>
    );
  }

  if (entryData.state === 'open') {
    const earlyMins = entryData.early_minutes ?? 30;
    return (
      <div
        data-testid={`entry-pass-open-${bookingRef}`}
        className="rounded-[14px] border border-[#DFDDD7] bg-white p-5 grid gap-3.5 text-center justify-items-center text-[#1C1A18]"
      >
        <div className="text-[18px] font-bold tracking-wide text-[#1C1A18]">進場 QR</div>

        <div className="p-2.5 bg-white rounded-[12px] border border-[#DFDDD7] flex flex-col items-center">
          <canvas
            ref={canvasRef}
            data-testid="entry-pass-qr-canvas"
            className="[image-rendering:pixelated]"
            style={{ width: 220, height: 220, imageRendering: 'pixelated' }}
          />
        </div>

        <div className="text-[14px] font-num text-[#524D48] flex items-center justify-center gap-1.5">
          <span className="font-extrabold text-[#7D4226]" data-testid="entry-pass-countdown">
            {formatCountdown(countdownSec)}
          </span>{' '}
          後自動更新
        </div>

        <div className="text-[13px] text-[#524D48] leading-relaxed max-w-[320px]">
          把進場 QR 對準門口報到機下方的掃碼口。QR 每 5 分鐘換一組，截圖會失效。
        </div>

        {phoneDisplay && (
          <div className="text-[12.5px] text-[#524D48]">
            沒辦法掃碼？在報到機按「電話報到」，輸入{' '}
            <span className="font-num font-bold text-[#1C1A18]">{phoneDisplay}</span>
          </div>
        )}

        {kioskScannerUrl && !hiddenSlotSet.has('IMG-06') && (
          <div className="w-full pt-3 border-t border-[#DFDDD7] grid gap-2 text-left">
            <div className="text-[13.5px] font-bold text-[#1C1A18]">報到機掃碼口長這樣</div>
            <button
              type="button"
              onClick={() =>
                setLightboxItem({
                  title: kioskSpec.shortTitle,
                  imageUrl: kioskScannerUrl,
                  imageAlt: kioskSpec.title,
                  caption: kioskSpec.customerCaption
                })
              }
              aria-label="放大檢視門口報到機掃碼口位置"
              className="relative aspect-square w-full rounded-[10px] overflow-hidden border border-[#DFDDD7] bg-[#211F1D] block p-0"
            >
              <img
                src={kioskScannerUrl}
                alt={kioskSpec.title}
                loading="lazy"
                className="w-full h-full object-cover block"
              />
              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-[8px] border border-[#C8C4BC] bg-white/95 px-2.5 py-1 text-[11.5px] font-bold text-[#1C1A18]">
                <ZoomIn className="w-3.5 h-3.5" />
                <span>放大看圖</span>
              </span>
            </button>
            <div className="text-[12.5px] text-[#524D48]">{kioskSpec.customerCaption}</div>
          </div>
        )}

        <SelfServiceInfoCard
          title="半自助時段提醒"
          useCustomTitle={false}
          ruleConfig={guideConfig}
          ironText={entryData.iron_text}
          earlyMinutes={earlyMins}
          showPaymentLine={false}
          defaultExpanded={true}
          className="w-full text-left"
          extraItems={[
            {
              label: '同行進門',
              text: '同行友人分開抵達時，請在門口報到機點「輸入手機」，輸入預約人手機號碼即可開門。'
            }
          ]}
        />

        <SelfGuideLightbox
          open={Boolean(lightboxItem)}
          title={lightboxItem?.title || ''}
          imageUrl={lightboxItem?.imageUrl || ''}
          imageAlt={lightboxItem?.imageAlt || ''}
          caption={lightboxItem?.caption || ''}
          onClose={() => setLightboxItem(null)}
        />
      </div>
    );
  }

  if (entryData.state === 'in') {
    const hasSeats = Array.isArray(entryData.seats) && entryData.seats.length > 0;
    const seatText = hasSeats ? entryData.seats.join('、') : '請自由選擇空位';
    const zoneText = entryData.zone ? `你的座位 · ${entryData.zone}` : '你的座位';
    const boardList =
      Array.isArray(entryData.boards) && entryData.boards.length > 0
        ? entryData.boards.map((b) => `${b.name} ×${b.quantity}`).join('、')
        : '';

    const timeInfo = computeTimeLeftInfo(entryData.until, nowTickMs + clockOffsetMs);
    const resolvedLineUrl = safeHttpUrl(
      globalSettings?.official_line_url || globalSettings?.line_button_url || selfGuide?.store?.line_url || ''
    );
    const resolvedPhone = String(globalSettings?.store_phone || selfGuide?.store?.phone || '').trim();

    return (
      <div
        data-testid={`entry-pass-in-${bookingRef}`}
        className="grid gap-3 text-[#1C1A18] min-w-0 max-w-full overflow-x-clip"
      >
        {/* 1. 頂部已進場整合狀態區（高對比深森綠 + 剩餘時間 + 再次進門條碼） */}
        <section
          aria-label="報到進場狀態"
          className="rounded-[14px] border border-[#8FB295] bg-[#EAF2EC] p-4 text-[#1C4223]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[19px] text-[#1C4223] flex items-center gap-1.5">
              <CheckCircle2 className="w-5 h-5 text-[#1C4223] shrink-0" />
              <span>已進場 {formatCheckinTime(entryData.first_checkin_at)}</span>
            </div>

            {timeInfo.label && (
              <div
                data-testid="entry-pass-time-left"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-bold font-num border ${
                  timeInfo.isClosingSoon
                    ? 'bg-[#FDF4E0] text-[#6B3F09] border-[#C9963B]'
                    : 'bg-white text-[#1C4223] border-[#8FB295]'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{timeInfo.label}</span>
              </div>
            )}
          </div>

          {timeInfo.isClosingSoon && (
            <div
              data-testid="entry-pass-closing-banner"
              className="mt-2.5 pt-2.5 border-t border-[#8FB295]/55 text-[13px] font-bold text-[#6B3F09] leading-relaxed"
            >
              距離今日結束剩下 {timeInfo.remainingMins} 分鐘：請準備將剩餘豆子倒回「拼豆牆」原格，並將作品連同底板放至「燙豆區」、於手機完成燙法或存版上傳。
            </div>
          )}

          <div className="mt-3 pt-3 border-t border-[#8FB295]/60">
            {showQr && (
              <div className="pb-3 grid gap-2.5 text-center justify-items-center">
                <div className="text-[14px] font-bold text-[#1C4223]">再次進門的動態 QR</div>
                <div className="p-2.5 bg-white rounded-[12px] border border-[#DFDDD7] flex flex-col items-center">
                  <canvas
                    ref={canvasRef}
                    data-testid="reentry-pass-qr-canvas"
                    className="[image-rendering:pixelated]"
                    style={{ width: 220, height: 220, imageRendering: 'pixelated' }}
                  />
                </div>
                <div className="text-[12.5px] font-num text-[#285230]">
                  <span className="font-bold text-[#1C4223]">{formatCountdown(countdownSec)}</span>{' '}
                  後自動更新（截圖無效）
                </div>
                {phoneDisplay && (
                  <div className="text-[12.5px] text-[#285230]">
                    或於報到機點「輸入手機」輸入：
                    <span className="font-num font-bold text-[#1C4223] ml-1">{phoneDisplay}</span>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              data-testid="entry-pass-reentry-toggle"
              onClick={(e) => {
                e.stopPropagation();
                setShowQr(!showQr);
              }}
              className="w-full min-h-[42px] rounded-[10px] border-[1.5px] border-[#8FB295] bg-white hover:bg-[#F6FAF7] hover:border-[#1C4223] text-[#1C4223] text-[13.5px] font-bold transition flex items-center justify-center"
            >
              {showQr ? '收起條碼' : '要再進門？顯示進場條碼'}
            </button>

            <div className="grid grid-cols-2 gap-2 mt-2">
              <a
                href={`/self-work/${encodeURIComponent(bookingRef)}?tab=iron`}
                data-testid="entry-pass-upload-iron-btn"
                className="min-h-[40px] rounded-[10px] bg-[#8B5B43] hover:bg-[#724a35] text-white text-[12.5px] font-bold flex items-center justify-center text-center px-2 transition"
              >
                上傳作品・選燙法
              </a>
              <a
                href={`/self-work/${encodeURIComponent(bookingRef)}?tab=storage`}
                data-testid="entry-pass-upload-storage-btn"
                className="min-h-[40px] rounded-[10px] border border-[#8B5B43] bg-white hover:bg-[#FAF7F2] text-[#8B5B43] text-[12.5px] font-bold flex items-center justify-center text-center px-2 transition"
              >
                未完成存版上傳
              </a>
            </div>
          </div>
        </section>

        {/* 2. 扁平單層統一資訊面板（1px 細線分隔，零卡片套卡片） */}
        <section
          aria-label="座位與店內導覽"
          className="rounded-[14px] border border-[#DFDDD7] bg-white divide-y divide-[#DFDDD7] overflow-hidden min-w-0 max-w-full"
        >
          {/* Band 1: 座位與智能板 */}
          <div className="p-4 min-w-0">
            <div className="text-[13px] font-bold text-[#524D48]">{zoneText}</div>
            <div
              data-testid="entry-pass-assigned-seats"
              className="font-num font-black text-[28px] leading-tight text-[#1C1A18] tracking-tight mt-0.5"
            >
              {seatText}
            </div>
            {boardList && (
              <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] bg-[#F6EFEA] text-[#5D2E18] text-[12.5px] font-bold">
                <LayoutGrid className="w-4 h-4 shrink-0" />
                <span>智能板：{boardList}（已放置於座位桌上）</span>
              </div>
            )}
          </div>

          {/* Band 2: 店內空間平面圖 */}
          {floorMapData && (
            <div data-testid="entry-pass-floor-map" className="p-4 grid gap-2 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap text-[13.5px] font-bold text-[#1C1A18]">
                <span>{hasSeats ? '你的座位在這裡' : '店內空間導覽（請自由選擇空位）'}</span>
                <span className="text-[12px] text-[#524D48] font-normal">
                  {hasSeats ? '綠色閃動的是你的座位' : '可對照下方圖示找尋拼豆牆與燙豆區'}
                </span>
              </div>
              <div className="rounded-[10px] bg-[#F7F7F5] p-2 overflow-hidden flex items-center justify-center">
                <FloorGuideMap floor={floorMapData} seatCodes={hasSeats ? entryData.seats : []} />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#524D48] pt-1">
                {hasSeats && (
                  <span className="inline-flex items-center gap-1.5">
                    <i className="w-2.5 h-2.5 rounded-full bg-[#1C4223] inline-block" />
                    你的座位
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <i className="w-2.5 h-2.5 rounded-full bg-[#7D4226] inline-block" />
                  入口
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <i className="w-2.5 h-2.5 rounded-full bg-[#C8C4BC] inline-block" />
                  {hasSeats ? '其他座位' : '座位'}
                </span>
              </div>
            </div>
          )}

          {/* Band 3: 5 步驟實景輪播（步驟 3 內嵌 PixDotDot 教學） */}
          {hasVisibleCarouselSlots && (
            <div className="p-4 min-w-0">
              <SelfGuidePhotoCarousel
                assets={guideAssets}
                smartBoardGuideEnabled={guideConfig.smart_board_guide_enabled}
                hiddenSlots={hiddenSlots}
              />
            </div>
          )}

          {/* Band 4: 店內實用小抄（Wi-Fi / 燙豆取件 / 5F 外部路線圖） */}
          <div className="p-4 min-w-0">
            <StorePracticalAccordion
              guideConfig={guideConfig}
              assets={guideAssets}
              ironText={entryData.iron_text}
            />
          </div>

          {/* Band 5: 離場前確認清單 */}
          <div className="p-4 min-w-0">
            <DepartureChecklist bookingRef={bookingRef} items={guideConfig.departure_checklist} />
          </div>

          {/* Band 6: 門市協助與同行友人指南 */}
          <div className="p-4 grid gap-2.5 min-w-0">
            <h2 className="m-0 text-[16px] font-bold text-[#1C1A18]">需要協助或有人晚到？</h2>
            <div className="grid grid-cols-2 gap-2">
              {resolvedLineUrl ? (
                <a
                  href={resolvedLineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="entry-pass-line-btn"
                  className="min-h-[42px] rounded-[10px] bg-[#085E2B] hover:bg-[#054921] text-white text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5 no-underline"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>官方 LINE 求助</span>
                </a>
              ) : (
                <button
                  type="button"
                  data-testid="entry-pass-line-btn"
                  onClick={() => showCustomerToast('請由官方 LINE 帳號聯絡門市人員', { type: 'info' })}
                  className="min-h-[42px] rounded-[10px] bg-[#085E2B] hover:bg-[#054921] text-white text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>官方 LINE 求助</span>
                </button>
              )}

              {resolvedPhone ? (
                <a
                  href={`tel:${resolvedPhone.replace(/[^0-9+]/g, '')}`}
                  data-testid="entry-pass-phone-btn"
                  className="min-h-[42px] rounded-[10px] border border-[#C8C4BC] bg-white hover:bg-[#F6EFEA] hover:border-[#7D4226] text-[#5D2E18] text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5 no-underline"
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>撥打門市電話</span>
                </a>
              ) : (
                <button
                  type="button"
                  data-testid="entry-pass-phone-btn"
                  onClick={() => showCustomerToast('門市尚未設定聯絡電話，請使用官方 LINE 聯絡', { type: 'info' })}
                  className="min-h-[42px] rounded-[10px] border border-[#C8C4BC] bg-white hover:bg-[#F6EFEA] hover:border-[#7D4226] text-[#5D2E18] text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>撥打門市電話</span>
                </button>
              )}
            </div>

            {onCopyCompanionGuide && reservation && (
              <div className="grid gap-2">
                <button
                  type="button"
                  data-testid="entry-pass-copy-companion-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopyCompanionGuide(reservation);
                  }}
                  className="w-full min-h-[42px] rounded-[10px] border border-[#C8C4BC] bg-white hover:bg-[#F6EFEA] hover:border-[#7D4226] text-[#5D2E18] text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>複製給同行友人的進場指南（含免登入指南頁）</span>
                </button>
                <a
                  href={buildLineShareUrl(buildCompanionGuideText(reservation, globalSettings))}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="entry-pass-line-share-btn"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full min-h-[42px] rounded-[10px] bg-[#085E2B] hover:bg-[#054921] text-white text-[13.5px] font-bold px-3 py-2 inline-flex items-center justify-center gap-1.5 no-underline"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>用 LINE 傳給同行友人</span>
                </a>
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  if (entryData.state === 'ended') {
    return (
      <div
        data-testid={`entry-pass-ended-${bookingRef}`}
        className="rounded-[14px] border border-[#DFDDD7] bg-[#F7F7F5] p-4 text-center text-[#524D48] text-[14px]"
      >
        今天的使用時間已結束
      </div>
    );
  }

  if (entryData.state === 'cancelled') {
    return (
      <div
        data-testid={`entry-pass-cancelled-${bookingRef}`}
        className="rounded-[14px] border border-[#DFDDD7] bg-[#F7F7F5] p-4 text-center text-[#524D48] text-[13.5px]"
      >
        這筆預約已取消，進場憑證已失效
      </div>
    );
  }

  return (
    <div
      data-testid={`entry-pass-unpaid-${bookingRef}`}
      className="rounded-[14px] border border-[#C9963B] bg-[#FDF4E0] p-4 text-center text-[#6B3F09] text-[13.5px]"
    >
      款項尚未完成對帳確認，對帳完成後才能使用進場 QR 與報到機開門
    </div>
  );
}
