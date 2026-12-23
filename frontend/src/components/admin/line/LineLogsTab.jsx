import React from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Search, ChevronDown, ChevronUp, AlertCircle, ExternalLink, MessageSquare, Calendar } from 'lucide-react';
import { toTaipeiDateString } from '@shared/time.js';
import { getEventTypeLabel, formatTaipeiDateTime } from './lineImageHelper';
import LineMessageSnapshotViewer from './LineMessageSnapshotViewer';

function shiftYmdDays(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

const STATUS_BADGE = {
  sent: { label: '已送出', cls: 'bg-[#E6F4EA] text-[#085E2B] border-[#B7DFC5]' },
  delivered: { label: '已收到', cls: 'bg-[#F4EEE8] text-[#5C493D] border-[#DFD3C6]' },
  failed: { label: '失敗', cls: 'bg-red-50 text-red-700 border-red-200' },
  skipped_staff: { label: '員工帳號略過', cls: 'bg-[#FBF3E8] text-[#8B5B43] border-[#E7D4BD]' },
  skipped_disabled: { label: '總開關略過', cls: 'bg-slate-100 text-slate-700 border-slate-300' }
};

const DELIVERY_MODE_LABEL = {
  reply: 'Reply 免費',
  push: 'Push 計費'
};

export default function LineLogsTab({
  overview,
  assets = [],
  logs,
  logsLoading,
  logsTotal,
  logsPage,
  logsStatusFilter,
  logsDirectionFilter,
  logsEventTypeFilter,
  logsStartDate = '',
  logsEndDate = '',
  logsSearch,
  expandedLogId,
  onStatusFilterChange,
  onDirectionFilterChange,
  onEventTypeFilterChange,
  onStartDateChange,
  onEndDateChange,
  onDateRangeChange,
  onSearchChange,
  onPageChange,
  onToggleExpand,
  onOpenConversationFromLog,
  onRefreshLogs
}) {
  const stats = overview?.monthly_stats || {};
  const totalPages = Math.max(1, Math.ceil((logsTotal || 0) / 30));

  return (
    <div role="tabpanel" data-testid="line-panel-logs" className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] p-3.5">
          <div className="text-xs text-[#7D7066]">本月 Push 計費則數</div>
          <div data-testid="line-stat-push" className="text-2xl font-bold text-[#3E332B] mt-1">
            {stats.push_sent ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] p-3.5">
          <div className="text-xs text-[#7D7066]">本月 Reply 免費則數</div>
          <div data-testid="line-stat-reply" className="text-2xl font-bold text-[#085E2B] mt-1">
            {stats.reply_sent ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] p-3.5">
          <div className="text-xs text-[#7D7066]">本月發送失敗</div>
          <div data-testid="line-stat-failed" className="text-2xl font-bold text-red-700 mt-1">
            {stats.failed ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] p-3.5">
          <div className="text-xs text-[#7D7066]">員工帳號已略過</div>
          <div data-testid="line-stat-skipped" className="text-2xl font-bold text-[#8B5B43] mt-1">
            {stats.skipped_staff ?? 0}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#E5DDD4] bg-white p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#8E8075] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={logsSearch}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="搜尋預約編號、內容、人員名稱或 LINE ID"
            data-testid="line-logs-search-input"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DCD2C7] focus:outline-none focus:border-[#8B5B43]"
          />
        </div>

        <select
          value={logsDirectionFilter}
          onChange={(e) => onDirectionFilterChange(e.target.value)}
          data-testid="line-logs-direction-select"
          className="px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white text-[#3E332B]"
        >
          <option value="">全部方向</option>
          <option value="outbound">系統／後台送出</option>
          <option value="inbound">顧客傳入</option>
        </select>

        <select
          value={logsEventTypeFilter}
          onChange={(e) => onEventTypeFilterChange(e.target.value)}
          data-testid="line-logs-event-select"
          className="px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white text-[#3E332B]"
        >
          <option value="">全部事件類型</option>
          <option value="booking_confirm">預約確認通知</option>
          <option value="booking_reminder_1d">預約 24h 前提醒</option>
          <option value="booking_cancel">預約取消通知</option>
          <option value="self_first_checkin">半自助報到進門</option>
          <option value="self_payment_verified">半自助對帳通過</option>
          <option value="admin_reply">手動回覆</option>
          <option value="quick_reply">快捷回覆</option>
          <option value="auto_reply">關鍵字自動回覆</option>
          <option value="webhook_postback">顧客點選按鈕</option>
          <option value="manual_booking_card">重送預約卡片</option>
          <option value="template_test">範本測試傳送</option>
        </select>

        <select
          value={logsStatusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          data-testid="line-logs-status-select"
          className="px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white text-[#3E332B]"
        >
          <option value="">全部狀態</option>
          <option value="sent">已送出</option>
          <option value="delivered">已收到</option>
          <option value="failed">失敗</option>
          <option value="skipped_staff">員工帳號略過</option>
          <option value="skipped_disabled">總開關略過</option>
        </select>

        <button
          type="button"
          onClick={onRefreshLogs}
          className="px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-4 h-4 ${logsLoading ? 'animate-spin' : ''}`} />
          <span>重新整理</span>
        </button>

        <div className="w-full pt-2 mt-1 border-t border-[#F3ECE4] flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1 text-[#7D7066] font-semibold">
            <Calendar className="w-3.5 h-3.5 text-[#8B5B43]" />
            <span>日期區間：</span>
          </div>
          <input
            type="date"
            value={logsStartDate}
            onChange={(e) => onStartDateChange?.(e.target.value)}
            data-testid="line-logs-start-date"
            aria-label="開始日期"
            className="px-2.5 py-1.5 rounded-lg border border-[#DCD2C7] bg-white text-[#3E332B] text-xs"
          />
          <span className="text-[#8E8075]">～</span>
          <input
            type="date"
            value={logsEndDate}
            onChange={(e) => onEndDateChange?.(e.target.value)}
            data-testid="line-logs-end-date"
            aria-label="結束日期"
            className="px-2.5 py-1.5 rounded-lg border border-[#DCD2C7] bg-white text-[#3E332B] text-xs"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="line-logs-date-today"
              onClick={() => {
                const today = toTaipeiDateString(new Date());
                onDateRangeChange?.(today, today);
              }}
              className="px-2.5 py-1 rounded-lg border border-[#DCD2C7] bg-[#FDFBF7] text-[#5C493D] hover:bg-[#F7F1E8] font-medium"
            >
              今天
            </button>
            <button
              type="button"
              data-testid="line-logs-date-7d"
              onClick={() => {
                const today = toTaipeiDateString(new Date());
                onDateRangeChange?.(shiftYmdDays(today, -6), today);
              }}
              className="px-2.5 py-1 rounded-lg border border-[#DCD2C7] bg-[#FDFBF7] text-[#5C493D] hover:bg-[#F7F1E8] font-medium"
            >
              近 7 天
            </button>
            <button
              type="button"
              data-testid="line-logs-date-month"
              onClick={() => {
                const today = toTaipeiDateString(new Date());
                onDateRangeChange?.(`${today.slice(0, 7)}-01`, today);
              }}
              className="px-2.5 py-1 rounded-lg border border-[#DCD2C7] bg-[#FDFBF7] text-[#5C493D] hover:bg-[#F7F1E8] font-medium"
            >
              本月
            </button>
            {(logsStartDate || logsEndDate) && (
              <button
                type="button"
                data-testid="line-logs-date-clear"
                onClick={() => onDateRangeChange?.('', '')}
                className="px-2.5 py-1 rounded-lg border border-[#E5DDD4] text-[#7D7066] hover:bg-[#F7F1E8] font-medium"
              >
                清除
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#E5DDD4] bg-white overflow-hidden">
        {logsLoading ? (
          <div className="p-8 text-center text-sm text-[#8E8075]">載入發送紀錄中...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#8E8075]">查無符合條件的訊息紀錄</div>
        ) : (
          <div className="divide-y divide-[#EFE7DE]">
            {logs.map((log) => {
              const badge = STATUS_BADGE[log.status] || {
                label: log.status,
                cls: 'bg-gray-100 text-gray-700 border-gray-200'
              };
              const isExpanded = expandedLogId === log.id;
              const recipientName = log.user?.name || log.user?.line_display_name || log.line_user_id;
              const canOpenConv = Boolean(
                log.conversation_id ||
                (log.user_id && log.line_user_id && !String(log.line_user_id).startsWith('manual_'))
              );

              return (
                <div key={log.id} data-testid={`line-log-row-${log.id}`} className="p-3.5 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className={`text-[11px] px-2 py-0.5 rounded-full border font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {log.delivery_mode && (
                        <span className="text-[11px] px-2 py-0.5 rounded bg-[#F7F1E8] text-[#5C493D]">
                          {DELIVERY_MODE_LABEL[log.delivery_mode] || log.delivery_mode}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-[#3E332B]">
                        {getEventTypeLabel(log.event_type)}
                      </span>
                      <span className="text-xs text-[#7D7066] truncate max-w-[200px]">
                        對象：{recipientName}
                      </span>
                      {log.user_id && (
                        <Link
                          to={`/admin/members?userId=${log.user_id}`}
                          data-testid={`line-log-member-link-${log.id}`}
                          className="text-[11px] px-1.5 py-0.5 rounded border border-[#DCD2C7] bg-[#FDFBF7] text-[#5C493D] hover:bg-[#F7F1E8] inline-flex items-center gap-0.5 font-medium"
                        >
                          <span>會員詳情</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                      {log.booking_ref && (
                        <Link
                          to={`/admin/reservations?search=${encodeURIComponent(log.booking_ref)}`}
                          data-testid={`line-log-booking-link-${log.id}`}
                          className="text-xs px-1.5 py-0.5 rounded bg-[#EFE7DE] text-[#8B5B43] hover:underline font-mono font-semibold"
                        >
                          {log.booking_ref}
                        </Link>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-[#8E8075]">{formatTaipeiDateTime(log.created_at)}</span>
                      {canOpenConv && (
                        <button
                          type="button"
                          onClick={() => onOpenConversationFromLog?.(log)}
                          data-testid={`line-log-open-conv-${log.id}`}
                          className="px-2 py-1 text-xs rounded border border-[#DCD2C7] bg-[#FDFBF7] text-[#8B5B43] hover:bg-[#F7F1E8] inline-flex items-center gap-1 font-medium"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>開啟對話</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleExpand(log.id)}
                        data-testid={`line-log-expand-${log.id}`}
                        className="px-2 py-1 text-xs rounded border border-[#E5DDD4] text-[#5C493D] hover:bg-[#F7F1E8] inline-flex items-center gap-1"
                      >
                        <span>詳情</span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-[#F3ECE4] text-xs text-[#4E4239] space-y-2">
                      <div>標題：{log.title || '—'}</div>
                      <div className="whitespace-pre-wrap break-words">內容：{log.content || '—'}</div>
                      {log.staff_name && <div>操作人員：{log.staff_name}</div>}
                      {log.error_message && (
                        <div
                          data-testid={`line-log-error-${log.id}`}
                          className="p-2 rounded bg-red-50 border border-red-200 text-red-700 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex items-start gap-1.5 min-w-0 flex-1">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span className="break-all">{log.error_message}</span>
                          </div>
                          {canOpenConv && (
                            <button
                              type="button"
                              onClick={() => onOpenConversationFromLog?.(log)}
                              data-testid={`line-log-failed-goto-conv-${log.id}`}
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-red-700 text-white hover:bg-red-800 shrink-0"
                            >
                              前往對話處理
                            </button>
                          )}
                        </div>
                      )}
                      {Array.isArray(log.payload_summary_json?.bubbles) && log.payload_summary_json.bubbles.length > 0 && (
                        <LineMessageSnapshotViewer
                          log={log}
                          globalTheme={overview?.line_card_theme || null}
                          assets={assets}
                          mode="logs"
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#7D7066]">
          <span>
            共 {logsTotal} 筆紀錄，第 {logsPage} / {totalPages} 頁
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={logsPage <= 1}
              onClick={() => onPageChange(logsPage - 1)}
              className="px-3 py-1.5 rounded border border-[#DCD2C7] disabled:opacity-40"
            >
              上一頁
            </button>
            <button
              type="button"
              disabled={logsPage >= totalPages}
              onClick={() => onPageChange(logsPage + 1)}
              className="px-3 py-1.5 rounded border border-[#DCD2C7] disabled:opacity-40"
            >
              下一頁
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
