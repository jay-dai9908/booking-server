import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Camera,
  Check,
  AlertTriangle,
  ExternalLink,
  QrCode,
  Flame,
  Archive,
  ChevronLeft,
  Image as ImageIcon,
  Star,
  ZoomIn,
  X
} from 'lucide-react';
import api from '../../api/axios';

const TABS = [
  { id: 'pass', label: '進場條碼', icon: QrCode },
  { id: 'iron', label: '上傳作品・選燙法', icon: Flame },
  { id: 'storage', label: '未完成存版', icon: Archive }
];

const STATUS_LABELS = {
  pending: { label: '處理中', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  done: { label: '已燙好／已完成', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  picked_up: { label: '已取回', cls: 'bg-gray-100 text-gray-600 border-gray-200' }
};

function formatCountdown(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Compress selected image on client via Canvas to JPEG (max edge <= 1600px, quality 0.82).
 */
async function compressImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式無法解析'));
      img.onload = () => {
        const maxEdge = 1600;
        let { width, height } = img;
        if (width > maxEdge || height > maxEdge) {
          if (width >= height) {
            height = Math.round((height * maxEdge) / width);
            width = maxEdge;
          } else {
            width = Math.round((width * maxEdge) / height);
            height = maxEdge;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function ScopedWorkPhoto({ photoUrl, token, purged, alt = '已上傳作品' }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (purged || !photoUrl) return undefined;
    let active = true;
    let objectUrl = null;
    const headers = token ? { 'X-Self-Work-Token': token } : {};
    api
      .get(photoUrl.replace(/^\/api/, ''), { responseType: 'blob', headers })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setSrc(objectUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoUrl, token, purged]);

  if (purged) {
    return (
      <div className="w-16 h-16 rounded-xl bg-gray-100 border border-gray-200 flex items-center justify-center text-[10px] text-gray-500 text-center px-1 shrink-0">
        圖片已清理
      </div>
    );
  }
  if (!src) {
    return (
      <div className="w-16 h-16 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] flex items-center justify-center shrink-0">
        <ImageIcon className="w-4 h-4 text-[#8C8279]" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className="w-16 h-16 rounded-xl object-cover border border-[#E8DEC8] shrink-0"
    />
  );
}

export default function SelfWorkUploadPage() {
  const { bookingRef } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const scopedToken = searchParams.get('t') || '';

  const initialTab = TABS.some((t) => t.id === searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'iron';
  const [activeTab, setActiveTab] = useState(initialTab);

  const [workData, setWorkData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Pass QR state
  const [entryData, setEntryData] = useState(null);
  const [countdownSec, setCountdownSec] = useState(300);
  const canvasRef = useRef(null);

  // Upload form state
  const [selectedMethodId, setSelectedMethodId] = useState(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [confirmedIdentity, setConfirmedIdentity] = useState(false);
  const [note, setNote] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [sampleLightbox, setSampleLightbox] = useState(null);

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    setFeedback(null);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  const tokenHeaders = scopedToken ? { 'X-Self-Work-Token': scopedToken } : {};

  const loadWorkData = useCallback(async () => {
    if (!bookingRef) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get(`/self-works/booking/${encodeURIComponent(bookingRef)}`, {
        headers: scopedToken ? { 'X-Self-Work-Token': scopedToken } : {}
      });
      const d = res.data;
      setWorkData(d);
      if (d?.is_logged_in && d?.prefill) {
        setCustomerName((prev) => prev || d.prefill.customer_name || '');
        setCustomerPhone((prev) => prev || d.prefill.customer_phone || '');
      }
      if (Array.isArray(d?.iron_methods) && d.iron_methods.length > 0) {
        setSelectedMethodId((prev) => prev || d.iron_methods[0].id);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || '無法開啟作品上傳頁，請確認連結是否有效或未過期。');
    } finally {
      setLoading(false);
    }
  }, [bookingRef, scopedToken]);

  const loadEntryPass = useCallback(async () => {
    if (!bookingRef) return;
    try {
      const res = await api.get(`/reservations/${encodeURIComponent(bookingRef)}/entry`, {
        headers: scopedToken ? { 'X-Self-Work-Token': scopedToken } : {}
      });
      setEntryData(res.data);
      if (res.data?.code_expires_at) {
        const nowSec = Math.floor(Date.now() / 1000);
        setCountdownSec(Math.max(0, res.data.code_expires_at - nowSec));
      }
    } catch {
      // pass tab silently falls back if unavailable
    }
  }, [bookingRef, scopedToken]);

  useEffect(() => {
    loadWorkData();
  }, [loadWorkData]);

  useEffect(() => {
    if (activeTab === 'pass') {
      loadEntryPass();
    }
  }, [activeTab, loadEntryPass]);

  useEffect(() => {
    if (activeTab !== 'pass' || !entryData?.code || !canvasRef.current) return;
    const canvas = canvasRef.current;
    QRCode.toCanvas(canvas, entryData.code, {
      scale: 16,
      margin: 1,
      errorCorrectionLevel: 'M'
    })
      .then(() => {
        if (!canvas) return;
        canvas.style.width = '220px';
        canvas.style.height = '220px';
        canvas.style.imageRendering = 'pixelated';
      })
      .catch(() => {});
  }, [activeTab, entryData?.code]);

  useEffect(() => {
    if (activeTab !== 'pass' || !entryData?.code_expires_at) return undefined;
    const timer = setInterval(() => {
      const remain = Math.max(0, entryData.code_expires_at - Math.floor(Date.now() / 1000));
      setCountdownSec(remain);
      if (remain <= 0) loadEntryPass();
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTab, entryData?.code_expires_at, loadEntryPass]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    setFeedback(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPhotoDataUrl(dataUrl);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || '圖片處理失敗，請改選其他照片' });
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback(null);
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.replace(/\D/g, '');
    if (!cleanName || cleanName.length > 30) {
      setFeedback({ type: 'error', text: '請填寫正確的顧客姓名（1 至 30 字）' });
      return;
    }
    if (!/^09\d{8}$/.test(cleanPhone)) {
      setFeedback({ type: 'error', text: '請填寫 09 開頭的 10 碼手機號碼' });
      return;
    }
    if (workData?.is_logged_in && !confirmedIdentity) {
      setFeedback({ type: 'error', text: '請先勾選確認姓名與手機號碼無誤' });
      return;
    }
    const workType = activeTab === 'storage' ? 'storage' : 'iron';
    const isNoteVisible = workType === 'iron'
      ? workData?.show_iron_note !== false
      : workData?.show_storage_note !== false;
    if (workType === 'iron' && !selectedMethodId) {
      setFeedback({ type: 'error', text: '請先選擇一種燙法' });
      return;
    }

    setSubmitting(true);
    try {
      await api.post(
        `/self-works/booking/${encodeURIComponent(bookingRef)}`,
        {
          work_type: workType,
          iron_method_id: workType === 'iron' ? selectedMethodId : null,
          customer_name: cleanName,
          customer_phone: cleanPhone,
          note: isNoteVisible ? note.trim() : '',
          photo_data_url: photoDataUrl || null
        },
        { headers: tokenHeaders }
      );
      setNote('');
      setPhotoDataUrl('');
      setConfirmedIdentity(false);
      setFeedback({
        type: 'success',
        text: workType === 'iron' ? '作品與燙法已送出，請將作品連同底板平放至「燙豆區」。' : '未完成作品存版已登記完成。'
      });
      await loadWorkData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '送出失敗，請稍後再試' });
    } finally {
      setSubmitting(false);
    }
  };

  // External browser fallback URL preserving tab & scoped token (supports logged-in owner)
  const effectiveExternalToken = scopedToken || workData?.scoped_token || '';
  const externalParams = new URLSearchParams();
  externalParams.set('tab', activeTab);
  if (effectiveExternalToken) externalParams.set('t', effectiveExternalToken);
  externalParams.set('openExternalBrowser', '1');
  const externalBrowserUrl = `${window.location.origin}/self-work/${encodeURIComponent(bookingRef || '')}?${externalParams.toString()}`;

  const freeMethods = (workData?.iron_methods || []).filter((m) => (m.extra_price || 0) === 0);
  const paidMethods = (workData?.iron_methods || []).filter((m) => (m.extra_price || 0) > 0);
  const isFormTab = activeTab === 'iron' || activeTab === 'storage';
  const showNoteField = activeTab === 'iron'
    ? workData?.show_iron_note !== false
    : workData?.show_storage_note !== false;
  const identityStepNo = activeTab === 'iron' ? (showNoteField ? 4 : 3) : (showNoteField ? 3 : 2);

  const renderMethodCard = (m, { isPaid = false } = {}) => {
    const selected = selectedMethodId === m.id;
    return (
      <div
        key={m.id}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        data-testid={`iron-method-btn-${m.code}`}
        onClick={() => setSelectedMethodId(m.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedMethodId(m.id);
          }
        }}
        className={`relative px-2.5 py-2.5 rounded-xl border text-xs font-bold text-left transition cursor-pointer select-none flex items-center gap-2.5 ${
          selected
            ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
            : 'bg-[#FAF7F2] text-[#3E332B] border-[#E8DEC8] hover:border-[#8B5B43]'
        }`}
      >
        {m.sample_photo_url && (
          <button
            type="button"
            data-testid={`iron-method-zoom-${m.code}`}
            aria-label={`放大查看 ${m.name} 樣本圖`}
            title="點圖放大"
            onClick={(e) => {
              e.stopPropagation();
              setSampleLightbox({
                name: m.name,
                extra_price: m.extra_price || 0,
                url: m.sample_photo_url
              });
            }}
            className="relative w-16 h-16 rounded-lg overflow-hidden border border-black/15 bg-white shrink-0 block"
          >
            <img
              src={m.sample_photo_url}
              alt={`${m.name} 樣本圖`}
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-0.5 right-0.5 inline-flex items-center justify-center w-4 h-4 rounded bg-black/70 text-white">
              <ZoomIn className="w-2.5 h-2.5" />
            </span>
          </button>
        )}
        <div className={`min-w-0 flex-1 ${isPaid ? 'flex items-center justify-between gap-1' : 'flex items-center flex-wrap gap-1'}`}>
          <span className="truncate">{m.name}</span>
          {m.sample_photo_url && !isPaid && (
            <span className={`text-[10px] font-normal basis-full ${selected ? 'text-white/80' : 'text-[#8C8279]'}`}>
              點左圖放大
            </span>
          )}
          {isPaid ? (
            <span className={`text-[11px] ${selected ? 'text-amber-200' : 'text-[#8B5B43]'}`}>
              +NT${m.extra_price}
            </span>
          ) : (
            m.is_popular && (
              <span
                className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full ${
                  selected ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                }`}
              >
                <Star className="w-2.5 h-2.5" />
                熱門
              </span>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#3E332B] pb-12 overflow-x-clip">
      <div className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/history"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#8B5B43] hover:underline"
          >
            <ChevronLeft className="w-4 h-4" />
            返回我的預約
          </Link>
          <span className="text-xs font-bold text-[#6D5D52]">拾光製所</span>
        </div>

        {/* External browser fallback banner */}
        <a
          href={externalBrowserUrl}
          data-testid="open-external-browser-link"
          className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold"
        >
          <span>無法選擇照片？點此改用 Safari／Chrome 開啟</span>
          <ExternalLink className="w-4 h-4 shrink-0" />
        </a>

        {/* Title */}
        <div className="bg-white rounded-2xl border border-[#E8DEC8] p-4">
          <h1 className="text-lg font-bold text-[#3E332B]">作品燙法與未完成存版</h1>
          {workData && (
            <p className="text-xs text-[#6D5D52] mt-1">
              預約日期：{workData.session_date}
              {workData.assigned_seats?.length > 0
                ? ` · 座位：${workData.assigned_seats.join('、')}`
                : ' · 請自由選擇空位'}
            </p>
          )}
        </div>

        {/* 3 tabs */}
        <div
          role="tablist"
          aria-label="半自助作品與條碼分頁"
          className="flex bg-white rounded-xl border border-[#E8DEC8] p-1 gap-1"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={`self-work-tab-${tab.id}`}
                onClick={() => switchTab(tab.id)}
                className={`flex-1 flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition ${
                  selected ? 'bg-[#8B5B43] text-white' : 'text-[#6D5D52] hover:bg-[#FAF7F2]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl border border-[#E8DEC8] p-8 text-center text-xs text-gray-500">
            載入預約資料中...
          </div>
        ) : errorMsg ? (
          <div
            data-testid="self-work-error"
            className="bg-red-50 rounded-2xl border border-red-200 p-5 text-xs font-bold text-red-700 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : (
          <>
            {/* Pass Tab */}
            {activeTab === 'pass' && (
              <div
                data-testid="self-work-panel-pass"
                className="bg-white rounded-2xl border border-[#E8DEC8] p-5 text-center space-y-3"
              >
                <div className="text-base font-bold text-[#3E332B]">動態進場 QR</div>
                {entryData?.code ? (
                  <>
                    <div className="inline-block p-2.5 bg-white border border-[#E8DEC8] rounded-xl">
                      <canvas
                        ref={canvasRef}
                        data-testid="self-work-qr-canvas"
                        className="[image-rendering:pixelated]"
                        style={{ width: 220, height: 220 }}
                      />
                    </div>
                    <div className="text-xs text-[#6D5D52]">
                      <span className="font-bold text-[#8B5B43]">{formatCountdown(countdownSec)}</span> 後自動更新（截圖無效）
                    </div>
                    <p className="text-xs text-[#6D5D52]">
                      請將動態條碼對準門口「入口」報到機掃碼口，或改輸入預約人手機號碼。
                    </p>
                  </>
                ) : (
                  <div className="py-6 text-xs text-[#6D5D52]">
                    目前時段尚未開放進場條碼，請確認預約已付款且已進入可進場時間。
                  </div>
                )}
              </div>
            )}

            {/* Upload Form (Iron or Storage) */}
            {isFormTab && (
              <form
                onSubmit={handleSubmit}
                data-testid={`self-work-form-${activeTab}`}
                className="bg-white rounded-2xl border border-[#E8DEC8] p-4 space-y-4"
              >
                {feedback && (
                  <div
                    data-testid="self-work-feedback"
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                      feedback.type === 'error'
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    {feedback.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
                    <span>{feedback.text}</span>
                  </div>
                )}

                {/* Photo input (NO capture attribute so users can pick from album or camera) */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#3E332B]">
                    {activeTab === 'iron' ? '1. 上傳作品照片（建議清晰拍攝正面）' : '1. 上傳未完成作品與底板照片'}
                  </div>
                  <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-[#DFDDD7] bg-[#FAF7F2] cursor-pointer hover:border-[#8B5B43] transition">
                    <input
                      type="file"
                      accept="image/*"
                      data-testid="self-work-photo-input"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                    {photoDataUrl ? (
                      <img
                        src={photoDataUrl}
                        alt="作品預覽"
                        className="w-full max-w-[320px] aspect-square object-contain rounded-lg border border-[#E8DEC8] bg-[#FAF7F2]"
                      />
                    ) : (
                      <>
                        <Camera className="w-6 h-6 text-[#8B5B43]" />
                        <span className="text-xs font-bold text-[#8B5B43]">
                          {compressing ? '壓縮處理中...' : '點此從相簿選擇或拍照'}
                        </span>
                      </>
                    )}
                  </label>
                </div>

                {/* Ironing method selector */}
                {activeTab === 'iron' && (
                  <div className="space-y-3">
                    <div className="text-xs font-bold text-[#3E332B]">2. 選擇「燙豆區」燙法</div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-[#6D5D52]">免費燙法</div>
                      <div className="grid grid-cols-2 gap-2">
                        {freeMethods.map((m) => renderMethodCard(m, { isPaid: false }))}
                      </div>
                    </div>

                    {paidMethods.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-[#6D5D52]">加價區</div>
                        <div className="grid grid-cols-2 gap-2">
                          {paidMethods.map((m) => renderMethodCard(m, { isPaid: true }))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Note */}
                {showNoteField && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#3E332B]">
                      {activeTab === 'iron' ? '3. 備註（選填）' : '2. 存版說明（選填）'}
                    </label>
                    <textarea
                      rows={2}
                      maxLength={300}
                      data-testid="self-work-note-input"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={activeTab === 'iron' ? '例如：雙面都燙、鑰匙圈孔留白...' : '例如：還有半張底板未完成、下次續拼'}
                      className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs focus:bg-white focus:border-[#8B5B43] outline-none resize-none"
                    />
                  </div>
                )}

                {/* Mandatory customer identity confirmation */}
                <div className="bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[#3E332B]">
                    {`${identityStepNo}. 確認聯絡姓名與手機號碼（必填）`}
                  </div>
                  {!workData?.is_logged_in && (workData?.customer_hint?.name_masked || workData?.customer_hint?.phone_masked) && (
                    <div className="text-[11px] text-[#6D5D52]">
                      預約參考：{workData.customer_hint.name_masked} / {workData.customer_hint.phone_masked}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      maxLength={30}
                      data-testid="self-work-name-input"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="顧客姓名"
                      className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-xs"
                    />
                    <input
                      type="tel"
                      required
                      maxLength={12}
                      data-testid="self-work-phone-input"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="手機（09 開頭 10 碼）"
                      className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-lg text-xs font-mono"
                    />
                  </div>
                  {workData?.is_logged_in && (
                    <label className="flex items-center gap-2 text-xs text-[#3E332B] cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="self-work-confirm-checkbox"
                        checked={confirmedIdentity}
                        onChange={(e) => setConfirmedIdentity(e.target.checked)}
                        className="rounded border-gray-300"
                      />
                      <span>我確認以上姓名與手機號碼正確無誤</span>
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  data-testid="self-work-submit-btn"
                  disabled={submitting || compressing}
                  className="w-full py-3 rounded-xl bg-[#085E2B] hover:bg-[#064a22] text-white text-sm font-bold transition disabled:opacity-50"
                >
                  {submitting ? '送出中...' : activeTab === 'iron' ? '送出作品與燙法' : '送出未完成存版紀錄'}
                </button>
              </form>
            )}

            {/* Uploaded works list */}
            <div className="bg-white rounded-2xl border border-[#E8DEC8] p-4 space-y-3">
              <div className="text-xs font-bold text-[#3E332B]">
                本次已上傳紀錄（{(workData?.works || []).length}）
              </div>
              {(workData?.works || []).length === 0 ? (
                <div className="text-xs text-gray-400 text-center py-4">目前尚未上傳任何作品紀錄</div>
              ) : (
                <div className="space-y-2.5">
                  {(workData?.works || []).map((w) => {
                    const badge = STATUS_LABELS[w.status] || { label: w.status, cls: 'bg-gray-100 text-gray-600 border-gray-200' };
                    return (
                      <div key={w.id} data-testid={`self-work-uploaded-${w.id}`} className="flex items-start gap-3 p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8]">
                        <ScopedWorkPhoto
                          photoUrl={w.photo_url}
                          token={scopedToken}
                          purged={w.photo_purged}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-[#3E332B]">
                              {w.work_type === 'iron'
                                ? `${w.iron_method_name_snapshot || '燙豆'}${w.iron_extra_price_snapshot > 0 ? ` (+$${w.iron_extra_price_snapshot})` : ''}`
                                : '未完成存版'}
                            </span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </div>
                          {w.note && <div className="text-xs text-[#6D5D52] break-words">{w.note}</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {sampleLightbox && (
        <div
          data-testid="iron-sample-lightbox"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setSampleLightbox(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-3 space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-bold text-[#3E332B] truncate">{sampleLightbox.name}</span>
                {sampleLightbox.extra_price > 0 ? (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold shrink-0">
                    +NT${sampleLightbox.extra_price}
                  </span>
                ) : (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold shrink-0">
                    免費燙法
                  </span>
                )}
              </div>
              <button
                type="button"
                data-testid="iron-sample-lightbox-close"
                aria-label="關閉樣本圖預覽"
                onClick={() => setSampleLightbox(null)}
                className="p-1 rounded-lg hover:bg-gray-100 text-[#6D5D52]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={sampleLightbox.url}
              alt={`${sampleLightbox.name} 樣本大圖`}
              className="w-full max-h-[70vh] object-contain rounded-xl bg-[#FAF7F2]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
