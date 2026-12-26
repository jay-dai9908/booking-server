import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  MessageSquare,
  FileText,
  Bot,
  Zap,
  ListChecks,
  Settings,
  AlertTriangle
} from 'lucide-react';
import api from '../../api/axios';
import { useAdminPermissions } from '../../hooks/admin/useAdminPermissions';
import LineInboxTab from '../../components/admin/line/LineInboxTab';
import LineTemplatesTab from '../../components/admin/line/LineTemplatesTab';
import LineAutoRepliesTab from '../../components/admin/line/LineAutoRepliesTab';
import LineQuickRepliesTab from '../../components/admin/line/LineQuickRepliesTab';
import LineLogsTab from '../../components/admin/line/LineLogsTab';
import LineSettingsTab from '../../components/admin/line/LineSettingsTab';

const VALID_TABS = new Set(['inbox', 'templates', 'auto-replies', 'quick-replies', 'logs', 'settings']);

export default function LineAdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = VALID_TABS.has(searchParams.get('tab')) ? searchParams.get('tab') : 'inbox';
  const [activeTab, setActiveTab] = useState(initialTab);

  const { can } = useAdminPermissions();
  const canSettings = can('settings');
  const canMembers = can('members');

  const [overview, setOverview] = useState(null);
  const [globalError, setGlobalError] = useState('');

  // Inbox state
  const [conversations, setConversations] = useState([]);
  const [matchedUsers, setMatchedUsers] = useState([]);
  const [convLoading, setConvLoading] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [convSearch, setConvSearch] = useState('');
  const [selectedConvId, setSelectedConvId] = useState(null);
  const [mobileChatTrigger, setMobileChatTrigger] = useState(0);
  const [convDetail, setConvDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const pendingTargetConvIdRef = useRef(null);
  const manualUnreadIdsRef = useRef(new Set());

  // Templates state
  const [templates, setTemplates] = useState([]);
  const [staffRecipients, setStaffRecipients] = useState([]);
  const [savingReminderKey, setSavingReminderKey] = useState('');

  // Quick replies, Auto replies & Assets state
  const [quickReplies, setQuickReplies] = useState([]);
  const [autoReplies, setAutoReplies] = useState([]);
  const [assets, setAssets] = useState([]);

  // Logs state
  const [logs, setLogs] = useState([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPage, setLogsPage] = useState(1);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsStatusFilter, setLogsStatusFilter] = useState('');
  const [logsDirectionFilter, setLogsDirectionFilter] = useState('');
  const [logsEventTypeFilter, setLogsEventTypeFilter] = useState('');
  const [logsStartDate, setLogsStartDate] = useState('');
  const [logsEndDate, setLogsEndDate] = useState('');
  const [logsSearch, setLogsSearch] = useState('');
  const [expandedLogId, setExpandedLogId] = useState(null);

  // Settings state
  const [settingsForm, setSettingsForm] = useState({
    line_messaging_token: '',
    line_channel_secret: '',
    line_automation_master_enabled: true,
    line_auto_push_enabled: true,
    line_auto_reply_enabled: true,
    line_postback_enabled: true,
    line_auto_notify_booking: false,
    line_auto_notify_cancel: false,
    line_skip_staff_auto_notify: true,
    line_media_retention_days: 14
  });
  const [themeDraft, setThemeDraft] = useState(null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [purgingMedia, setPurgingMedia] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState(null);

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  const fetchOverview = useCallback(async () => {
    try {
      const res = await api.get('/line/admin/overview');
      const data = res.data || {};
      setOverview(data);
      setSettingsForm((prev) => ({
        ...prev,
        line_automation_master_enabled: data.line_automation_master_enabled !== false,
        line_auto_push_enabled: data.line_auto_push_enabled !== false,
        line_auto_reply_enabled: data.line_auto_reply_enabled !== false,
        line_postback_enabled: data.line_postback_enabled !== false,
        line_auto_notify_booking: Boolean(data.line_auto_notify_booking),
        line_auto_notify_cancel: Boolean(data.line_auto_notify_cancel),
        line_skip_staff_auto_notify: data.line_skip_staff_auto_notify !== false,
        line_media_retention_days: Number(data.line_media_retention_days || 14)
      }));
      if (data.line_card_theme) {
        setThemeDraft(data.line_card_theme);
      }
    } catch (err) {
      setGlobalError(err?.response?.data?.error || '無法載入 LINE 系統總覽');
    }
  }, []);

  const fetchConversations = useCallback(
    async (silent = false) => {
      if (!silent) setConvLoading(true);
      try {
        const res = await api.get('/line/admin/conversations', {
          params: {
            unread_only: unreadOnly ? 'true' : undefined,
            q: convSearch.trim() || undefined
          }
        });
        const items = res.data?.conversations || [];
        setConversations(items);
        setMatchedUsers(res.data?.matched_users || []);
        setSelectedConvId((prev) => {
          const target = pendingTargetConvIdRef.current;
          if (target) {
            if (items.some((c) => c.id === target)) {
              pendingTargetConvIdRef.current = null;
            }
            return target;
          }
          if (prev && items.some((c) => c.id === prev)) return prev;
          return items[0]?.id || null;
        });
      } catch {
        // ignore transient polling error
      } finally {
        if (!silent) setConvLoading(false);
      }
    },
    [unreadOnly, convSearch]
  );

  const fetchConversationDetail = useCallback(async (convId, silent = false) => {
    if (!convId) {
      setConvDetail(null);
      return;
    }
    if (!silent) setDetailLoading(true);
    try {
      const res = await api.get(`/line/admin/conversations/${convId}/messages`);
      setConvDetail(res.data || null);
      if (!silent && !manualUnreadIdsRef.current.has(convId) && res.data?.conversation?.unread_count > 0) {
        await api.post(`/line/admin/conversations/${convId}/read`).catch(() => {});
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
        );
        setConvDetail((prev) =>
          prev && prev.conversation?.id === convId
            ? { ...prev, conversation: { ...prev.conversation, unread_count: 0 } }
            : prev
        );
        fetchOverview();
        window.dispatchEvent(new Event('admin-data-updated'));
      }
    } catch {
      // ignore
    } finally {
      if (!silent) setDetailLoading(false);
    }
  }, [fetchOverview]);

  const fetchTemplates = useCallback(async () => {
    try {
      const res = await api.get('/line/admin/templates');
      setTemplates(res.data?.templates || []);
      setStaffRecipients(res.data?.staff_test_recipients || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchQuickReplies = useCallback(async () => {
    try {
      const res = await api.get('/line/admin/quick-replies');
      setQuickReplies(res.data?.quick_replies || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchAutoReplies = useCallback(async () => {
    try {
      const res = await api.get('/line/admin/auto-replies');
      setAutoReplies(res.data?.rules || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchAssets = useCallback(async () => {
    try {
      const res = await api.get('/line/admin/assets');
      setAssets(res.data?.assets || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await api.get('/line/admin/logs', {
        params: {
          status: logsStatusFilter || undefined,
          direction: logsDirectionFilter || undefined,
          event_type: logsEventTypeFilter || undefined,
          start_date: logsStartDate || undefined,
          end_date: logsEndDate || undefined,
          q: logsSearch.trim() || undefined,
          page: logsPage,
          limit: 30
        }
      });
      setLogs(res.data?.logs || []);
      setLogsTotal(Number(res.data?.total || 0));
    } catch {
      // ignore
    } finally {
      setLogsLoading(false);
    }
  }, [logsStatusFilter, logsDirectionFilter, logsEventTypeFilter, logsStartDate, logsEndDate, logsSearch, logsPage]);

  useEffect(() => {
    fetchOverview();
    fetchTemplates();
    fetchAutoReplies();
    fetchQuickReplies();
    fetchAssets();
  }, [fetchOverview, fetchTemplates, fetchAutoReplies, fetchQuickReplies, fetchAssets]);

  useEffect(() => {
    if (activeTab === 'inbox') {
      fetchConversations(false);
    } else if (activeTab === 'logs') {
      fetchLogs();
    } else if (activeTab === 'templates') {
      fetchTemplates();
    } else if (activeTab === 'auto-replies') {
      fetchAutoReplies();
      fetchAssets();
    } else if (activeTab === 'quick-replies') {
      fetchQuickReplies();
      fetchAssets();
    }
  }, [activeTab, fetchConversations, fetchLogs, fetchTemplates, fetchAutoReplies, fetchQuickReplies, fetchAssets]);

  useEffect(() => {
    if (activeTab === 'inbox' && selectedConvId) {
      fetchConversationDetail(selectedConvId, false);
    }
  }, [activeTab, selectedConvId, fetchConversationDetail]);

  const handleSelectConversation = useCallback((convId) => {
    manualUnreadIdsRef.current.delete(convId);
    setSelectedConvId(convId);
  }, []);

  const handleMarkConversationUnread = useCallback(
    async (convId) => {
      if (!convId) return;
      try {
        manualUnreadIdsRef.current.add(convId);
        const res = await api.post(`/line/admin/conversations/${convId}/unread`);
        const nextUnread = res.data?.unread_count ?? 1;
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unread_count: nextUnread } : c))
        );
        setConvDetail((prev) =>
          prev && prev.conversation?.id === convId
            ? { ...prev, conversation: { ...prev.conversation, unread_count: nextUnread } }
            : prev
        );
        await fetchOverview();
        window.dispatchEvent(new Event('admin-data-updated'));
      } catch (err) {
        manualUnreadIdsRef.current.delete(convId);
        setGlobalError(err?.response?.data?.error || '標記未讀失敗');
      }
    },
    [fetchOverview]
  );

  const handleMarkAllConversationsRead = useCallback(async () => {
    try {
      manualUnreadIdsRef.current.clear();
      await api.post('/line/admin/conversations/read-all');
      setConversations((prev) => prev.map((c) => ({ ...c, unread_count: 0 })));
      setConvDetail((prev) =>
        prev?.conversation
          ? { ...prev, conversation: { ...prev.conversation, unread_count: 0 } }
          : prev
      );
      await fetchOverview();
      window.dispatchEvent(new Event('admin-data-updated'));
    } catch (err) {
      setGlobalError(err?.response?.data?.error || '全部標記已讀失敗');
    }
  }, [fetchOverview]);

  const handleOpenConversationById = useCallback(
    async (convId) => {
      const parsedId = Number(convId);
      if (!Number.isInteger(parsedId) || parsedId <= 0) return;
      pendingTargetConvIdRef.current = parsedId;
      setActiveTab('inbox');
      setSelectedConvId(parsedId);
      setMobileChatTrigger((n) => n + 1);
      await Promise.all([
        fetchConversationDetail(parsedId, false),
        fetchConversations(true)
      ]);
    },
    [fetchConversationDetail, fetchConversations]
  );

  const handleOpenConversationByUserId = useCallback(
    async (userId) => {
      const parsedId = Number(userId);
      if (!Number.isInteger(parsedId) || parsedId <= 0) return;
      setActiveTab('inbox');
      try {
        const res = await api.post('/line/admin/conversations/open', { user_id: parsedId });
        const conv = res.data?.conversation;
        if (conv?.id) {
          pendingTargetConvIdRef.current = conv.id;
          setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
          setMatchedUsers((prev) => prev.filter((u) => u.id !== parsedId));
          setSelectedConvId(conv.id);
          setMobileChatTrigger((n) => n + 1);
          await Promise.all([
            fetchConversationDetail(conv.id, false),
            fetchConversations(true)
          ]);
        }
      } catch (err) {
        setGlobalError(err?.response?.data?.error || '無法開啟此會員的 LINE 對話');
      }
    },
    [fetchConversationDetail, fetchConversations]
  );

  const handleOpenConversationFromLog = useCallback(
    (log) => {
      if (!log) return;
      const next = new URLSearchParams(searchParams);
      next.set('tab', 'inbox');
      next.delete('userId');
      next.delete('convId');
      setSearchParams(next, { replace: true });
      if (log.conversation_id) {
        handleOpenConversationById(log.conversation_id);
      } else if (log.user_id) {
        handleOpenConversationByUserId(log.user_id);
      }
    },
    [searchParams, setSearchParams, handleOpenConversationById, handleOpenConversationByUserId]
  );

  useEffect(() => {
    const userIdParam = searchParams.get('userId');
    const convIdParam = searchParams.get('convId');
    if (!userIdParam && !convIdParam) return;

    const next = new URLSearchParams(searchParams);
    next.set('tab', 'inbox');
    next.delete('userId');
    next.delete('convId');
    setSearchParams(next, { replace: true });

    if (userIdParam) {
      const uid = Number(userIdParam);
      if (Number.isInteger(uid) && uid > 0) {
        handleOpenConversationByUserId(uid);
      }
    } else if (convIdParam) {
      const cid = Number(convIdParam);
      if (Number.isInteger(cid) && cid > 0) {
        handleOpenConversationById(cid);
      }
    }
  }, [searchParams, setSearchParams, handleOpenConversationByUserId, handleOpenConversationById]);

  // Silent 15s background polling for Inbox
  useEffect(() => {
    if (activeTab !== 'inbox') return undefined;
    const timer = setInterval(() => {
      fetchConversations(true);
      if (selectedConvId) {
        fetchConversationDetail(selectedConvId, true);
      }
      fetchOverview();
    }, 15000);
    return () => clearInterval(timer);
  }, [activeTab, selectedConvId, fetchConversations, fetchConversationDetail, fetchOverview]);

  const handleToggleReminder = async (kind, checked) => {
    if (!canSettings) return;
    setSavingReminderKey(kind);
    try {
      const payload =
        kind === 'regular'
          ? { line_auto_reminder_regular: checked }
          : { line_auto_reminder_self: checked };
      await api.put('/daily-settings/global', payload);
      await Promise.all([fetchOverview(), fetchTemplates()]);
    } catch (err) {
      setGlobalError(err?.response?.data?.error || '更新 24 小時前提醒開關失敗');
    } finally {
      setSavingReminderKey('');
    }
  };

  const handleSaveTemplate = async (templateKey, draft) => {
    const res = await api.put(`/line/admin/templates/${templateKey}`, draft);
    if (res.data?.templates) {
      setTemplates(res.data.templates);
    } else {
      await fetchTemplates();
    }
    await fetchOverview();
  };

  const handleResetTemplate = async (templateKey) => {
    const res = await api.post(`/line/admin/templates/${templateKey}/reset`);
    if (res.data?.templates) {
      setTemplates(res.data.templates);
    } else {
      await fetchTemplates();
    }
    await fetchOverview();
  };

  const handleTestTemplate = async (templateKey, userId, draftOverride) => {
    await api.post(`/line/admin/templates/${templateKey}/test`, {
      user_id: userId,
      draft_override: draftOverride
    });
    await fetchOverview();
  };

  const handleCopyWebhook = async () => {
    const url = overview?.webhook_url || '';
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // ignore clipboard fallback failure
    }
  };

  const handleSaveSettings = async () => {
    if (!canSettings) return;
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const payload = {
        line_automation_master_enabled: settingsForm.line_automation_master_enabled,
        line_auto_push_enabled: settingsForm.line_auto_push_enabled,
        line_auto_reply_enabled: settingsForm.line_auto_reply_enabled,
        line_postback_enabled: settingsForm.line_postback_enabled,
        line_auto_notify_booking: settingsForm.line_auto_notify_booking,
        line_auto_notify_cancel: settingsForm.line_auto_notify_cancel,
        line_skip_staff_auto_notify: settingsForm.line_skip_staff_auto_notify,
        line_media_retention_days: Number(settingsForm.line_media_retention_days)
      };
      if (settingsForm.line_messaging_token.trim()) {
        payload.line_messaging_token = settingsForm.line_messaging_token.trim();
      }
      if (settingsForm.line_channel_secret.trim()) {
        payload.line_channel_secret = settingsForm.line_channel_secret.trim();
      }

      await api.put('/daily-settings/global', payload);
      setSettingsForm((prev) => ({
        ...prev,
        line_messaging_token: '',
        line_channel_secret: ''
      }));
      setSettingsFeedback({ type: 'success', text: 'LINE 設定已儲存' });
      await Promise.all([fetchOverview(), fetchTemplates()]);
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text: err?.response?.data?.error || '儲存設定失敗，請檢查欄位格式'
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleQuickToggleAutomation = async (field, checked) => {
    if (!canSettings) return;
    setSettingsForm((prev) => ({ ...prev, [field]: checked }));
    setSettingsFeedback(null);
    try {
      await api.put('/daily-settings/global', { [field]: checked });
      setSettingsFeedback({
        type: 'success',
        text: checked ? '已開啟自動化控制開關' : '已暫停對應 LINE 自動化功能'
      });
      await Promise.all([fetchOverview(), fetchTemplates()]);
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text: err?.response?.data?.error || '更新自動化開關失敗'
      });
      await fetchOverview();
    }
  };

  const handleSaveCardTheme = async (nextThemePayload) => {
    if (!canSettings) return;
    setSavingTheme(true);
    setSettingsFeedback(null);
    try {
      await api.put('/daily-settings/global', {
        line_card_theme_json: nextThemePayload
      });
      setSettingsFeedback({
        type: 'success',
        text: nextThemePayload === null ? '已恢復原廠經典暖咖樣式' : '已儲存全站 LINE 卡片預設樣式'
      });
      await fetchOverview();
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text: err?.response?.data?.error || '儲存卡片樣式失敗，請確認色碼皆為 #RRGGBB'
      });
    } finally {
      setSavingTheme(false);
    }
  };

  const handlePurgeMedia = async () => {
    if (!canSettings) return;
    setPurgingMedia(true);
    setSettingsFeedback(null);
    try {
      const res = await api.post('/line/admin/media/purge');
      setSettingsFeedback({
        type: 'success',
        text: `已清理 ${res.data?.deleted_count ?? 0} 張超過保存天數的臨時圖片`
      });
      await fetchOverview();
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text: err?.response?.data?.error || '清理過期圖片失敗'
      });
    } finally {
      setPurgingMedia(false);
    }
  };

  const unreadBadge = overview?.unread_total ?? 0;

  const tabs = [
    { id: 'inbox', label: '顧客收件匣', icon: MessageSquare, badge: unreadBadge > 0 ? unreadBadge : null },
    { id: 'templates', label: '通知範本與提醒', icon: FileText },
    { id: 'auto-replies', label: '自動回覆與互動卡', icon: Bot, badge: overview?.auto_reply_active_count > 0 ? overview.auto_reply_active_count : null },
    { id: 'quick-replies', label: '快捷回覆與素材', icon: Zap },
    { id: 'logs', label: '發送紀錄', icon: ListChecks },
    { id: 'settings', label: '連線設定與白名單', icon: Settings }
  ];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 overflow-x-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#3E332B]">LINE 統一管理中心</h1>
          <p className="text-xs sm:text-sm text-[#7D7066] mt-1">
            集中處理雙向訊息收件匣、12 組通知範本與 24 小時前提醒、快捷回覆圖庫與員工帳號通知排除。
          </p>
        </div>

        {!canSettings && (
          <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>目前為唯讀檢視（需具備 settings 權限才能修改或回覆）</span>
          </div>
        )}
      </div>

      {globalError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{globalError}</span>
          <button
            type="button"
            onClick={() => setGlobalError('')}
            className="text-red-700 font-semibold hover:underline"
          >
            關閉
          </button>
        </div>
      )}

      {/* Automation Master Control Status Bar */}
      {overview && (
        <div className="space-y-2">
          <div
            data-testid="line-automation-status-bar"
            className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[#5C493D]">自動化控制狀態：</span>
              <span
                className={`px-2 py-0.5 rounded-full font-semibold border ${
                  overview.line_automation_master_enabled !== false
                    ? 'bg-[#E6F4EA] text-[#085E2B] border-[#B7DFC5]'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                總開關 {overview.line_automation_master_enabled !== false ? '運作中' : '已暫停'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-medium border ${
                  overview.line_automation_master_enabled !== false && overview.line_auto_push_enabled !== false
                    ? 'bg-white text-[#3E332B] border-[#DCD2C7]'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                自動推播 {overview.line_automation_master_enabled !== false && overview.line_auto_push_enabled !== false ? '啟用' : '停用'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-medium border ${
                  overview.line_automation_master_enabled !== false && overview.line_auto_reply_enabled !== false
                    ? 'bg-white text-[#3E332B] border-[#DCD2C7]'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                關鍵字／迎賓 {overview.line_automation_master_enabled !== false && overview.line_auto_reply_enabled !== false ? '啟用' : '停用'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-medium border ${
                  overview.line_automation_master_enabled !== false && overview.line_postback_enabled !== false
                    ? 'bg-white text-[#3E332B] border-[#DCD2C7]'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                Postback 查詢 {overview.line_automation_master_enabled !== false && overview.line_postback_enabled !== false ? '啟用' : '停用'}
              </span>
            </div>
            {activeTab !== 'settings' && (
              <button
                type="button"
                onClick={() => switchTab('settings')}
                className="text-xs font-semibold text-[#8B5B43] hover:underline shrink-0"
              >
                管理總開關與卡片樣式
              </button>
            )}
          </div>

          {overview.line_automation_master_enabled === false && (
            <div
              data-testid="line-master-paused-banner"
              className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-800 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-700" />
                <span>
                  LINE 自動化總開關目前已關閉：所有系統自動推播、24h 提醒、關鍵字自動回覆與 Postback 查詢均暫停運作（店員手動回覆與報到機警示不受影響）。
                </span>
              </div>
              <button
                type="button"
                onClick={() => switchTab('settings')}
                data-testid="line-master-paused-goto-settings"
                className="px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800 shrink-0"
              >
                前往開啟總開關
              </button>
            </div>
          )}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DDD4] pb-3" role="tablist">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchTab(tab.id)}
              data-testid={`line-tab-${tab.id}`}
              className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-colors inline-flex items-center gap-1.5 ${
                active
                  ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                  : 'bg-white text-[#5C493D] border-[#DCD2C7] hover:bg-[#F7F1E8]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
              {tab.badge && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-[#B91C1C] text-white text-[10px] font-bold">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'inbox' && (
        <LineInboxTab
          apiClient={api}
          canSettings={canSettings}
          canMembers={canMembers}
          mobileChatTrigger={mobileChatTrigger}
          overview={overview}
          conversations={conversations}
          matchedUsers={matchedUsers}
          convLoading={convLoading}
          unreadOnly={unreadOnly}
          convSearch={convSearch}
          selectedConvId={selectedConvId}
          convDetail={convDetail}
          detailLoading={detailLoading}
          publicHttpsOrigin={overview?.public_https_origin || null}
          quickReplies={quickReplies}
          assets={assets}
          onUnreadOnlyChange={setUnreadOnly}
          onConvSearchChange={setConvSearch}
          onSelectConversation={handleSelectConversation}
          onMarkUnread={handleMarkConversationUnread}
          onMarkAllRead={handleMarkAllConversationsRead}
          onOpenConversationByUserId={handleOpenConversationByUserId}
          onRefreshList={fetchConversations}
          onRefreshDetail={fetchConversationDetail}
        />
      )}

      {activeTab === 'templates' && (
        <LineTemplatesTab
          overview={overview}
          templates={templates}
          assets={assets}
          globalCardTheme={overview?.line_card_theme || null}
          staffRecipients={staffRecipients}
          canSettings={canSettings}
          savingReminderKey={savingReminderKey}
          onToggleReminder={handleToggleReminder}
          onSaveTemplate={handleSaveTemplate}
          onResetTemplate={handleResetTemplate}
          onTestTemplate={handleTestTemplate}
        />
      )}

      {activeTab === 'auto-replies' && (
        <LineAutoRepliesTab
          apiClient={api}
          canSettings={canSettings}
          overview={overview}
          autoReplies={autoReplies}
          assets={assets}
          globalCardTheme={overview?.line_card_theme || null}
          onRefreshAutoReplies={fetchAutoReplies}
          onRefreshOverview={fetchOverview}
        />
      )}

      {activeTab === 'quick-replies' && (
        <LineQuickRepliesTab
          publicHttpsOrigin={overview?.public_https_origin || null}
          quickReplies={quickReplies}
          assets={assets}
          globalCardTheme={overview?.line_card_theme || null}
          canSettings={canSettings}
          onRefreshQuickReplies={fetchQuickReplies}
          onRefreshAssets={fetchAssets}
          apiClient={api}
        />
      )}

      {activeTab === 'logs' && (
        <LineLogsTab
          overview={overview}
          assets={assets}
          logs={logs}
          logsLoading={logsLoading}
          logsTotal={logsTotal}
          logsPage={logsPage}
          logsStatusFilter={logsStatusFilter}
          logsDirectionFilter={logsDirectionFilter}
          logsEventTypeFilter={logsEventTypeFilter}
          logsStartDate={logsStartDate}
          logsEndDate={logsEndDate}
          logsSearch={logsSearch}
          expandedLogId={expandedLogId}
          onStatusFilterChange={(val) => {
            setLogsStatusFilter(val);
            setLogsPage(1);
          }}
          onDirectionFilterChange={(val) => {
            setLogsDirectionFilter(val);
            setLogsPage(1);
          }}
          onEventTypeFilterChange={(val) => {
            setLogsEventTypeFilter(val);
            setLogsPage(1);
          }}
          onStartDateChange={(val) => {
            setLogsStartDate(val);
            setLogsPage(1);
          }}
          onEndDateChange={(val) => {
            setLogsEndDate(val);
            setLogsPage(1);
          }}
          onDateRangeChange={(startVal, endVal) => {
            setLogsStartDate(startVal);
            setLogsEndDate(endVal);
            setLogsPage(1);
          }}
          onSearchChange={(val) => {
            setLogsSearch(val);
            setLogsPage(1);
          }}
          onPageChange={setLogsPage}
          onToggleExpand={(id) => setExpandedLogId((prev) => (prev === id ? null : id))}
          onOpenConversationFromLog={handleOpenConversationFromLog}
          onRefreshLogs={fetchLogs}
        />
      )}

      {activeTab === 'settings' && (
        <LineSettingsTab
          overview={overview}
          canSettings={canSettings}
          settingsForm={settingsForm}
          setSettingsForm={setSettingsForm}
          themeDraft={themeDraft}
          setThemeDraft={setThemeDraft}
          savingTheme={savingTheme}
          savingSettings={savingSettings}
          purgingMedia={purgingMedia}
          copiedWebhook={copiedWebhook}
          settingsFeedback={settingsFeedback}
          onCopyWebhook={handleCopyWebhook}
          onSaveSettings={handleSaveSettings}
          onToggleAutomation={handleQuickToggleAutomation}
          onSaveCardTheme={handleSaveCardTheme}
          onPurgeMedia={handlePurgeMedia}
          onGoToTemplates={() => switchTab('templates')}
        />
      )}
    </div>
  );
}
