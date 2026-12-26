import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Send,
  Search,
  ImagePlus,
  Image as ImageIcon,
  Zap,
  X,
  RefreshCw,
  Clock,
  ExternalLink,
  CalendarCheck,
  AlertTriangle,
  MapPin,
  Eye,
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Pencil,
  Check,
  BookOpen
} from 'lucide-react';
import LineMessageStackPreview from './LineMessageStackPreview';
import LineMessageSnapshotViewer from './LineMessageSnapshotViewer';
import {
  compressImageFileToDataUrl,
  formatTaipeiDateTime,
  getEventTypeLabel
} from './lineImageHelper';

const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六'];

function formatBookingDateLabel(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '—';
  const [, m, d] = ymd.split('-');
  const wk = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  return `${Number(m)}/${Number(d)}（週${WEEKDAY_ZH[wk]}）`;
}

function getBookingStatusBadge(b) {
  if (b.status === 'cancelled') {
    return { label: '已取消', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  if (b.is_checked_in || b.attendance === 'checked_in') {
    return { label: '已報到', cls: 'bg-[#E6F4EA] text-[#085E2B] border-[#B7DFC5]' };
  }
  if (b.attendance === 'no_show') {
    return { label: '未到', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  if (b.is_self_service && b.prepay?.status) {
    const pStatus = b.prepay.status;
    if (pStatus === 'pending_payment') return { label: '待匯款', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    if (pStatus === 'reported_pending_verify') return { label: '對帳中', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
    if (pStatus === 'mismatch') return { label: '金額不符', cls: 'bg-red-50 text-red-700 border-red-200' };
    if (pStatus === 'pay_at_store') return { label: '當天現金', cls: 'bg-[#FBF3E8] text-[#8B5B43] border-[#E7D4BD]' };
    if (pStatus === 'verified') return { label: '已對帳', cls: 'bg-[#E6F4EA] text-[#085E2B] border-[#B7DFC5]' };
    if (pStatus === 'expired') return { label: '已逾期', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  if (b.billing_status === 'paid' || b.is_paid) {
    return { label: '已結清', cls: 'bg-[#E6F4EA] text-[#085E2B] border-[#B7DFC5]' };
  }
  if (b.billing_status === 'waived') {
    return { label: '免收', cls: 'bg-[#E6F4EA] text-[#085E2B] border-[#B7DFC5]' };
  }
  if (b.billing_status === 'partial') {
    return { label: '部分結清', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  return { label: '未結帳', cls: 'bg-[#FDFBF7] text-[#6D5D52] border-[#DCD2C7]' };
}

const ORDER_STATUS_LABEL = {
  preorder_placed: '預購已下單',
  arrived: '已到貨待領取',
  picked_up: '已取貨完成',
  cancelled: '已取消'
};

const ORDER_PAYMENT_LABEL = {
  pending_payment: '待匯訂金',
  reported_pending_verify: '對帳中',
  deposit_verified: '已付訂金',
  fully_paid: '已全額付清',
  refunded: '已退款',
  pay_at_store: '取貨付款'
};

function AuthenticatedMediaImage({ messageId, apiClient, onZoom }) {
  const [src, setSrc] = useState('');
  const [purged, setPurged] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setSrc('');
    setPurged(false);

    apiClient
      .get(`/line/admin/media/${messageId}`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setSrc(objectUrl);
      })
      .catch((err) => {
        if (!active) return;
        if (err?.response?.status === 410 || err?.response?.status === 404) {
          setPurged(true);
        }
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [messageId, apiClient]);

  if (purged) {
    return (
      <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-black/5 text-[11px] text-[#7D7066]">
        臨時圖片已超過保存天數並自動清理
      </div>
    );
  }
  if (!src) {
    return <div className="mt-1.5 w-36 h-24 rounded-lg bg-black/5 animate-pulse" />;
  }
  return (
    <button
      type="button"
      onClick={() => onZoom(src, '顧客傳送的圖片')}
      className="mt-1.5 block rounded-lg overflow-hidden border border-black/10 max-w-[200px] hover:opacity-90"
    >
      <img src={src} alt="顧客傳送圖片" className="max-h-48 w-auto object-contain bg-white" />
    </button>
  );
}

export default function LineInboxTab({
  apiClient,
  canSettings,
  canMembers = false,
  mobileChatTrigger = 0,
  overview = null,
  conversations,
  matchedUsers = [],
  convLoading,
  unreadOnly,
  convSearch,
  selectedConvId,
  convDetail,
  detailLoading,
  publicHttpsOrigin,
  quickReplies,
  assets,
  onUnreadOnlyChange,
  onConvSearchChange,
  onSelectConversation,
  onMarkUnread,
  onMarkAllRead,
  onOpenConversationByUserId,
  onRefreshList,
  onRefreshDetail
}) {
  const [replyText, setReplyText] = useState('');
  const [tempImages, setTempImages] = useState([]);
  const [selectedAssetIds, setSelectedAssetIds] = useState([]);
  const [showAssetPicker, setShowAssetPicker] = useState(false);
  const [showQuickDrawer, setShowQuickDrawer] = useState(false);
  const [includeLocation, setIncludeLocation] = useState(false);
  const [showPreSendPreview, setShowPreSendPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendingCardKey, setSendingCardKey] = useState('');
  const [replyFeedback, setReplyFeedback] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [showAllBookings, setShowAllBookings] = useState(false);
  const [showRecentOrders, setShowRecentOrders] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const messageListRef = useRef(null);

  useEffect(() => {
    setShowAllBookings(false);
    setShowRecentOrders(false);
    setIsEditingNotes(false);
    setNotesDraft('');
  }, [selectedConvId]);

  useEffect(() => {
    if (mobileChatTrigger > 0) {
      setMobileShowChat(true);
    }
  }, [mobileChatTrigger]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      const el = messageListRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [selectedConvId, convDetail?.messages?.length, mobileShowChat]);

  const selectedConv = convDetail?.conversation || conversations.find((c) => c.id === selectedConvId) || null;
  const [replyRemainingSec, setReplyRemainingSec] = useState(0);

  useEffect(() => {
    if (!selectedConv?.can_free_reply) {
      setReplyRemainingSec(0);
      return undefined;
    }
    const initial = Math.max(0, Number(selectedConv.reply_remaining_seconds || 0));
    setReplyRemainingSec(initial);
    if (initial <= 0) return undefined;
    const timer = setInterval(() => {
      setReplyRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [selectedConv?.id, selectedConv?.can_free_reply, selectedConv?.reply_remaining_seconds, selectedConv?.last_reply_token_at]);

  const liveCanFreeReply = Boolean(selectedConv?.can_free_reply && replyRemainingSec > 0);
  const unreadTotalCount = conversations.reduce((sum, c) => sum + (Number(c.unread_count) || 0), 0);
  const activeQuickReplies = useMemo(
    () => (quickReplies || []).filter((q) => q.is_active !== false),
    [quickReplies]
  );

  // Slash inline filter when typing `/...`
  const slashQuery = replyText.startsWith('/') ? replyText.trim().toLowerCase() : null;
  const slashMatches = useMemo(() => {
    if (slashQuery === null) return [];
    const term = slashQuery.slice(1);
    return activeQuickReplies.filter((qr) => {
      if (!term) return true;
      const sc = String(qr.shortcut || '').toLowerCase();
      const tt = String(qr.title || '').toLowerCase();
      return sc.includes(term) || tt.includes(term);
    });
  }, [slashQuery, activeQuickReplies]);

  const totalImageCount = tempImages.length + selectedAssetIds.length;
  const totalBubbles = (replyText.trim() ? 1 : 0) + totalImageCount + (includeLocation ? 1 : 0);

  const assetMap = useMemo(() => new Map((assets || []).map((a) => [a.id, a])), [assets]);

  const preSendBubbles = useMemo(() => {
    const list = [];
    if (replyText.trim()) {
      list.push({ type: 'text', text: replyText.trim() });
    }
    for (const aid of selectedAssetIds) {
      const a = assetMap.get(aid);
      list.push({ type: 'image', asset_id: aid, preview_url: a?.preview_url || null, title: a?.title });
    }
    for (const img of tempImages) {
      list.push({ type: 'image', dataUrl: img.dataUrl, title: img.name });
    }
    if (includeLocation) {
      list.push({
        type: 'location',
        title: '拾光製所門市位置',
        address: overview?.store_address || '尚未設定門市地址（將依全店地址傳送）'
      });
    }
    return list;
  }, [replyText, selectedAssetIds, tempImages, includeLocation, assetMap, overview?.store_address]);

  const handleSelectTempImages = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setReplyFeedback(null);

    const remainingSlots = 4 - totalImageCount;
    if (remainingSlots <= 0) {
      setReplyFeedback({ type: 'error', text: '單次最多附帶 4 張圖片（且總氣泡不超過 5 則）' });
      return;
    }

    const picked = files.slice(0, remainingSlots);
    try {
      const next = [];
      for (const file of picked) {
        const compressed = await compressImageFileToDataUrl(file);
        next.push(compressed);
      }
      setTempImages((prev) => [...prev, ...next]);
    } catch (err) {
      setReplyFeedback({ type: 'error', text: err.message || '圖片處理失敗' });
    }
  };

  const toggleAssetAttach = (assetId) => {
    setSelectedAssetIds((prev) => {
      if (prev.includes(assetId)) return prev.filter((id) => id !== assetId);
      if (tempImages.length + prev.length >= 4) {
        setReplyFeedback({ type: 'error', text: '單次最多附帶 4 張圖片' });
        return prev;
      }
      return [...prev, assetId];
    });
  };

  const handleSendReply = async (e) => {
    if (e) e.preventDefault();
    if (!selectedConvId || sending) return;
    if (totalBubbles === 0) {
      setReplyFeedback({ type: 'error', text: '請輸入回覆文字或附加圖片' });
      return;
    }
    if (totalBubbles > 5) {
      setReplyFeedback({ type: 'error', text: '單次最多只能傳送 5 則 LINE 訊息氣泡' });
      return;
    }

    setSending(true);
    setReplyFeedback(null);
    try {
      const res = await apiClient.post(`/line/admin/conversations/${selectedConvId}/reply`, {
        content: replyText.trim(),
        image_base64s: tempImages.map((img) => img.dataUrl),
        asset_ids: selectedAssetIds,
        include_location: includeLocation
      });
      setReplyText('');
      setTempImages([]);
      setSelectedAssetIds([]);
      setIncludeLocation(false);
      setShowPreSendPreview(false);
      setShowAssetPicker(false);
      setReplyFeedback({
        type: 'success',
        text:
          res.data?.delivery_mode === 'reply'
            ? '已透過免費 Reply Token 回覆成功'
            : res.data?.fallback_from_reply
              ? 'Reply Token 已逾期，已自動改用 Push 傳送成功'
              : '已透過 Push 推播傳送成功'
      });
      await Promise.all([onRefreshDetail(selectedConvId, true), onRefreshList(true)]);
    } catch (err) {
      setReplyFeedback({ type: 'error', text: err?.response?.data?.error || '傳送失敗' });
    } finally {
      setSending(false);
    }
  };

  const handleUseQuickReply = async (qr, mode) => {
    setReplyFeedback(null);
    if (mode === 'send') {
      if (!selectedConvId || sending) return;
      setSending(true);
      try {
        const res = await apiClient.post(`/line/admin/conversations/${selectedConvId}/reply`, {
          quick_reply_id: qr.id
        });
        setReplyText('');
        setShowQuickDrawer(false);
        setReplyFeedback({
          type: 'success',
          text: `已送出快捷回覆「${qr.title}」（${res.data?.delivery_mode === 'reply' ? 'Reply' : 'Push'}）`
        });
        await Promise.all([onRefreshDetail(selectedConvId, true), onRefreshList(true)]);
      } catch (err) {
        setReplyFeedback({ type: 'error', text: err?.response?.data?.error || '快捷回覆送出失敗' });
      } finally {
        setSending(false);
      }
      return;
    }

    // mode === 'fill'
    const mj = qr.messages_json || {};
    if (qr.reply_mode === 'flex' || qr.reply_mode === 'bubbles') {
      const modeName = qr.reply_mode === 'bubbles' ? '多氣泡組合' : 'Flex 卡片';
      setReplyFeedback({ type: 'success', text: `此快捷回覆為${modeName}，請點擊「直接送出」傳送「${qr.title}」` });
      return;
    }
    setReplyText(mj.text || '');
    if (Array.isArray(mj.asset_ids)) {
      setSelectedAssetIds(mj.asset_ids.slice(0, 4).map(Number));
    }
    setShowQuickDrawer(false);
  };

  const handleResendBookingCard = async (bookingRef, cardType) => {
    if (!selectedConvId || !canSettings || sendingCardKey) return;
    const opKey = `${bookingRef}:${cardType}`;
    setSendingCardKey(opKey);
    setReplyFeedback(null);
    const labelMap = {
      self_checkin: '半自助進場卡片',
      reminder_1d: '24h 進場提醒',
      prepay: '匯款通知',
      confirm: '預約確認'
    };
    try {
      const res = await apiClient.post(`/line/admin/conversations/${selectedConvId}/send-booking-card`, {
        booking_ref: bookingRef,
        card_type: cardType
      });
      setReplyFeedback({
        type: 'success',
        text: `已補發「${labelMap[cardType] || '預約'}」卡片（${res.data?.delivery_mode === 'reply' ? 'Reply' : 'Push'}）`
      });
      await Promise.all([onRefreshDetail(selectedConvId, true), onRefreshList(true)]);
    } catch (err) {
      setReplyFeedback({ type: 'error', text: err?.response?.data?.error || '補發預約卡片失敗' });
    } finally {
      setSendingCardKey('');
    }
  };

  const handleSaveMemberNotes = async (e) => {
    if (e) e.preventDefault();
    if (!convDetail?.user?.id || !canMembers || savingNotes) return;
    setSavingNotes(true);
    setReplyFeedback(null);
    try {
      await apiClient.put(`/users/${convDetail.user.id}`, { notes: notesDraft.trim() });
      setIsEditingNotes(false);
      setReplyFeedback({ type: 'success', text: '已更新會員備註' });
      await onRefreshDetail?.(selectedConvId, true);
    } catch (err) {
      setReplyFeedback({ type: 'error', text: err?.response?.data?.error || '更新會員備註失敗' });
    } finally {
      setSavingNotes(false);
    }
  };

  const handleInsertGuideSnippet = () => {
    const origin = (publicHttpsOrigin || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
    const guideUrl = `${origin}/guide/self-service`;
    const snippet = `半自助日進店注意事項與指南（含入口動線、智能板教學與燙豆區說明）：\n${guideUrl}`;
    setReplyText((prev) => (prev.trim() ? `${prev.trim()}\n\n${snippet}` : snippet));
    setReplyFeedback(null);
  };

  return (
    <div role="tabpanel" data-testid="line-panel-inbox" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Conversation List */}
      <div
        className={`lg:col-span-4 rounded-2xl border border-[#E5DDD4] bg-white flex-col overflow-hidden min-w-0 max-h-[680px] ${
          mobileShowChat ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="p-3 border-b border-[#EFE7DE] space-y-2.5 bg-[#FDFBF7]">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#8E8075] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={convSearch}
                onChange={(e) => onConvSearchChange(e.target.value)}
                placeholder="搜尋顧客姓名、電話或訊息"
                data-testid="line-inbox-search"
                className="w-full pl-8 pr-3 py-1.5 text-sm rounded-lg border border-[#DCD2C7] bg-white focus:outline-none focus:border-[#8B5B43]"
              />
            </div>
            <button
              type="button"
              onClick={() => onRefreshList(false)}
              className="p-2 rounded-lg border border-[#DCD2C7] bg-white text-[#5C493D] hover:bg-[#F7F1E8]"
              title="重新整理對話清單"
            >
              <RefreshCw className={`w-4 h-4 ${convLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUnreadOnlyChange(false)}
                data-testid="line-inbox-filter-all"
                className={`px-3 py-1 text-xs font-semibold rounded-full border ${
                  !unreadOnly
                    ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                    : 'bg-white text-[#5C493D] border-[#DCD2C7]'
                }`}
              >
                全部對話
              </button>
              <button
                type="button"
                onClick={() => onUnreadOnlyChange(true)}
                data-testid="line-inbox-filter-unread"
                className={`px-3 py-1 text-xs font-semibold rounded-full border ${
                  unreadOnly
                    ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                    : 'bg-white text-[#5C493D] border-[#DCD2C7]'
                }`}
              >
                僅顯示未讀
              </button>
            </div>
            <button
              type="button"
              onClick={() => onMarkAllRead?.()}
              disabled={unreadTotalCount === 0}
              data-testid="line-inbox-read-all-btn"
              className="px-2.5 py-1 text-[11px] font-semibold rounded-full border border-[#DCD2C7] bg-white text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-40"
            >
              全部已讀
            </button>
          </div>
        </div>

        <div className="divide-y divide-[#EFE7DE] overflow-y-auto flex-1">
          {convLoading && conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#8E8075]">載入對話中...</div>
          ) : conversations.length === 0 && (!matchedUsers || matchedUsers.length === 0) ? (
            <div className="p-6 text-center text-xs text-[#8E8075]">尚無符合條件的 LINE 對話</div>
          ) : (
            <>
              {conversations.map((conv) => {
                const active = conv.id === selectedConvId;
                const title = conv.user?.name || conv.display_name || conv.user?.line_display_name || conv.line_user_id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      setMobileShowChat(true);
                    }}
                    data-testid={`line-conv-item-${conv.id}`}
                    className={`w-full text-left p-3.5 transition-colors flex items-start justify-between gap-2 ${
                      active ? 'bg-[#F7F1E8]' : 'hover:bg-[#FDFBF7]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-[#3E332B] truncate">{title}</span>
                        {conv.user?.is_staff_account && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFE7DE] text-[#8B5B43] shrink-0">
                            員工
                          </span>
                        )}
                        {conv.can_free_reply && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#E6F4EA] text-[#085E2B] shrink-0">
                            Reply
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#7D7066] truncate mt-0.5">
                        {conv.last_message_preview || '（尚無訊息摘要）'}
                      </div>
                      <div className="text-[11px] text-[#8E8075] mt-1">
                        {formatTaipeiDateTime(conv.last_message_at)}
                      </div>
                    </div>
                    {conv.unread_count > 0 && (
                      <span
                        data-testid={`line-conv-unread-${conv.id}`}
                        className="px-2 py-0.5 rounded-full bg-[#B91C1C] text-white text-[11px] font-bold shrink-0"
                      >
                        {conv.unread_count}
                      </span>
                    )}
                  </button>
                );
              })}

              {Array.isArray(matchedUsers) && matchedUsers.length > 0 && (
                <div data-testid="line-inbox-matched-users" className="bg-[#FDFBF7] p-3 space-y-2">
                  <div className="text-[11px] font-bold text-[#7D7066]">
                    尚未對話的已綁定會員（{matchedUsers.length}）
                  </div>
                  {matchedUsers.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-xl border border-[#E5DDD4] bg-white p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#3E332B] truncate">
                          {u.name || u.line_display_name || `會員 #${u.id}`}
                        </div>
                        <div className="text-[11px] text-[#7D7066] truncate">
                          {u.phone || '未留電話'}
                          {u.line_display_name && u.name ? ` · ${u.line_display_name}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenConversationByUserId?.(u.id);
                          setMobileShowChat(true);
                        }}
                        data-testid={`line-open-user-conv-${u.id}`}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-[#8B5B43] text-white hover:bg-[#744A35] shrink-0"
                      >
                        開啟 LINE 對話
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right Chat Workspace + Member Quick Card */}
      <div
        className={`lg:col-span-8 rounded-2xl border border-[#E5DDD4] bg-white flex-col overflow-hidden min-w-0 min-h-[500px] lg:min-h-[560px] max-h-[calc(100dvh-140px)] lg:max-h-[720px] ${
          mobileShowChat ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {!selectedConv ? (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#8E8075]">
            請從左側選擇一筆 LINE 對話開始查看或回覆
          </div>
        ) : (
          <>
            {/* Mobile Single-Column Sticky Back Bar */}
            <div className="lg:hidden shrink-0 px-3 py-2 border-b border-[#EFE7DE] bg-white flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMobileShowChat(false)}
                data-testid="line-inbox-mobile-back"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8B5B43] hover:text-[#744A35]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>返回對話清單</span>
              </button>
              <span className="text-xs font-semibold text-[#5C493D] truncate">
                {convDetail?.user?.name || selectedConv.display_name || selectedConv.line_user_id}
              </span>
            </div>

            {/* Conversation Header */}
            <div className="shrink-0 p-3.5 border-b border-[#EFE7DE] bg-[#FDFBF7] flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[#3E332B]">
                    {convDetail?.user?.name || selectedConv.display_name || selectedConv.line_user_id}
                  </span>
                  {convDetail?.user?.phone && (
                    <span className="text-xs text-[#7D7066]">{convDetail.user.phone}</span>
                  )}
                  {convDetail?.user?.is_blacklisted && (
                    <span
                      data-testid="line-inbox-blacklisted-badge"
                      className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200 text-[10px] font-bold"
                    >
                      黑名單
                    </span>
                  )}
                  {convDetail?.user?.id && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        to={`/admin/members?userId=${convDetail.user.id}`}
                        data-testid="line-inbox-member-link"
                        className="px-2 py-0.5 rounded-md border border-[#DCD2C7] bg-white text-[11px] font-semibold text-[#5C493D] hover:bg-[#F7F1E8] inline-flex items-center gap-1"
                      >
                        <span>會員詳情</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <Link
                        to={`/admin/reservations?search=${encodeURIComponent(convDetail.user.phone || convDetail.user.name || '')}`}
                        data-testid="line-inbox-reservations-link"
                        className="px-2 py-0.5 rounded-md border border-[#DCD2C7] bg-white text-[11px] font-semibold text-[#8B5B43] hover:bg-[#F7F1E8] inline-flex items-center gap-1"
                      >
                        <span>預約紀錄</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <Link
                        to="/admin/self-works"
                        data-testid="line-inbox-self-works-link"
                        className="px-2 py-0.5 rounded-md border border-[#DCD2C7] bg-white text-[11px] font-semibold text-[#5C493D] hover:bg-[#F7F1E8] inline-flex items-center gap-1"
                      >
                        <span>作品燙法</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  )}
                </div>
                {convDetail?.user?.id && (
                  <div
                    data-testid="line-inbox-member-notes"
                    className="text-[11px] text-[#6D5D52] bg-white border border-[#E5DDD4] rounded-lg px-2.5 py-1.5 max-w-xl break-words"
                  >
                    {isEditingNotes ? (
                      <form onSubmit={handleSaveMemberNotes} className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          value={notesDraft}
                          onChange={(e) => setNotesDraft(e.target.value)}
                          maxLength={500}
                          placeholder="輸入會員備註..."
                          data-testid="line-inbox-notes-input"
                          className="flex-1 min-w-[160px] px-2 py-1 text-xs rounded border border-[#DCD2C7] bg-white text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                        />
                        <button
                          type="submit"
                          disabled={savingNotes}
                          data-testid="line-inbox-notes-save-btn"
                          className="px-2 py-1 rounded bg-[#085E2B] text-white text-[11px] font-semibold hover:bg-[#064C22] disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>{savingNotes ? '儲存中' : '儲存'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingNotes(false)}
                          data-testid="line-inbox-notes-cancel-btn"
                          className="px-2 py-1 rounded border border-[#DCD2C7] text-[#5C493D] text-[11px] font-semibold hover:bg-[#F7F1E8]"
                        >
                          取消
                        </button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>會員備註：{convDetail.user.notes || '尚未填寫'}</span>
                        {canMembers && (
                          <button
                            type="button"
                            onClick={() => {
                              setNotesDraft(convDetail.user.notes || '');
                              setIsEditingNotes(true);
                            }}
                            data-testid="line-inbox-edit-notes-btn"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B5B43] hover:underline shrink-0"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>編輯備註</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onMarkUnread?.(selectedConv.id)}
                  data-testid="line-inbox-mark-unread-btn"
                  className="text-xs px-2.5 py-1 rounded-full font-semibold border border-[#DCD2C7] bg-white text-[#5C493D] hover:bg-[#F7F1E8]"
                >
                  標記未讀
                </button>
                <div
                  data-testid="line-reply-mode-badge"
                  className={`text-xs px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1.5 ${
                    liveCanFreeReply
                      ? 'bg-[#E6F4EA] text-[#085E2B] border border-[#B7DFC5]'
                      : 'bg-[#FBF3E8] text-[#8B5B43] border border-[#E7D4BD]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {liveCanFreeReply
                      ? `免費 Reply（剩 ${replyRemainingSec} 秒）`
                      : '超過時限，將改用 Push 計費'}
                  </span>
                </div>
              </div>
            </div>

            {/* Recent Bookings Bar with Rich Summary & Card Resend + Collapsible Preorder Orders */}
            {((Array.isArray(convDetail?.recent_bookings) && convDetail.recent_bookings.length > 0) ||
              (Array.isArray(convDetail?.recent_orders) && convDetail.recent_orders.length > 0)) && (
              <div className="shrink-0 max-h-40 overflow-y-auto px-3.5 py-2.5 border-b border-[#EFE7DE] bg-white space-y-2">
                {Array.isArray(convDetail?.recent_bookings) && convDetail.recent_bookings.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold text-[#7D7066] flex items-center gap-1">
                        <CalendarCheck className="w-3.5 h-3.5 text-[#8B5B43]" />
                        <span>近期預約快速補發（{convDetail.recent_bookings.length} 筆）</span>
                      </div>
                      {convDetail.recent_bookings.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setShowAllBookings((v) => !v)}
                          data-testid="line-recent-bookings-toggle"
                          className="text-[11px] font-semibold text-[#8B5B43] hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>
                            {showAllBookings ? '收合為前 3 筆' : `展開全部 ${convDetail.recent_bookings.length} 筆`}
                          </span>
                          {showAllBookings ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      {(showAllBookings ? convDetail.recent_bookings : convDetail.recent_bookings.slice(0, 3)).map((b) => {
                        const statusBadge = getBookingStatusBadge(b);
                        const timeRangeText = b.end_time ? `${b.start_time}–${b.end_time}` : b.start_time;
                        const canPrepayResend =
                          b.is_self_service &&
                          b.status !== 'cancelled' &&
                          ['pending_payment', 'mismatch'].includes(b.prepay?.status);

                        return (
                          <div
                            key={b.booking_ref}
                            data-testid={`line-recent-booking-${b.booking_ref}`}
                            className="px-2.5 py-2 rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] text-xs space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span className="font-bold text-[#3E332B]">
                                  {formatBookingDateLabel(b.date)} {timeRangeText}
                                </span>
                                <span className="text-[#5C493D] font-medium">{b.pax} 位</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                    b.is_self_service
                                      ? 'bg-[#F3ECE4] text-[#7D4226] border-[#DFD0C0]'
                                      : 'bg-white text-[#6D5D52] border-[#E5DDD4]'
                                  }`}
                                >
                                  {b.is_self_service ? '半自助日' : '一般日'}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${statusBadge.cls}`}>
                                  {statusBadge.label}
                                </span>
                                {b.total_amount != null && (
                                  <span className="font-semibold text-[#8B5B43]">
                                    NT$ {Number(b.total_amount).toLocaleString()}
                                  </span>
                                )}
                              </div>
                              <Link
                                to={`/admin/reservations?search=${encodeURIComponent(b.booking_ref)}`}
                                className="font-mono text-[11px] font-semibold text-[#8B5B43] hover:underline shrink-0"
                                title="前往預約訂單總覽查看此筆預約"
                              >
                                {b.booking_ref}
                              </Link>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!canSettings || Boolean(sendingCardKey)}
                                onClick={() => handleResendBookingCard(b.booking_ref, 'confirm')}
                                data-testid={`line-resend-confirm-${b.booking_ref}`}
                                className="px-2 py-0.5 rounded bg-[#EFE7DE] text-[#5C493D] hover:bg-[#E5D7C8] font-medium disabled:opacity-50"
                              >
                                補發確認卡
                              </button>
                              {b.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  disabled={!canSettings || Boolean(sendingCardKey)}
                                  onClick={() => handleResendBookingCard(b.booking_ref, 'reminder_1d')}
                                  data-testid={`line-resend-reminder-${b.booking_ref}`}
                                  className="px-2 py-0.5 rounded bg-[#F5EFE6] text-[#6D4C38] hover:bg-[#EAE0D2] border border-[#DFD2C2] font-medium disabled:opacity-50"
                                >
                                  補發 24h 提醒
                                </button>
                              )}
                              {b.is_self_service && (
                                <button
                                  type="button"
                                  disabled={!canSettings || Boolean(sendingCardKey)}
                                  onClick={() => handleResendBookingCard(b.booking_ref, 'self_checkin')}
                                  data-testid={`line-resend-checkin-${b.booking_ref}`}
                                  className="px-2 py-0.5 rounded bg-[#E6F4EA] text-[#085E2B] hover:bg-[#D2EBD9] font-medium disabled:opacity-50"
                                >
                                  補發進場卡片
                                </button>
                              )}
                              {canPrepayResend && (
                                <button
                                  type="button"
                                  disabled={!canSettings || Boolean(sendingCardKey)}
                                  onClick={() => handleResendBookingCard(b.booking_ref, 'prepay')}
                                  data-testid={`line-resend-prepay-${b.booking_ref}`}
                                  className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 hover:bg-amber-200 font-medium disabled:opacity-50"
                                >
                                  補發匯款通知
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {Array.isArray(convDetail?.recent_orders) && convDetail.recent_orders.length > 0 && (
                  <div className="pt-1 border-t border-[#F3ECE4]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRecentOrders((v) => !v)}
                        data-testid="line-recent-orders-toggle"
                        className="text-[11px] font-semibold text-[#5C493D] hover:text-[#8B5B43] inline-flex items-center gap-1"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 text-[#8B5B43]" />
                        <span>近期商品預購訂單（{convDetail.recent_orders.length} 筆）</span>
                        {showRecentOrders ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                      <Link
                        to="/admin/shop"
                        className="text-[11px] font-semibold text-[#8B5B43] hover:underline inline-flex items-center gap-0.5"
                      >
                        <span>前往商品預購與對帳</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>

                    {showRecentOrders && (
                      <div data-testid="line-recent-orders-list" className="mt-1.5 space-y-1">
                        {convDetail.recent_orders.map((ord) => (
                          <div
                            key={ord.id || ord.order_ref}
                            className="px-2.5 py-1.5 rounded-lg border border-[#E5DDD4] bg-[#FDFBF7] text-[11px] flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-[#3E332B]">{ord.order_ref}</span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5DDD4] text-[#5C493D]">
                                {ORDER_STATUS_LABEL[ord.order_status] || ord.order_status}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[#EFE7DE] text-[#5C493D]">
                                {ORDER_PAYMENT_LABEL[ord.payment_status] || ord.payment_status}
                              </span>
                            </div>
                            <span className="font-semibold text-[#8B5B43]">
                              NT$ {Number(ord.total_amount || 0).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Message Thread */}
            <div ref={messageListRef} className="flex-1 min-h-[180px] p-4 space-y-3 overflow-y-auto bg-[#F4EEE8]/60">
              {detailLoading && !convDetail?.messages?.length ? (
                <div className="text-center text-xs text-[#8E8075] py-8">載入訊息紀錄中...</div>
              ) : !convDetail?.messages?.length ? (
                <div className="text-center text-xs text-[#8E8075] py-8">尚無訊息往來</div>
              ) : (
                convDetail.messages.map((msg) => {
                  const isOutbound = msg.direction === 'outbound';
                  const summary = msg.payload_summary_json && typeof msg.payload_summary_json === 'object'
                    ? msg.payload_summary_json
                    : null;
                  const hasSnapshotBubbles = isOutbound && Array.isArray(summary?.bubbles) && summary.bubbles.length > 0;
                  const images = Array.isArray(summary?.images) ? summary.images : [];
                  const displayText = summary?.text || msg.content;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`min-w-0 max-w-[92%] sm:max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm border ${
                          isOutbound
                            ? msg.status === 'failed'
                              ? 'bg-red-50 border-red-200 text-red-900'
                              : hasSnapshotBubbles
                                ? 'bg-[#FDFBF7] border-[#DCD2C7] text-[#3E332B]'
                                : 'bg-[#8B5B43] border-[#7B4E38] text-white'
                            : 'bg-white border-[#E5DDD4] text-[#3E332B]'
                        }`}
                      >
                        <div className={`text-[10px] mb-1 ${isOutbound && !hasSnapshotBubbles && msg.status !== 'failed' ? 'text-white/80' : 'text-[#8E8075]'}`}>
                          {getEventTypeLabel(msg.event_type)}
                          {msg.staff_name ? ` · ${msg.staff_name}` : ''}
                          {msg.status === 'skipped_staff' ? '（員工帳號已略過）' : ''}
                          {msg.status === 'failed' ? '（傳送失敗）' : ''}
                        </div>

                        {hasSnapshotBubbles ? (
                          <LineMessageSnapshotViewer
                            log={msg}
                            globalTheme={overview?.line_card_theme || null}
                            assets={assets}
                            mode="inbox"
                            onOpenLightbox={(url, label) => setLightbox({ url, label })}
                          />
                        ) : (
                          <>
                            {summary?.flex_title && (
                              <div className={`text-xs font-bold mb-1 ${isOutbound && msg.status !== 'failed' ? 'text-white' : 'text-[#3E332B]'}`}>
                                卡片：{summary.flex_title}
                              </div>
                            )}

                            {displayText && (
                              <div className="whitespace-pre-wrap break-words leading-relaxed">{displayText}</div>
                            )}

                            {msg.direction === 'inbound' && msg.message_type === 'image' && (
                              <AuthenticatedMediaImage
                                messageId={msg.id}
                                apiClient={apiClient}
                                onZoom={(url, label) => setLightbox({ url, label })}
                              />
                            )}

                            {images.length > 0 && (
                              <div className="mt-2 grid grid-cols-2 gap-1.5">
                                {images.map((imgItem, idx) => (
                                  <button
                                    key={`${msg.id}-img-${idx}`}
                                    type="button"
                                    onClick={() => setLightbox({ url: imgItem.preview_url, label: imgItem.title || '已傳送圖片' })}
                                    className="block rounded-lg overflow-hidden border border-black/15 bg-white hover:opacity-90"
                                  >
                                    <img
                                      src={imgItem.preview_url}
                                      alt={imgItem.title || '附圖'}
                                      className="w-24 h-24 object-cover"
                                    />
                                  </button>
                                ))}
                              </div>
                            )}

                            {summary?.include_location && (
                              <div className={`mt-1.5 inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded ${isOutbound && msg.status !== 'failed' ? 'bg-white/15 text-white' : 'bg-[#F4EEE8] text-[#5C493D]'}`}>
                                <MapPin className="w-3 h-3" />
                                <span>已附帶門市地圖</span>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                      <span className="text-[10px] text-[#8E8075] mt-1 px-1">
                        {formatTaipeiDateTime(msg.created_at)}
                        {msg.delivery_mode ? ` · ${msg.delivery_mode}` : ''}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Composer Area */}
            <form onSubmit={handleSendReply} className="shrink-0 p-3.5 border-t border-[#EFE7DE] bg-white space-y-2.5 relative">
              {replyFeedback && (
                <div
                  data-testid="line-reply-feedback"
                  className={`rounded-lg px-3 py-2 text-xs border ${
                    replyFeedback.type === 'error'
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-[#E6F4EA] border-[#B7DFC5] text-[#085E2B]'
                  }`}
                >
                  {replyFeedback.text}
                </div>
              )}

              {!publicHttpsOrigin && totalImageCount > 0 && (
                <div className="rounded-lg px-3 py-2 text-xs bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>未偵測到 PUBLIC_SITE_URL HTTPS 網域，送出圖片將會被拒絕。</span>
                </div>
              )}

              {/* Slash Inline Quick-Reply Popover */}
              {slashMatches.length > 0 && (
                <div
                  data-testid="line-slash-popover"
                  className="rounded-xl border border-[#DCD2C7] bg-white shadow-md p-2 space-y-1 max-h-48 overflow-y-auto"
                >
                  <div className="text-[11px] font-semibold text-[#7D7066] px-2 py-0.5">
                    符合「{replyText}」的快捷回覆
                  </div>
                  {slashMatches.map((qr) => (
                    <div
                      key={qr.id}
                      data-testid={`line-slash-option-${qr.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-[#FDFBF7]"
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-[#3E332B]">{qr.title}</span>
                        {qr.shortcut && (
                          <span className="ml-1.5 text-[11px] font-mono text-[#8B5B43]">{qr.shortcut}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {qr.reply_mode !== 'flex' && qr.reply_mode !== 'bubbles' && (
                          <button
                            type="button"
                            onClick={() => handleUseQuickReply(qr, 'fill')}
                            className="px-2 py-0.5 text-[11px] rounded border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8]"
                          >
                            帶入編輯
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUseQuickReply(qr, 'send')}
                          className="px-2 py-0.5 text-[11px] rounded bg-[#8B5B43] text-white hover:bg-[#744A35]"
                        >
                          直接送出
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick Reply Drawer */}
              {showQuickDrawer && (
                <div
                  data-testid="line-quick-drawer"
                  className="rounded-xl border border-[#DCD2C7] bg-[#FDFBF7] p-2.5 space-y-1.5 max-h-52 overflow-y-auto"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#3E332B]">選擇快捷回覆</span>
                    <button
                      type="button"
                      onClick={() => setShowQuickDrawer(false)}
                      className="text-xs text-[#7D7066] hover:text-[#3E332B]"
                    >
                      關閉
                    </button>
                  </div>
                  {activeQuickReplies.length === 0 ? (
                    <div className="text-xs text-[#8E8075] py-2">尚無啟用中的快捷回覆</div>
                  ) : (
                    activeQuickReplies.map((qr) => (
                      <div
                        key={qr.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white border border-[#EFE7DE]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#3E332B] truncate">
                            {qr.title} {qr.shortcut ? `(${qr.shortcut})` : ''}
                          </div>
                          <div className="text-[11px] text-[#7D7066] truncate">
                            {qr.reply_mode === 'bubbles'
                              ? `多氣泡×${Array.isArray(qr.messages_json?.bubbles) ? qr.messages_json.bubbles.length : 0}`
                              : qr.reply_mode === 'flex'
                                ? `Flex：${qr.messages_json?.title || ''}`
                                : qr.messages_json?.text || '（圖片組合）'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {qr.reply_mode !== 'flex' && qr.reply_mode !== 'bubbles' && (
                            <button
                              type="button"
                              onClick={() => handleUseQuickReply(qr, 'fill')}
                              className="px-2 py-1 text-[11px] rounded border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8]"
                            >
                              帶入
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleUseQuickReply(qr, 'send')}
                            data-testid={`line-drawer-send-${qr.id}`}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded bg-[#8B5B43] text-white hover:bg-[#744A35]"
                          >
                            直接送出
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Asset Picker Drawer */}
              {showAssetPicker && (
                <div
                  data-testid="line-inbox-asset-drawer"
                  className="rounded-xl border border-[#DCD2C7] bg-[#FDFBF7] p-2.5 space-y-2 max-h-52 overflow-y-auto"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#3E332B]">
                      從公開素材圖庫挑選（已選圖片 {totalImageCount}/4）
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAssetPicker(false)}
                      className="text-xs text-[#7D7066] hover:text-[#3E332B]"
                    >
                      完成
                    </button>
                  </div>
                  {!assets?.length ? (
                    <div className="text-xs text-[#8E8075] py-2">圖庫尚無素材</div>
                  ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                      {assets.map((a) => {
                        const selected = selectedAssetIds.includes(a.id);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => toggleAssetAttach(a.id)}
                            className={`rounded-lg overflow-hidden border text-left ${
                              selected ? 'border-[#8B5B43] ring-2 ring-[#8B5B43]/30' : 'border-[#DCD2C7]'
                            }`}
                          >
                            <img src={a.preview_url} alt={a.title} className="w-full h-14 object-cover bg-white" />
                            <div className="px-1 py-0.5 text-[10px] truncate bg-white text-[#3E332B]">{a.title}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Pending Image Chips */}
              {(tempImages.length > 0 || selectedAssetIds.length > 0) && (
                <div className="flex flex-wrap gap-2">
                  {tempImages.map((img, idx) => (
                    <div key={`temp-${idx}`} className="relative rounded-lg border border-[#DCD2C7] p-1 bg-[#FDFBF7]">
                      <img src={img.dataUrl} alt={img.name} className="w-14 h-14 object-cover rounded" />
                      <button
                        type="button"
                        onClick={() => setTempImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#3E332B] text-white flex items-center justify-center"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                  {selectedAssetIds.map((aid) => {
                    const a = assetMap.get(aid);
                    if (!a) return null;
                    return (
                      <div key={`asset-${aid}`} className="relative rounded-lg border border-[#8B5B43] p-1 bg-[#FDFBF7]">
                        <img src={a.preview_url} alt={a.title} className="w-14 h-14 object-cover rounded" />
                        <button
                          type="button"
                          onClick={() => toggleAssetAttach(aid)}
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#8B5B43] text-white flex items-center justify-center"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {showPreSendPreview && (
                <LineMessageStackPreview
                  testId="line-inbox-pre-send-preview"
                  headerLabel="送出前 LINE 氣泡 1:1 預覽"
                  bubbles={preSendBubbles}
                  assets={assets}
                  globalTheme={overview?.line_card_theme || null}
                  emptyText="尚未輸入文字、選擇圖片或附帶門市地圖"
                />
              )}

              <textarea
                rows={3}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    if (canSettings && !sending && totalBubbles > 0 && totalBubbles <= 5) {
                      handleSendReply();
                    }
                  }
                }}
                disabled={!canSettings}
                placeholder="輸入回覆訊息，或輸入 / 呼叫快捷回覆..."
                data-testid="line-reply-input"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#DCD2C7] focus:outline-none focus:border-[#8B5B43] disabled:bg-[#F7F1E8]"
              />
              <div className="text-[11px] text-[#8E8075]">Enter 換行 · Ctrl+Enter 送出</div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <label
                    className={`px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] inline-flex items-center gap-1 cursor-pointer ${
                      !canSettings ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>上傳圖片</span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleSelectTempImages}
                      disabled={!canSettings}
                      data-testid="line-inbox-image-input"
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={!canSettings}
                    onClick={() => {
                      setShowAssetPicker((v) => !v);
                      setShowQuickDrawer(false);
                    }}
                    data-testid="line-inbox-asset-picker-btn"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>圖庫素材</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canSettings}
                    onClick={() => {
                      setShowQuickDrawer((v) => !v);
                      setShowAssetPicker(false);
                    }}
                    data-testid="line-inbox-quick-reply-btn"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>快捷回覆</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canSettings}
                    onClick={() => setIncludeLocation((v) => !v)}
                    data-testid="line-inbox-location-toggle"
                    className={`px-2.5 py-1.5 text-xs rounded-lg border inline-flex items-center gap-1 disabled:opacity-50 ${
                      includeLocation
                        ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                        : 'border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8]'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{includeLocation ? '已附帶門市地圖' : '附帶門市地圖'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPreSendPreview((v) => !v)}
                    data-testid="line-inbox-preview-toggle"
                    className={`px-2.5 py-1.5 text-xs rounded-lg border inline-flex items-center gap-1 ${
                      showPreSendPreview
                        ? 'bg-[#3E332B] text-white border-[#3E332B]'
                        : 'border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8]'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>送出前預覽</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canSettings}
                    onClick={handleInsertGuideSnippet}
                    data-testid="line-inbox-insert-guide-btn"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>插入半自助指南</span>
                  </button>

                  <span
                    data-testid="line-inbox-bubble-count"
                    className={`text-[11px] ml-1 font-semibold ${totalBubbles > 5 ? 'text-red-700' : 'text-[#8E8075]'}`}
                  >
                    氣泡 {totalBubbles} / 5
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={!canSettings || sending || totalBubbles === 0 || totalBubbles > 5}
                  data-testid="line-reply-send-btn"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#085E2B] text-white hover:bg-[#064C22] disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? '傳送中...' : '送出回覆'}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* Image Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-3xl max-h-[90vh] bg-white rounded-2xl p-2 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightbox.url}
              alt={lightbox.label || '圖片預覽'}
              className="max-h-[82vh] w-auto object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
