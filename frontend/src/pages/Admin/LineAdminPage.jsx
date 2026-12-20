import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  MessageCircle,
  Send,
  Search,
  RefreshCw,
  Check,
  AlertTriangle,
  Copy,
  Key,
  ShieldCheck,
  Trash2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  Image as ImageIcon,
  User,
  Calendar,
  ShoppingBag,
  Settings,
  FileText,
  Inbox
} from 'lucide-react';
import api from '../../api/axios';
import { useAdminPermissions } from '../../hooks/admin/useAdminPermissions';
import StaffAccountsCard from '../../components/admin/StaffAccountsCard';

const TABS = [
  { id: 'inbox', label: '顧客訊息收件匣', icon: Inbox },
  { id: 'logs', label: '系統發送紀錄', icon: FileText },
  { id: 'settings', label: 'LINE 設定與通知', icon: Settings }
];

const EVENT_TYPE_LABELS = {
  webhook_text: '顧客文字',
  webhook_image: '顧客圖片',
  webhook_sticker: '顧客貼圖',
  webhook_follow: '加入好友',
  webhook_unfollow: '封鎖／解除',
  admin_reply: '客服回覆',
  manual_push: '手動推播',
  kiosk_alert: '報到機警示',
  booking_confirmed: '預約確認',
  booking_cancelled: '預約取消',
  closure_cancel: '公休取消',
  shop_deposit_verified: '預購訂金確認',
  shop_arrival: '商品到貨',
  self_prepay_pending: '半自助待匯款',
  self_prepay_expired: '半自助逾期取消',
  self_prepay_verified: '半自助對帳完成',
  self_prepay_mismatch: '半自助金額不符',
  self_prepay_remind: '半自助催款提醒',
  self_first_checkin: '報到進門通知'
};

const STATUS_BADGE = {
  sent: { label: '已送出', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  delivered: { label: '已接收', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  failed: { label: '失敗', cls: 'bg-red-50 text-red-700 border-red-200' },
  skipped_staff: { label: '員工略過', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
};

function formatDateTime(val) {
  if (!val) return '—';
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(dt);
}

function AuthenticatedMediaImage({ messageId, purgedAt, alt = '顧客傳送的圖片' }) {
  const [src, setSrc] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (purgedAt || !messageId) return undefined;
    let active = true;
    let objectUrl = null;
    api
      .get(`/line/admin/media/${messageId}`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [messageId, purgedAt]);

  if (purgedAt) {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs text-gray-500 bg-gray-100 border border-gray-200 rounded-lg px-2.5 py-1.5">
        <ImageIcon className="w-3.5 h-3.5" />
        <span>圖片已超過保存期限並自動清理</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs text-gray-500 bg-gray-100 border border-gray-200 rounded-lg px-2.5 py-1.5">
        <ImageIcon className="w-3.5 h-3.5" />
        <span>圖片載入失敗</span>
      </div>
    );
  }
  if (!src) {
    return <div className="w-40 h-28 rounded-lg bg-gray-100 animate-pulse" />;
  }
  return (
    <a href={src} target="_blank" rel="noopener noreferrer" className="block">
      <img
        src={src}
        alt={alt}
        className="max-w-[220px] max-h-[260px] rounded-lg border border-[#E8DEC8] object-cover"
      />
    </a>
  );
}

export default function LineAdminPage() {
  const { can } = useAdminPermissions();
  const canSettings = can('settings');
  const canAccess = can(['settings', 'members', 'reservations']);
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = TABS.some((t) => t.id === searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'inbox';
  const [activeTab, setActiveTab] = useState(initialTab);

  // Overview & Settings
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);

  const [tokenInput, setTokenInput] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [autoNotifyBooking, setAutoNotifyBooking] = useState(false);
  const [autoNotifyCancel, setAutoNotifyCancel] = useState(false);
  const [skipStaffAutoNotify, setSkipStaffAutoNotify] = useState(true);
  const [mediaRetentionDays, setMediaRetentionDays] = useState('14');
  const [savingSettings, setSavingSettings] = useState(false);
  const [purgingMedia, setPurgingMedia] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Inbox
  const [convFilter, setConvFilter] = useState('all');
  const [convSearch, setConvSearch] = useState('');
  const [conversations, setConversations] = useState([]);
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [selectedConvId, setSelectedConvId] = useState(null);
  const [convDetail, setConvDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [inboxFeedback, setInboxFeedback] = useState(null);
  const [nowTick, setNowTick] = useState(Date.now());
  const messagesEndRef = useRef(null);

  // Logs
  const [logsDirection, setLogsDirection] = useState('');
  const [logsEventType, setLogsEventType] = useState('');
  const [logsStatus, setLogsStatus] = useState('');
  const [logsStartDate, setLogsStartDate] = useState('');
  const [logsEndDate, setLogsEndDate] = useState('');
  const [logsSearch, setLogsSearch] = useState('');
  const [logsPage, setLogsPage] = useState(1);
  const [logsData, setLogsData] = useState({ total: 0, logs: [] });
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState(null);

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  const fetchOverview = useCallback(async () => {
    if (!canAccess) return;
    setLoadingOverview(true);
    try {
      const res = await api.get('/line/admin/overview');
      const d = res.data;
      setOverview(d);
      setAutoNotifyBooking(Boolean(d.line_auto_notify_booking));
      setAutoNotifyCancel(Boolean(d.line_auto_notify_cancel));
      setSkipStaffAutoNotify(d.line_skip_staff_auto_notify !== false);
      setMediaRetentionDays(String(d.line_media_retention_days ?? 14));
    } catch (err) {
      console.error('Failed to load LINE overview:', err);
    } finally {
      setLoadingOverview(false);
    }
  }, [canAccess]);

  const fetchConversations = useCallback(async () => {
    if (!canAccess) return;
    setLoadingConvs(true);
    try {
      const res = await api.get('/line/admin/conversations', {
        params: { filter: convFilter, q: convSearch.trim() || undefined }
      });
      setConversations(Array.isArray(res.data?.conversations) ? res.data.conversations : []);
    } catch (err) {
      console.error('Failed to load conversations:', err);
    } finally {
      setLoadingConvs(false);
    }
  }, [canAccess, convFilter, convSearch]);

  const fetchConversationDetail = useCallback(async (convId, markRead = false) => {
    if (!convId) {
      setConvDetail(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const res = await api.get(`/line/admin/conversations/${convId}/messages`);
      setConvDetail(res.data);
      if (markRead && res.data?.conversation?.unread_count > 0) {
        await api.post(`/line/admin/conversations/${convId}/read`).catch(() => {});
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
        );
        window.dispatchEvent(new Event('admin-data-updated'));
      }
    } catch (err) {
      console.error('Failed to load conversation messages:', err);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    if (!canAccess) return;
    setLoadingLogs(true);
    try {
      const res = await api.get('/line/admin/logs', {
        params: {
          direction: logsDirection || undefined,
          event_type: logsEventType || undefined,
          status: logsStatus || undefined,
          start_date: logsStartDate || undefined,
          end_date: logsEndDate || undefined,
          q: logsSearch.trim() || undefined,
          page: logsPage,
          limit: 30
        }
      });
      setLogsData({
        total: res.data?.total || 0,
        logs: Array.isArray(res.data?.logs) ? res.data.logs : []
      });
    } catch (err) {
      console.error('Failed to load LINE logs:', err);
    } finally {
      setLoadingLogs(false);
    }
  }, [canAccess, logsDirection, logsEventType, logsStatus, logsStartDate, logsEndDate, logsSearch, logsPage]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (activeTab === 'inbox') fetchConversations();
  }, [activeTab, fetchConversations]);

  useEffect(() => {
    if (activeTab === 'logs') fetchLogs();
  }, [activeTab, fetchLogs]);

  // Tick every second only when active conversation has a live reply token window
  useEffect(() => {
    const tokenAt = convDetail?.conversation?.last_reply_token_at;
    if (!tokenAt || activeTab !== 'inbox') return undefined;
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [convDetail?.conversation?.last_reply_token_at, activeTab]);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [convDetail?.messages?.length]);

  if (!canAccess) {
    return (
      <div className="bg-white rounded-2xl border border-[#E8DEC8] p-8 text-center text-sm text-[#6D5D52]">
        您目前沒有權限存取 LINE 管理中心。
      </div>
    );
  }

  const handleSelectConversation = (conv) => {
    setSelectedConvId(conv.id);
    setInboxFeedback(null);
    fetchConversationDetail(conv.id, conv.unread_count > 0);
  };

  const activeConv = convDetail?.conversation || null;
  const replyWindowSec = activeConv?.last_reply_token && activeConv?.last_reply_token_at
    ? Math.max(0, Math.floor((50000 - (nowTick - new Date(activeConv.last_reply_token_at).getTime())) / 1000))
    : 0;
  const willUseFreeReply = replyWindowSec > 0;

  const handleSendReply = async (e) => {
    e.preventDefault();
    const content = replyText.trim();
    if (!content || !selectedConvId) return;
    setSendingReply(true);
    setInboxFeedback(null);
    try {
      const res = await api.post(`/line/admin/conversations/${selectedConvId}/reply`, { content });
      const mode = res.data?.delivery_mode === 'reply' ? '免費 Reply' : '計費 Push';
      const fallbackNote = res.data?.fallback_from_reply ? '（Reply 失敗已自動改走 Push）' : '';
      setInboxFeedback({ type: 'success', text: `已送出（使用：${mode}）${fallbackNote}` });
      setReplyText('');
      await Promise.all([
        fetchConversationDetail(selectedConvId, false),
        fetchConversations(),
        fetchOverview()
      ]);
      window.dispatchEvent(new Event('admin-data-updated'));
    } catch (err) {
      setInboxFeedback({ type: 'error', text: err.response?.data?.error || '回覆失敗，請稍後再試' });
    } finally {
      setSendingReply(false);
    }
  };

  const handleSaveSettings = async (e) => {
    if (e) e.preventDefault();
    if (!canSettings) return;
    const days = Number(mediaRetentionDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setSettingsFeedback({ type: 'error', text: '圖片保存天數必須為 1 至 365 的整數' });
      return;
    }
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const payload = {
        line_auto_notify_booking: autoNotifyBooking,
        line_auto_notify_cancel: autoNotifyCancel,
        line_skip_staff_auto_notify: skipStaffAutoNotify,
        line_media_retention_days: days
      };
      if (tokenInput.trim()) payload.line_messaging_token = tokenInput.trim();
      if (secretInput.trim()) payload.line_channel_secret = secretInput.trim();

      await api.put('/daily-settings/global', payload);
      setTokenInput('');
      setSecretInput('');
      await fetchOverview();
      setSettingsFeedback({ type: 'success', text: 'LINE 設定已儲存並立即生效' });
    } catch (err) {
      setSettingsFeedback({ type: 'error', text: err.response?.data?.error || '儲存設定失敗' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePurgeMedia = async () => {
    if (!canSettings) return;
    setPurgingMedia(true);
    setSettingsFeedback(null);
    try {
      const res = await api.post('/line/admin/media/purge');
      const count = res.data?.purged_count || 0;
      const mb = ((res.data?.freed_bytes || 0) / (1024 * 1024)).toFixed(2);
      await fetchOverview();
      setSettingsFeedback({
        type: 'success',
        text: count > 0
          ? `已清理 ${count} 張逾期圖片（釋放 ${mb} MB），文字紀錄已完整保留。`
          : '目前沒有超過保存天數的逾期圖片需要清理。'
      });
    } catch (err) {
      setSettingsFeedback({ type: 'error', text: err.response?.data?.error || '清理逾期圖片失敗' });
    } finally {
      setPurgingMedia(false);
    }
  };

  const handleCopyWebhook = async () => {
    const url = overview?.webhook_url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    }
  };

  const stats = overview?.monthly_stats || { push_sent: 0, reply_sent: 0, failed: 0, skipped_staff: 0 };
  const mediaStats = overview?.media_stats || { count: 0, total_mb: 0 };
  const totalPages = Math.max(1, Math.ceil((logsData.total || 0) / 30));

  return (
    <div className="max-w-7xl mx-auto space-y-4 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#3E332B] flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-[#085E2B]" />
            LINE 管理中心
          </h1>
          <p className="text-xs text-[#6D5D52] mt-0.5">
            統一收發顧客訊息、檢視全站推播紀錄、設定金鑰與自動通知，並管理員工帳號排除自動通知。
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
              overview?.has_token
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            Token：{overview?.has_token ? '已設定' : '未設定'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
              overview?.has_channel_secret
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            Secret：{overview?.has_channel_secret ? '已設定' : '未設定'}
          </span>
        </div>
      </div>

      {/* Tabs (single row, scrollable on narrow mobile, underline indicator) */}
      <div
        role="tablist"
        aria-label="LINE 管理中心分頁"
        className="flex border-b border-[#E8DEC8] overflow-x-auto no-scrollbar gap-1"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`line-tab-${tab.id}`}
              onClick={() => switchTab(tab.id)}
              className={`relative flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 transition-colors ${
                isSelected ? 'text-[#8B5B43]' : 'text-[#6D5D52] hover:text-[#3E332B]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.id === 'inbox' && (overview?.unread_total || 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-[#D97757] text-white leading-none">
                  {overview.unread_total}
                </span>
              )}
              {isSelected && (
                <span className="absolute inset-x-2 bottom-0 h-[3px] bg-[#8B5B43] rounded-t" />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Inbox */}
      {activeTab === 'inbox' && (
        <div
          role="tabpanel"
          data-testid="line-panel-inbox"
          className="bg-white rounded-2xl border border-[#E8DEC8] overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]"
        >
          {/* Left: Conversation list */}
          <div
            className={`lg:col-span-3 border-b lg:border-b-0 lg:border-r border-[#E8DEC8] flex flex-col min-w-0 ${
              selectedConvId ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="p-3 border-b border-[#E8DEC8] space-y-2 bg-[#FAF7F2]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="line-inbox-filter-all"
                  onClick={() => setConvFilter('all')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition ${
                    convFilter === 'all'
                      ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                      : 'bg-white text-[#6D5D52] border-[#E8DEC8]'
                  }`}
                >
                  全部
                </button>
                <button
                  type="button"
                  data-testid="line-inbox-filter-unread"
                  onClick={() => setConvFilter('unread')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition ${
                    convFilter === 'unread'
                      ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                      : 'bg-white text-[#6D5D52] border-[#E8DEC8]'
                  }`}
                >
                  未讀
                </button>
                <button
                  type="button"
                  onClick={fetchConversations}
                  className="p-1.5 rounded-lg bg-white border border-[#E8DEC8] text-[#6D5D52] hover:text-[#3E332B]"
                  aria-label="重新整理對話清單"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingConvs ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={convSearch}
                  onChange={(e) => setConvSearch(e.target.value)}
                  placeholder="搜尋姓名、手機或 LINE 暱稱..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-[#E8DEC8] rounded-lg focus:outline-none focus:border-[#8B5B43]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-gray-100 max-h-[520px]">
              {loadingConvs && conversations.length === 0 ? (
                <div className="p-6 text-center text-xs text-gray-400">載入對話中...</div>
              ) : conversations.length === 0 ? (
                <div className="p-6 text-center text-xs text-gray-400">目前沒有符合條件的對話</div>
              ) : (
                conversations.map((conv) => {
                  const isActive = selectedConvId === conv.id;
                  const title = conv.user?.name || conv.display_name || conv.line_user_id;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      data-testid={`line-conv-item-${conv.id}`}
                      onClick={() => handleSelectConversation(conv)}
                      className={`w-full text-left p-3 transition flex items-start gap-2.5 min-w-0 ${
                        isActive ? 'bg-[#FAF7F2]' : 'hover:bg-gray-50'
                      }`}
                    >
                      <div className="w-9 h-9 rounded-full bg-[#EFE6DC] text-[#8B5B43] flex items-center justify-center shrink-0 text-xs font-bold overflow-hidden">
                        {conv.picture_url ? (
                          <img src={conv.picture_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          (title || '?').slice(0, 1)
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#3E332B] truncate">{title}</span>
                          <span className="text-[11px] text-gray-400 shrink-0">
                            {formatDateTime(conv.last_message_at)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <span className="text-xs text-[#6D5D52] truncate">
                            {conv.last_message_preview || '尚無訊息'}
                          </span>
                          {conv.unread_count > 0 && (
                            <span
                              data-testid={`line-conv-unread-${conv.id}`}
                              className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-[#D97757] text-white leading-none shrink-0"
                            >
                              {conv.unread_count}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Middle: Message thread & reply box */}
          <div
            className={`lg:col-span-6 flex flex-col min-w-0 ${
              selectedConvId ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!selectedConvId ? (
              <div className="flex-1 flex items-center justify-center text-sm text-gray-400 p-8 text-center">
                請從左側選擇一位顧客開始檢視對話或回覆訊息
              </div>
            ) : (
              <>
                {/* Thread header */}
                <div className="px-4 py-3 border-b border-[#E8DEC8] bg-[#FAF7F2] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedConvId(null)}
                      className="lg:hidden p-1.5 rounded-lg border border-[#E8DEC8] bg-white text-[#3E332B]"
                      aria-label="返回對話清單"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#3E332B] truncate">
                        {convDetail?.user?.name || activeConv?.display_name || activeConv?.line_user_id || '顧客'}
                      </div>
                      <div className="text-[11px] text-[#6D5D52] truncate">
                        {activeConv?.is_following === false ? '已封鎖／解除好友' : '官方帳號好友'}
                      </div>
                    </div>
                  </div>
                  <span
                    data-testid="line-reply-mode-badge"
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
                      willUseFreeReply
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {willUseFreeReply
                      ? `目前回覆將走：免費 Reply（${replyWindowSec}s）`
                      : '目前回覆將走：計費 Push'}
                  </span>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[400px] bg-white">
                  {loadingDetail ? (
                    <div className="text-center text-xs text-gray-400 py-8">載入訊息中...</div>
                  ) : (convDetail?.messages || []).length === 0 ? (
                    <div className="text-center text-xs text-gray-400 py-8">尚無訊息紀錄</div>
                  ) : (
                    (convDetail?.messages || []).map((msg) => {
                      const isOutbound = msg.direction === 'outbound';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed break-words ${
                              isOutbound
                                ? 'bg-[#8B5B43] text-white'
                                : 'bg-[#FAF7F2] text-[#3E332B] border border-[#E8DEC8]'
                            }`}
                          >
                            {msg.message_type === 'image' && msg.media_path ? (
                              <AuthenticatedMediaImage
                                messageId={msg.id}
                                purgedAt={msg.media_purged_at}
                              />
                            ) : (
                              <>
                                {msg.title && (
                                  <div className="font-bold mb-0.5">{msg.title}</div>
                                )}
                                <div className="whitespace-pre-wrap">{msg.content || `[${msg.message_type}]`}</div>
                              </>
                            )}
                          </div>
                          <div className="text-[11px] text-gray-400 mt-1 flex items-center gap-1.5 px-1">
                            <span>{formatDateTime(msg.created_at)}</span>
                            {isOutbound && msg.delivery_mode && (
                              <span>· {msg.delivery_mode === 'reply' ? 'Reply' : 'Push'}</span>
                            )}
                            {isOutbound && msg.status === 'failed' && (
                              <span className="text-red-600 font-bold">失敗</span>
                            )}
                            {isOutbound && msg.status === 'skipped_staff' && (
                              <span className="text-amber-700 font-bold">員工略過</span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Reply box */}
                <form onSubmit={handleSendReply} className="p-3 border-t border-[#E8DEC8] bg-[#FAF7F2] space-y-2">
                  {inboxFeedback && (
                    <div
                      data-testid="line-reply-feedback"
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                        inboxFeedback.type === 'error'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {inboxFeedback.text}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <textarea
                      rows={2}
                      data-testid="line-reply-input"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="輸入回覆給顧客的訊息..."
                      className="flex-1 min-w-0 px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs text-[#3E332B] focus:outline-none focus:border-[#8B5B43] resize-none"
                    />
                    <button
                      type="submit"
                      data-testid="line-reply-send-btn"
                      disabled={sendingReply || !replyText.trim()}
                      className="px-4 py-2 rounded-xl bg-[#085E2B] hover:bg-[#064a22] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingReply ? '送出中' : '送出'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>

          {/* Right: Customer profile & recent bookings/orders */}
          <div className="hidden lg:flex lg:col-span-3 border-l border-[#E8DEC8] flex-col p-4 space-y-4 bg-[#FAF7F2]/60 min-w-0 overflow-y-auto max-h-[580px]">
            <div className="text-xs font-bold text-[#3E332B] flex items-center gap-1.5">
              <User className="w-4 h-4 text-[#8B5B43]" />
              會員摘要
            </div>
            {!selectedConvId || !convDetail ? (
              <div className="text-xs text-gray-400">尚未選取對話</div>
            ) : (
              <>
                <div className="space-y-1 text-xs border-b border-[#E8DEC8] pb-3">
                  <div className="font-bold text-[#3E332B]">
                    {convDetail.user?.name || activeConv?.display_name || '未綁定會員'}
                  </div>
                  <div className="text-[#6D5D52] font-mono">
                    {convDetail.user?.phone || '未留電話'}
                  </div>
                  {convDetail.user?.is_staff_account && (
                    <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      員工／測試帳號
                    </span>
                  )}
                </div>

                <div className="space-y-2 border-b border-[#E8DEC8] pb-3">
                  <div className="text-xs font-bold text-[#3E332B] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#8B5B43]" />
                    近期預約
                  </div>
                  {(convDetail.recent_bookings || []).length === 0 ? (
                    <div className="text-[11px] text-gray-400">無近期預約</div>
                  ) : (
                    <div className="space-y-1.5">
                      {convDetail.recent_bookings.map((b) => (
                        <div key={b.booking_ref} className="text-[11px] bg-white border border-[#E8DEC8] rounded-lg p-2">
                          <div className="font-bold text-[#3E332B]">
                            {b.date} {b.start_time}（{b.pax} 位）
                          </div>
                          <div className="text-[#6D5D52] mt-0.5">
                            {b.is_self_service ? '半自助 · ' : ''}
                            {b.status === 'cancelled' ? '已取消' : b.billing_status === 'paid' ? '已結清' : '未結清'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#3E332B] flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5 text-[#8B5B43]" />
                    近期預購
                  </div>
                  {(convDetail.recent_orders || []).length === 0 ? (
                    <div className="text-[11px] text-gray-400">無近期預購</div>
                  ) : (
                    <div className="space-y-1.5">
                      {convDetail.recent_orders.map((o) => (
                        <div key={o.id} className="text-[11px] bg-white border border-[#E8DEC8] rounded-lg p-2">
                          <div className="font-bold font-mono text-[#3E332B] truncate">{o.order_ref}</div>
                          <div className="text-[#6D5D52] mt-0.5">
                            NT$ {(o.total_amount || 0).toLocaleString()} · {o.order_status}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Logs */}
      {activeTab === 'logs' && (
        <div role="tabpanel" data-testid="line-panel-logs" className="space-y-4">
          {/* Monthly KPI stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E8DEC8] rounded-2xl p-4">
              <div className="text-xs text-[#6D5D52]">本月 Push 發送</div>
              <div data-testid="line-stat-push" className="text-2xl font-bold text-[#3E332B] mt-1">
                {stats.push_sent}
              </div>
            </div>
            <div className="bg-white border border-[#E8DEC8] rounded-2xl p-4">
              <div className="text-xs text-[#6D5D52]">本月免費 Reply</div>
              <div data-testid="line-stat-reply" className="text-2xl font-bold text-[#085E2B] mt-1">
                {stats.reply_sent}
              </div>
            </div>
            <div className="bg-white border border-[#E8DEC8] rounded-2xl p-4">
              <div className="text-xs text-[#6D5D52]">本月發送失敗</div>
              <div data-testid="line-stat-failed" className="text-2xl font-bold text-red-700 mt-1">
                {stats.failed}
              </div>
            </div>
            <div className="bg-white border border-[#E8DEC8] rounded-2xl p-4">
              <div className="text-xs text-[#6D5D52]">員工略過省下</div>
              <div data-testid="line-stat-skipped" className="text-2xl font-bold text-[#8B5B43] mt-1">
                {stats.skipped_staff}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="bg-white border border-[#E8DEC8] rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
              <select
                value={logsDirection}
                onChange={(e) => { setLogsDirection(e.target.value); setLogsPage(1); }}
                className="px-2.5 py-2 text-xs border border-[#E8DEC8] rounded-lg bg-[#FAF7F2]"
              >
                <option value="">全部方向</option>
                <option value="outbound">系統／客服發送</option>
                <option value="inbound">顧客傳入</option>
              </select>
              <select
                data-testid="line-logs-status-select"
                value={logsStatus}
                onChange={(e) => { setLogsStatus(e.target.value); setLogsPage(1); }}
                className="px-2.5 py-2 text-xs border border-[#E8DEC8] rounded-lg bg-[#FAF7F2]"
              >
                <option value="">全部狀態</option>
                <option value="sent">已送出</option>
                <option value="delivered">已接收</option>
                <option value="failed">失敗</option>
                <option value="skipped_staff">員工略過</option>
              </select>
              <select
                value={logsEventType}
                onChange={(e) => { setLogsEventType(e.target.value); setLogsPage(1); }}
                className="px-2.5 py-2 text-xs border border-[#E8DEC8] rounded-lg bg-[#FAF7F2]"
              >
                <option value="">全部事件</option>
                {Object.entries(EVENT_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
              <input
                type="date"
                value={logsStartDate}
                onChange={(e) => { setLogsStartDate(e.target.value); setLogsPage(1); }}
                className="px-2.5 py-2 text-xs border border-[#E8DEC8] rounded-lg bg-[#FAF7F2]"
              />
              <input
                type="date"
                value={logsEndDate}
                onChange={(e) => { setLogsEndDate(e.target.value); setLogsPage(1); }}
                className="px-2.5 py-2 text-xs border border-[#E8DEC8] rounded-lg bg-[#FAF7F2]"
              />
              <input
                type="text"
                value={logsSearch}
                onChange={(e) => { setLogsSearch(e.target.value); setLogsPage(1); }}
                placeholder="搜尋內容／單號..."
                className="px-2.5 py-2 text-xs border border-[#E8DEC8] rounded-lg bg-white"
              />
            </div>

            {/* Log list */}
            {loadingLogs ? (
              <div className="py-8 text-center text-xs text-gray-400">載入紀錄中...</div>
            ) : logsData.logs.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-400">目前沒有符合篩選條件的紀錄</div>
            ) : (
              <div className="divide-y divide-gray-100 border border-[#E8DEC8] rounded-xl overflow-hidden">
                {logsData.logs.map((log) => {
                  const badge = STATUS_BADGE[log.status] || { label: log.status, cls: 'bg-gray-50 text-gray-700 border-gray-200' };
                  const isExpanded = expandedLogId === log.id;
                  const canExpand = Boolean(log.error_message);
                  return (
                    <div key={log.id} data-testid={`line-log-row-${log.id}`} className="p-3 bg-white">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="text-xs font-bold text-[#3E332B]">
                              {EVENT_TYPE_LABELS[log.event_type] || log.event_type}
                            </span>
                            {log.delivery_mode && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E8DEC8] text-[#6D5D52]">
                                {log.delivery_mode === 'reply' ? 'Reply' : 'Push'}
                              </span>
                            )}
                            <span className="text-[11px] text-gray-500">
                              {log.user?.name || log.user?.line_display_name || log.line_user_id}
                            </span>
                          </div>
                          <div className="text-xs text-[#6D5D52] truncate">
                            {log.title ? `${log.title} — ` : ''}{log.content || `[${log.message_type}]`}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px] text-gray-400">
                          <span>{formatDateTime(log.created_at)}</span>
                          {canExpand && (
                            <button
                              type="button"
                              data-testid={`line-log-expand-${log.id}`}
                              onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                              className="inline-flex items-center gap-0.5 text-red-700 font-bold"
                            >
                              原因 {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          )}
                        </div>
                      </div>
                      {isExpanded && log.error_message && (
                        <div
                          data-testid={`line-log-error-${log.id}`}
                          className="mt-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                        >
                          {log.error_message}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-[#6D5D52] pt-1">
              <span>共 {logsData.total} 筆（第 {logsPage} / {totalPages} 頁）</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={logsPage <= 1}
                  onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-lg border border-[#E8DEC8] disabled:opacity-40"
                >
                  上一頁
                </button>
                <button
                  type="button"
                  disabled={logsPage >= totalPages}
                  onClick={() => setLogsPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded-lg border border-[#E8DEC8] disabled:opacity-40"
                >
                  下一頁
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Settings */}
      {activeTab === 'settings' && (
        <div role="tabpanel" data-testid="line-panel-settings" className="space-y-5">
          {settingsFeedback && (
            <div
              data-testid="line-settings-feedback"
              className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                settingsFeedback.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {settingsFeedback.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : <Check className="w-4 h-4" />}
              <span>{settingsFeedback.text}</span>
            </div>
          )}

          <fieldset
            disabled={!canSettings}
            className={`bg-white rounded-2xl border border-[#E8DEC8] p-5 space-y-5 ${!canSettings ? 'opacity-65' : ''}`}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-[#3E332B] flex items-center gap-2">
                  <Key className="w-4 h-4 text-[#8B5B43]" />
                  LINE API 金鑰與 Webhook
                </h2>
                <p className="text-xs text-[#6D5D52] mt-0.5">
                  金鑰一律遮罩保存且不寫入稽核明文。留空不填代表維持原本設定。
                </p>
              </div>
              {!canSettings && (
                <span className="text-xs text-amber-700 font-bold">需「系統全域設定」權限才能修改</span>
              )}
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#3E332B] flex items-center justify-between gap-2">
                    <span>Channel Access Token (long-lived)</span>
                    {overview?.has_token && (
                      <span className="font-mono text-[11px] text-[#6D5D52]">
                        目前：{overview.line_messaging_token_masked}
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    data-testid="line-token-input"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={overview?.has_token ? '已設定（貼上新值可更換）' : '貼上 Channel Access Token'}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-mono focus:bg-white focus:border-[#8B5B43] outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#3E332B] flex items-center justify-between gap-2">
                    <span>Channel Secret</span>
                    {overview?.has_channel_secret && (
                      <span className="font-mono text-[11px] text-[#6D5D52]">
                        目前：{overview.line_channel_secret_masked}
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    data-testid="line-secret-input"
                    value={secretInput}
                    onChange={(e) => setSecretInput(e.target.value)}
                    placeholder={overview?.has_channel_secret ? '已設定（貼上新值可更換）' : '貼上 Channel Secret'}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-mono focus:bg-white focus:border-[#8B5B43] outline-none"
                  />
                </div>
              </div>

              {/* Webhook URL */}
              <div className="bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl p-3.5 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#3E332B]">Webhook URL（需透過 HTTPS 公開網域對外提供）</span>
                  <span className="text-[11px] text-[#6D5D52]">
                    最後收訊：{formatDateTime(overview?.line_last_webhook_at)}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={overview?.webhook_url || ''}
                    className="flex-1 min-w-0 px-3 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-mono text-[#3E332B]"
                  />
                  <button
                    type="button"
                    data-testid="line-copy-webhook-btn"
                    onClick={handleCopyWebhook}
                    className="px-3 py-1.5 rounded-lg bg-[#8B5B43] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedWebhook ? '已複製' : '複製'}
                  </button>
                </div>
              </div>

              {/* Notification toggles */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="flex items-start gap-2.5 p-3.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="line-toggle-auto-booking"
                    checked={autoNotifyBooking}
                    onChange={(e) => setAutoNotifyBooking(e.target.checked)}
                    className="mt-0.5 rounded border-gray-300 text-[#085E2B]"
                  />
                  <div>
                    <div className="text-xs font-bold text-[#3E332B]">預約成立自動通知</div>
                    <div className="text-[11px] text-[#6D5D52] mt-0.5">預約成立時自動發送電子憑證卡片</div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="line-toggle-auto-cancel"
                    checked={autoNotifyCancel}
                    onChange={(e) => setAutoNotifyCancel(e.target.checked)}
                    className="mt-0.5 rounded border-gray-300 text-[#085E2B]"
                  />
                  <div>
                    <div className="text-xs font-bold text-[#3E332B]">預約取消自動通知</div>
                    <div className="text-[11px] text-[#6D5D52] mt-0.5">預約取消或逾期釋出時通知顧客</div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="line-toggle-skip-staff"
                    checked={skipStaffAutoNotify}
                    onChange={(e) => setSkipStaffAutoNotify(e.target.checked)}
                    className="mt-0.5 rounded border-gray-300 text-[#085E2B]"
                  />
                  <div>
                    <div className="text-xs font-bold text-[#3E332B] flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#085E2B]" />
                      員工帳號略過自動通知
                    </div>
                    <div className="text-[11px] text-[#6D5D52] mt-0.5">省下推播額度，手動單發仍不受限</div>
                  </div>
                </label>
              </div>

              {/* Media retention */}
              <div className="bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <label className="text-xs font-bold text-[#3E332B]">圖片保存天數（1～365 天）</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    data-testid="line-retention-days-input"
                    value={mediaRetentionDays}
                    onChange={(e) => setMediaRetentionDays(e.target.value)}
                    className="w-24 px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-mono font-bold text-[#3E332B]"
                  />
                  <span className="text-[11px] text-[#6D5D52]">
                    目前共 {mediaStats.count} 張（{mediaStats.total_mb} MB）
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="line-purge-media-btn"
                  disabled={purgingMedia || !canSettings}
                  onClick={handlePurgeMedia}
                  className="px-3.5 py-2 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {purgingMedia ? '清理中...' : '立即清理逾期圖片'}
                </button>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Link
                  to="/admin/settings"
                  className="text-xs font-bold text-[#8B5B43] hover:underline"
                >
                  返回系統全域設定
                </Link>
                <button
                  type="submit"
                  data-testid="line-save-settings-btn"
                  disabled={savingSettings || !canSettings}
                  className="px-5 py-2.5 rounded-xl bg-[#8B5B43] hover:bg-[#724a35] text-white text-xs sm:text-sm font-bold disabled:opacity-50"
                >
                  {savingSettings ? '儲存中...' : '儲存 LINE 設定'}
                </button>
              </div>
            </form>
          </fieldset>

          {/* Reuse existing StaffAccountsCard without duplicating logic */}
          <StaffAccountsCard />
        </div>
      )}

      {loadingOverview && !overview && (
        <div className="text-center text-xs text-gray-400">載入 LINE 狀態中...</div>
      )}
    </div>
  );
}
