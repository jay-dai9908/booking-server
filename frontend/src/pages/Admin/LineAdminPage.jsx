import React, { useState, useEffect, useCallback } from 'react';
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

  const [overview, setOverview] = useState(null);
  const [globalError, setGlobalError] = useState('');

  // Inbox state
  const [conversations, setConversations] = useState([]);
  const [convLoading, setConvLoading] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [convSearch, setConvSearch] = useState('');
  const [selectedConvId, setSelectedConvId] = useState(null);
  const [convDetail, setConvDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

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
  const [logsSearch, setLogsSearch] = useState('');
  const [expandedLogId, setExpandedLogId] = useState(null);

  // Settings state
  const [settingsForm, setSettingsForm] = useState({
    line_messaging_token: '',
    line_channel_secret: '',
    line_auto_notify_booking: false,
    line_auto_notify_cancel: false,
    line_skip_staff_auto_notify: true,
    line_media_retention_days: 14
  });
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
        line_auto_notify_booking: Boolean(data.line_auto_notify_booking),
        line_auto_notify_cancel: Boolean(data.line_auto_notify_cancel),
        line_skip_staff_auto_notify: data.line_skip_staff_auto_notify !== false,
        line_media_retention_days: Number(data.line_media_retention_days || 14)
      }));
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
        setSelectedConvId((prev) => {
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
      if (res.data?.conversation?.unread_count > 0) {
        await api.post(`/line/admin/conversations/${convId}/read`).catch(() => {});
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
        );
      }
    } catch {
      // ignore
    } finally {
      if (!silent) setDetailLoading(false);
    }
  }, []);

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
  }, [logsStatusFilter, logsDirectionFilter, logsEventTypeFilter, logsSearch, logsPage]);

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
          conversations={conversations}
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
          onSelectConversation={setSelectedConvId}
          onRefreshList={fetchConversations}
          onRefreshDetail={fetchConversationDetail}
        />
      )}

      {activeTab === 'templates' && (
        <LineTemplatesTab
          overview={overview}
          templates={templates}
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
          onRefreshAutoReplies={fetchAutoReplies}
          onRefreshOverview={fetchOverview}
        />
      )}

      {activeTab === 'quick-replies' && (
        <LineQuickRepliesTab
          publicHttpsOrigin={overview?.public_https_origin || null}
          quickReplies={quickReplies}
          assets={assets}
          canSettings={canSettings}
          onRefreshQuickReplies={fetchQuickReplies}
          onRefreshAssets={fetchAssets}
          apiClient={api}
        />
      )}

      {activeTab === 'logs' && (
        <LineLogsTab
          overview={overview}
          logs={logs}
          logsLoading={logsLoading}
          logsTotal={logsTotal}
          logsPage={logsPage}
          logsStatusFilter={logsStatusFilter}
          logsDirectionFilter={logsDirectionFilter}
          logsEventTypeFilter={logsEventTypeFilter}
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
          onSearchChange={(val) => {
            setLogsSearch(val);
            setLogsPage(1);
          }}
          onPageChange={setLogsPage}
          onToggleExpand={(id) => setExpandedLogId((prev) => (prev === id ? null : id))}
          onRefreshLogs={fetchLogs}
        />
      )}

      {activeTab === 'settings' && (
        <LineSettingsTab
          overview={overview}
          canSettings={canSettings}
          settingsForm={settingsForm}
          setSettingsForm={setSettingsForm}
          savingSettings={savingSettings}
          purgingMedia={purgingMedia}
          copiedWebhook={copiedWebhook}
          settingsFeedback={settingsFeedback}
          onCopyWebhook={handleCopyWebhook}
          onSaveSettings={handleSaveSettings}
          onPurgeMedia={handlePurgeMedia}
          onGoToTemplates={() => switchTab('templates')}
        />
      )}
    </div>
  );
}
