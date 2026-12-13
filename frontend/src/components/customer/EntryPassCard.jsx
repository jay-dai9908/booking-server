import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, ChevronDown, ChevronUp, QrCode as QrIcon } from 'lucide-react';
import Button from './Button';
import { showCustomerToast } from './Toast';
import { formatPhone } from '../../utils/customer/format';
import api from '../../api/axios';
import FloorGuideMap from '../common/FloorGuideMap';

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
    // 台北時間顯示
    const timeStr = dt.toLocaleTimeString('zh-TW', {
      timeZone: 'Asia/Taipei',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    return timeStr;
  } catch {
    return '';
  }
}

function SelfServiceReminderList({ ironText, earlyMinutes = 30 }) {
  return (
    <div className="rounded-[12px] bg-white/60 border border-sg-line/60 p-3 text-[12.5px] text-sg-muted grid gap-1">
      <div className="font-bold text-sg-ink text-[13px] mb-0.5">半自助時段提醒</div>
      <div>• <b>對象：</b>僅限已經會玩拼豆的朋友</div>
      <div>• <b>教學：</b>當天部分時段沒有店員，無法現場教學</div>
      <div>• <b>燙豆區：</b>{ironText || '店員會在今天下午到店協助熨燙'}。作品完成後請連同底板放至燙豆區托盤，旁邊放上座位號碼牌</div>
      <div>• <b>進場：</b>當天在「我的預約」打開進場 QR，或輸入預約人手機號碼，在門口報到機報到；最早可提前 {earlyMinutes ?? 30} 分鐘進場</div>
      <div>• <b>同行進門：</b>同行友人分開抵達時，請在門口報到機點「輸入手機」，輸入預約人手機號碼即可開門。</div>
    </div>
  );
}

/**
 * EntryPassCard (Round 26 Item 4)
 * 顧客手機進場條碼卡片：
 * confirmed: 付款已確認，倒數/說明進場時間
 * open: 顯示動態條碼、倒數 5 分鐘自動刷新、防休眠、電話備援
 * in: 顯示已進場時間、座位、營業結束時間、LINE/熨燙資訊、再次進門條碼切換
 * ended: 今天的使用時間已結束
 */
export default function EntryPassCard({
  bookingRef,
  reservation,
  customerPhone,
  onCheckInSuccess,
  onRefreshParent
}) {
  const [entryData, setEntryData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showQr, setShowQr] = useState(false);
  const [guideOpen, setGuideOpen] = useState(true);
  const [countdownSec, setCountdownSec] = useState(300);
  const [floorMapData, setFloorMapData] = useState(null);

  const canvasRef = useRef(null);
  const isMountedRef = useRef(true);
  const prevStateRef = useRef(null);
  const prevSnapshotRef = useRef(null);
  const refreshingRef = useRef(false);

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

      const snapshot = JSON.stringify({
        state: data.state,
        seats: data.seats || [],
        zone: data.zone || '',
        until: data.until || '',
        iron_text: data.iron_text || '',
        boards: data.boards || []
      });

      // 偵測狀態由非 in 轉為 in 時切換畫面並顯示提示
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

  // 初始載入
  useEffect(() => {
    isMountedRef.current = true;
    fetchPass();
    return () => {
      isMountedRef.current = false;
    };
  }, [bookingRef]);

  // 2. 輪詢邏輯：confirmed 或 open 每 5 秒查一次；in 改為每 60 秒查一次；切到背景時暫停
  useEffect(() => {
    if (!entryData?.state) return;
    const currentState = entryData.state;
    const shouldPoll = currentState === 'confirmed' || currentState === 'open' || currentState === 'in';
    if (!shouldPoll) return;

    const intervalMs = currentState === 'in' ? 60000 : 5000;
    let pollTimer = null;

    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchPass({ silent: true });
    };

    pollTimer = setInterval(tick, intervalMs);

    const handleVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'visible') {
        tick();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [entryData?.state]);

  // 3. 倒數計時器與到期前 5 秒向伺服器換新
  useEffect(() => {
    if (!entryData?.code_expires_at) return;
    const isBarcodeVisible = entryData.state === 'open' || (entryData.state === 'in' && showQr);
    if (!isBarcodeVisible) return;

    const timer = setInterval(() => {
      const nowSec = Math.floor(Date.now() / 1000);
      const remaining = Math.max(0, entryData.code_expires_at - nowSec);
      setCountdownSec(remaining);

      // 到期前 5 秒向伺服器換新的一組
      if (remaining <= 5 && !refreshingRef.current) {
        refreshingRef.current = true;
        fetchPass({ silent: true });
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [entryData?.code_expires_at, entryData?.state, showQr]);

  // 4. 繪製 QR Canvas（整數倍率高解析點陣，CSS 維持 220px 顯示）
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
      <div className="rounded-[16px] border border-sg-line bg-sg-paper p-4 text-center text-sg-muted text-[13px] animate-pulse">
        載入進場資訊中...
      </div>
    );
  }

  if (!entryData) return null;

  const rawPhone = customerPhone || reservation?.customer_phone || reservation?.user?.phone || '';
  const phoneDisplay = rawPhone ? formatPhone(rawPhone) : '';

  // 狀態渲染
  if (entryData.state === 'confirmed') {
    const earlyMins = entryData.early_minutes ?? 30;
    return (
      <div
        data-testid={`entry-pass-confirmed-${bookingRef}`}
        className="rounded-[16px] border border-sg-sage bg-sg-sage-soft p-4 grid gap-3 text-sg-ink"
      >
        <div className="flex items-center gap-1.5 font-bold text-[17px] text-sg-sage-ink">
          付款已確認
        </div>
        <div>
          <div className="text-[20px] font-bold font-num text-sg-ink">
            當天 {entryData.open_at || '—'} 起可進場
          </div>
          <div className="text-[13px] text-sg-muted mt-1 leading-relaxed">
            預約 {entryData.start || reservation?.start_time} 開始，最早可提前 {earlyMins} 分鐘。進場 QR 到時候會出現在這裡。
          </div>
        </div>
        <SelfServiceReminderList ironText={entryData.iron_text} earlyMinutes={earlyMins} />
      </div>
    );
  }

  if (entryData.state === 'open') {
    const earlyMins = entryData.early_minutes ?? 30;
    return (
      <div
        data-testid={`entry-pass-open-${bookingRef}`}
        className="rounded-[16px] border border-sg-line bg-white p-5 grid gap-3.5 text-center justify-items-center text-sg-ink shadow-sm"
      >
        <div className="text-[18px] font-bold tracking-wide text-sg-ink">進場 QR</div>

        <div className="p-2.5 bg-white rounded-[14px] border border-sg-line shadow-inner flex flex-col items-center">
          <canvas
            ref={canvasRef}
            data-testid="entry-pass-qr-canvas"
            className="[image-rendering:pixelated]"
            style={{ width: 220, height: 220, imageRendering: 'pixelated' }}
          />
        </div>

        <div className="text-[14px] font-num text-sg-muted flex items-center justify-center gap-1.5">
          <span className="font-extrabold text-sg-brown" data-testid="entry-pass-countdown">
            {formatCountdown(countdownSec)}
          </span>{' '}
          後自動更新
        </div>

        <div className="text-[13px] text-sg-muted leading-relaxed max-w-[320px]">
          把進場 QR 對準門口報到機下方的掃碼口。QR 每 5 分鐘換一組，截圖會失效。
        </div>

        {phoneDisplay && (
          <div className="text-[12.5px] text-sg-muted">
            沒辦法掃碼？在報到機按「電話報到」，輸入{' '}
            <span className="font-num font-bold text-sg-ink">{phoneDisplay}</span>
          </div>
        )}

        <SelfServiceReminderList ironText={entryData.iron_text} earlyMinutes={earlyMins} />
      </div>
    );
  }

  if (entryData.state === 'in') {
    const hasSeats = Array.isArray(entryData.seats) && entryData.seats.length > 0;
    const seatText = hasSeats ? entryData.seats.join('、') : '請自由選擇空位';
    const zoneText = entryData.zone ? `你的座位 · ${entryData.zone}` : '你的座位';
    const boardList = Array.isArray(entryData.boards) && entryData.boards.length > 0
      ? entryData.boards.map((b) => `${b.name} ×${b.quantity}`).join('、')
      : '';
    const resolvedIronText = entryData.iron_text || '店員會在今天下午到店協助熨燙';

    return (
      <div
        data-testid={`entry-pass-in-${bookingRef}`}
        className="rounded-[16px] border border-sg-sage bg-sg-sage-soft p-5 grid gap-4 text-sg-ink shadow-sm"
      >
        <div className="flex items-center justify-between">
          <div className="font-bold text-[18px] text-sg-sage-ink flex items-center gap-1.5">
            <CheckCircle2 className="w-5 h-5 text-sg-sage-ink" />
            已進場 {formatCheckinTime(entryData.first_checkin_at)}
          </div>
        </div>

        <div className="rounded-[12px] bg-white/75 border border-sg-sage/40 p-3.5 grid gap-1">
          <div className="text-[13px] text-sg-muted">{zoneText}</div>
          <div
            data-testid="entry-pass-assigned-seats"
            className="font-num font-black text-[26px] text-sg-ink tracking-tight"
          >
            {seatText}
          </div>
        </div>

        {floorMapData && (
          <div
            data-testid="entry-pass-floor-map"
            className="rounded-[12px] bg-white/75 border border-sg-sage/40 p-3.5 grid gap-2"
          >
            <div className="flex items-center justify-between gap-2 text-[13px] font-bold text-sg-ink">
              <span>{hasSeats ? '你的座位在這裡' : '店內空間導覽（請自由選擇空位）'}</span>
              <span className="text-[12px] text-sg-muted font-normal">
                {hasSeats ? '綠色閃動的是你的座位' : '可對照下方圖示找尋拼豆牆與燙豆區'}
              </span>
            </div>
            <div className="rounded-[10px] bg-sg-bg p-2 overflow-hidden flex items-center justify-center">
              <FloorGuideMap floor={floorMapData} seatCodes={hasSeats ? entryData.seats : []} />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-sg-muted pt-1 border-t border-sg-sage/20">
              {hasSeats && (
                <span className="inline-flex items-center gap-1.5">
                  <i className="w-2.5 h-2.5 rounded-full bg-[#5F7A55] inline-block" />
                  你的座位
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-full bg-[#8B5B43] inline-block" />
                入口
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-full bg-[#D3CAC0] inline-block" />
                {hasSeats ? '其他座位' : '座位'}
              </span>
            </div>
          </div>
        )}

        <div className="grid gap-2 text-[13.5px]">
          <div className="flex items-baseline gap-2">
            <span className="text-sg-muted">今天可使用到</span>
            <span className="font-num font-bold text-[18px] text-sg-ink">
              {entryData.until || '—'}
            </span>
          </div>
          <div className="text-[12.5px] text-sg-muted leading-relaxed">
            <b>進出：</b>期間憑進場 QR{phoneDisplay ? ' 或電話' : ''}可自由進出
          </div>
          <div className="text-[12.5px] text-sg-muted leading-relaxed">
            <b>同行進門：</b>同行的人分開到時，請用預約人的手機號碼在報到機報到。
          </div>
          <div className="text-[12.5px] text-sg-muted leading-relaxed">
            <b>燙豆區／取件：</b>{resolvedIronText}。作品完成後請連同底板放至燙豆區托盤，旁邊放上座位號碼牌
          </div>
          {boardList && (
            <div className="text-[12.5px] text-sg-muted">
              <b>智能板：</b>
              <span className="font-bold text-sg-ink">{boardList}</span>
            </div>
          )}
        </div>

        {/* 4 步驟淺底輔助卡（預設展開、右上角可收合） */}
        <div
          data-testid="entry-pass-in-guide"
          className="rounded-[12px] bg-white/80 border border-sg-sage/35 p-3.5 grid gap-2 text-[12.5px] text-sg-muted"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13.5px] font-bold text-sg-ink">進門後跟著這樣做</div>
            <button
              type="button"
              data-testid="entry-pass-in-guide-toggle"
              onClick={(e) => {
                e.stopPropagation();
                setGuideOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 text-[12px] font-bold text-sg-brown px-1.5 py-0.5 rounded hover:bg-sg-brown-soft/50"
            >
              {guideOpen ? (
                <>
                  收合
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  展開
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
          {guideOpen && (
            <div className="grid gap-2 leading-relaxed pt-1 border-t border-sg-sage/20">
              <div>
                <div className="font-bold text-sg-ink">步驟 1｜找到座位</div>
                <div>
                  {hasSeats
                    ? `請對照上方平面圖入座 ${entryData.seats.join('、')}${entryData.zone ? `（${entryData.zone}）` : ''}。`
                    : '請先在店內尋找空位入座，對照上方平面圖可確認各區位置。'}
                </div>
              </div>
              <div>
                <div className="font-bold text-sg-ink">步驟 2｜拿傳統板與拼豆牆色豆</div>
                <div>
                  請至自助區拿取傳統拼豆板、鑷子與豆盤；色豆請至「拼豆牆」取用，使用後請務必倒回原本相同色號的格子。
                </div>
                {boardList && (
                  <div className="mt-0.5 text-sg-brown font-medium">
                    您加租的智能板（{boardList}）已先放置於座位桌上，使用完畢請留置桌面歸位。
                  </div>
                )}
              </div>
              <div>
                <div className="font-bold text-sg-ink">步驟 3｜作品完成放燙豆區</div>
                <div>
                  作品完成後，請連同底板平放在「燙豆區」托盤上，並在旁邊放上您的座位號碼牌（{resolvedIronText}）。
                </div>
              </div>
              <div>
                <div className="font-bold text-sg-ink">步驟 4｜中途外出與離場收尾</div>
                <ul className="list-disc pl-4 grid gap-0.5 mt-0.5">
                  <li>中途外出：請按門旁開門鈕開門；回店時點擊下方「要再進門？顯示進場條碼」掃碼，或在報到機輸入預約人手機號碼。</li>
                  <li>同行分開到：後到的朋友在報到機輸入預約人手機號碼即可進場。</li>
                  <li>離場前：請將色豆倒回原格、椅子靠好，可直接離開免再掃碼。</li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {showQr && (
          <div className="pt-3 border-t border-sg-sage/40 grid gap-3 text-center justify-items-center">
            <div className="text-[14px] font-bold text-sg-ink">再次進門的 QR</div>
            <div className="p-2.5 bg-white rounded-[14px] border border-sg-line flex flex-col items-center">
              <canvas
                ref={canvasRef}
                data-testid="reentry-pass-qr-canvas"
                className="[image-rendering:pixelated]"
                style={{ width: 220, height: 220, imageRendering: 'pixelated' }}
              />
            </div>
            <div className="text-[12px] font-num text-sg-muted">
              <span className="font-bold text-sg-brown">{formatCountdown(countdownSec)}</span> 後自動更新
            </div>
            {phoneDisplay && (
              <div className="text-[12px] text-sg-muted">
                在報到機也可以用電話報到：{phoneDisplay}
              </div>
            )}
          </div>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            setShowQr(!showQr);
          }}
          className="w-full mt-1 font-bold"
        >
          {showQr ? '收起條碼' : '要再進門？顯示進場條碼'}
        </Button>
      </div>
    );
  }

  if (entryData.state === 'ended') {
    return (
      <div
        data-testid={`entry-pass-ended-${bookingRef}`}
        className="rounded-[16px] border border-sg-line bg-sg-bg p-4 text-center text-sg-muted text-[14px]"
      >
        今天的使用時間已結束
      </div>
    );
  }

  if (entryData.state === 'cancelled') {
    return (
      <div
        data-testid={`entry-pass-cancelled-${bookingRef}`}
        className="rounded-[16px] border border-sg-line bg-sg-bg p-4 text-center text-sg-muted text-[13.5px]"
      >
        這筆預約已取消，進場憑證已失效
      </div>
    );
  }

  return (
    <div
      data-testid={`entry-pass-unpaid-${bookingRef}`}
      className="rounded-[16px] border border-sg-honey bg-sg-honey-soft p-4 text-center text-sg-ink text-[13.5px]"
    >
      款項尚未完成對帳確認，對帳完成後才能使用進場 QR 與報到機開門
    </div>
  );
}
