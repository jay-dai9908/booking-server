import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Save,
  RotateCcw,
  Send,
  BellRing,
  Sparkles
} from 'lucide-react';
import LineMessageStackPreview from './LineMessageStackPreview';
import CardStyleOverrideEditor from './CardStyleOverrideEditor';
import MultiBubbleListEditor, { sanitizeBubblesForSubmit } from './MultiBubbleListEditor';

const CATEGORY_TABS = [
  { id: 'all', label: '全部範本' },
  { id: 'booking', label: '一般預約' },
  { id: 'reminder', label: '24h 提醒' },
  { id: 'self_service', label: '半自助進場' },
  { id: 'shop', label: '商城與訂金' }
];

const SAMPLE_PREVIEW_VARS = {
  name: '王小明',
  booking_ref: 'BK-TEST-0001',
  order_ref: 'ORD-TEST-0001',
  date: '2026/12/25',
  time_range: '14:00-17:00',
  pax: '2',
  equipment_summary: '中板×1',
  total_amount: '900',
  cancelled_by: '門市人員取消',
  store_address: '台北市拼豆街 100 號 5 樓',
  store_hours_text: '週二～週日 12:00-21:00',
  open_at: '13:30',
  iron_text: '店員會在今天下午到店協助熨燙',
  amount_due: '900',
  deadline: '12/24（四）12:00',
  note_suffix: '（說明：金額少匯 100 元）',
  pass_restored_line: '\n\n先前扣除的計次不限時卡次數已退回您的帳戶。',
  until: '17:00',
  seat_step_line: '請對照「我的預約」座位圖入座。',
  items_summary: '拼豆材料包 x2',
  paid_amount: '500',
  balance_amount: '400',
  hours_reminder: '可於門市營業時間（週二～週日 12:00-21:00）內'
};

const FIELD_LIMITS = {
  tag_text: 40,
  title: 100,
  subtitle: 150,
  body_text: 1000,
  button_label: 20
};

export default function LineTemplatesTab({
  overview,
  templates,
  assets = [],
  globalCardTheme = null,
  staffRecipients,
  canSettings,
  savingReminderKey,
  onToggleReminder,
  onSaveTemplate,
  onResetTemplate,
  onTestTemplate
}) {
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [expandedKey, setExpandedKey] = useState('booking_confirmed');
  const [drafts, setDrafts] = useState({});
  const [selectedStaffByKey, setSelectedStaffByKey] = useState({});
  const [busyKey, setBusyKey] = useState('');
  const [feedbackByKey, setFeedbackByKey] = useState({});
  const activeFieldRef = useRef({ key: '', field: 'body_text', el: null });

  useEffect(() => {
    const nextDrafts = {};
    for (const t of templates || []) {
      nextDrafts[t.template_key] = {
        is_enabled: Boolean(t.is_enabled),
        tag_text: t.tag_text || t.defaults?.tag_text || '',
        title: t.title || t.defaults?.title || '',
        subtitle: t.subtitle || t.defaults?.subtitle || '',
        body_text: t.body_text || t.defaults?.body_text || '',
        button_label: t.button_label || t.defaults?.button_label || '',
        hero_asset_id: t.hero_asset_id ? String(t.hero_asset_id) : '',
        style_json: t.style_json || null,
        extra_bubbles_json: Array.isArray(t.extra_bubbles_json) ? t.extra_bubbles_json : [],
        quick_replies_json: Array.isArray(t.quick_replies_json) ? t.quick_replies_json : []
      };
    }
    setDrafts(nextDrafts);
  }, [templates]);

  useEffect(() => {
    if (!staffRecipients?.length) return;
    setSelectedStaffByKey((prev) => {
      const next = { ...prev };
      for (const t of templates || []) {
        if (!next[t.template_key]) {
          next[t.template_key] = String(staffRecipients[0].id);
        }
      }
      return next;
    });
  }, [staffRecipients, templates]);

  const updateDraftField = (key, field, value) => {
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: value
      }
    }));
  };

  const handleInsertVariable = (templateKey, varKey) => {
    const token = `{{${varKey}}}`;
    const active = activeFieldRef.current;
    const targetField =
      active.key === templateKey && active.field && active.field !== 'is_enabled'
        ? active.field
        : 'body_text';

    const currentVal = String(drafts[templateKey]?.[targetField] || '');
    const el = active.key === templateKey && active.field === targetField ? active.el : null;
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : currentVal.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : currentVal.length;
    const nextVal = `${currentVal.slice(0, start)}${token}${currentVal.slice(end)}`;
    const maxLen = FIELD_LIMITS[targetField] || 1000;

    if (nextVal.length > maxLen) {
      setFeedbackByKey((p) => ({
        ...p,
        [templateKey]: { type: 'error', text: `欄位已達 ${maxLen} 字上限，無法插入 ${token}` }
      }));
      return;
    }

    updateDraftField(templateKey, targetField, nextVal);
    if (el) {
      requestAnimationFrame(() => {
        el.focus();
        const pos = start + token.length;
        try {
          el.setSelectionRange(pos, pos);
        } catch {
          // ignore selection error on detached input
        }
      });
    }
  };

  const buildTemplatePayload = (draft) => ({
    is_enabled: Boolean(draft.is_enabled),
    tag_text: draft.tag_text ?? '',
    title: draft.title ?? '',
    subtitle: draft.subtitle ?? '',
    body_text: draft.body_text ?? '',
    button_label: draft.button_label ?? '',
    hero_asset_id: draft.hero_asset_id ? Number(draft.hero_asset_id) : null,
    style_json: draft.style_json || null,
    extra_bubbles_json: sanitizeBubblesForSubmit(draft.extra_bubbles_json || []),
    quick_replies_json: Array.isArray(draft.quick_replies_json) ? draft.quick_replies_json : []
  });

  const handleSave = async (templateKey) => {
    const draft = drafts[templateKey];
    if (!draft) return;
    setBusyKey(`save:${templateKey}`);
    setFeedbackByKey((p) => ({ ...p, [templateKey]: null }));
    try {
      await onSaveTemplate(templateKey, buildTemplatePayload(draft));
      setFeedbackByKey((p) => ({
        ...p,
        [templateKey]: { type: 'success', text: '範本已儲存並即時套用' }
      }));
    } catch (err) {
      setFeedbackByKey((p) => ({
        ...p,
        [templateKey]: { type: 'error', text: err?.response?.data?.error || '儲存範本失敗' }
      }));
    } finally {
      setBusyKey('');
    }
  };

  const handleReset = async (templateKey) => {
    setBusyKey(`reset:${templateKey}`);
    setFeedbackByKey((p) => ({ ...p, [templateKey]: null }));
    try {
      await onResetTemplate(templateKey);
      setFeedbackByKey((p) => ({
        ...p,
        [templateKey]: { type: 'success', text: '已恢復為系統預設文案（保留目前啟用開關）' }
      }));
    } catch (err) {
      setFeedbackByKey((p) => ({
        ...p,
        [templateKey]: { type: 'error', text: err?.response?.data?.error || '重設範本失敗' }
      }));
    } finally {
      setBusyKey('');
    }
  };

  const handleTest = async (templateKey) => {
    const userId = Number(selectedStaffByKey[templateKey]);
    if (!userId) {
      setFeedbackByKey((p) => ({
        ...p,
        [templateKey]: { type: 'error', text: '請先選擇已綁定 LINE 的員工／測試帳號' }
      }));
      return;
    }
    setBusyKey(`test:${templateKey}`);
    setFeedbackByKey((p) => ({ ...p, [templateKey]: null }));
    try {
      await onTestTemplate(templateKey, userId, drafts[templateKey] ? buildTemplatePayload(drafts[templateKey]) : null);
      setFeedbackByKey((p) => ({
        ...p,
        [templateKey]: { type: 'success', text: '已傳送測試卡片至選定員工 LINE' }
      }));
    } catch (err) {
      setFeedbackByKey((p) => ({
        ...p,
        [templateKey]: { type: 'error', text: err?.response?.data?.error || '測試傳送失敗' }
      }));
    } finally {
      setBusyKey('');
    }
  };

  const filteredTemplates = (templates || []).filter((t) => {
    if (categoryFilter === 'all') return true;
    return t.category === categoryFilter;
  });

  const upcomingRegular = overview?.upcoming_reminder_counts?.regular ?? 0;
  const upcomingSelf = overview?.upcoming_reminder_counts?.self ?? 0;

  return (
    <div role="tabpanel" data-testid="line-panel-templates" className="space-y-5">
      {/* 24h Rolling Reminder Settings Card */}
      <div className="rounded-2xl border border-[#E5DDD4] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#3E332B] flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#8B5B43]" />
              <span>預約開始前 24 小時自動提醒（滾動排程）</span>
            </h2>
            <p className="text-xs text-[#7D7066] mt-1">
              系統每 5 分鐘掃描一次未來 24 小時內開始的預約並自動發送一次提醒；若預約建立或完成對帳時距離開場已不足 24 小時，系統將立即補發一次（不會重複傳送）。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[#EFE7DE] bg-[#FDFBF7] cursor-pointer">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#3E332B]">一般日預約 24h 前自動提醒</div>
              <div className="text-xs text-[#7D7066]">
                目前未來 24 小時內待提醒：<strong className="text-[#3E332B]">{upcomingRegular}</strong> 筆
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(overview?.line_auto_reminder_regular)}
              disabled={!canSettings || savingReminderKey === 'regular'}
              onChange={(e) => onToggleReminder('regular', e.target.checked)}
              data-testid="line-toggle-reminder-regular"
              className="mt-1 h-4 w-4 accent-[#8B5B43]"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[#EFE7DE] bg-[#FDFBF7] cursor-pointer">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#3E332B]">半自助日預約 24h 前自動提醒</div>
              <div className="text-xs text-[#7D7066]">
                僅針對已對帳或當天現金結帳有效預約，目前待提醒：<strong className="text-[#3E332B]">{upcomingSelf}</strong> 筆
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(overview?.line_auto_reminder_self)}
              disabled={!canSettings || savingReminderKey === 'self'}
              onChange={(e) => onToggleReminder('self', e.target.checked)}
              data-testid="line-toggle-reminder-self"
              className="mt-1 h-4 w-4 accent-[#8B5B43]"
            />
          </label>
        </div>
      </div>

      {/* Category Filter + 12 Templates Accordion */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_TABS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                  categoryFilter === cat.id
                    ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                    : 'bg-white text-[#5C493D] border-[#DCD2C7] hover:bg-[#F7F1E8]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="text-xs text-[#7D7066]">共 {filteredTemplates.length} 組通知範本</div>
        </div>

        <div className="space-y-3">
          {filteredTemplates.map((tpl) => {
            const key = tpl.template_key;
            const isOpen = expandedKey === key;
            const draft = drafts[key] || {};
            const fb = feedbackByKey[key];
            const isBusy = busyKey.endsWith(`:${key}`);

            return (
              <div
                key={key}
                data-testid={`line-template-accordion-${key}`}
                className="rounded-2xl border border-[#E5DDD4] bg-white overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedKey(isOpen ? '' : key)}
                  data-testid={`line-template-toggle-open-${key}`}
                  className="w-full px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-[#FDFBF7]"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border ${
                        draft.is_enabled
                          ? 'bg-[#E6F4EA] text-[#085E2B] border-[#B7DFC5]'
                          : 'bg-gray-100 text-gray-600 border-gray-200'
                      }`}
                    >
                      {draft.is_enabled ? '啟用中' : '已停用'}
                    </span>
                    <span className="text-sm font-bold text-[#3E332B]">{tpl.name}</span>
                    <span className="text-xs text-[#8E8075] font-mono">{key}</span>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[#7D7066]">
                    <span className="hidden sm:inline truncate max-w-[260px]">{tpl.description}</span>
                    {isOpen ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="p-4 pt-3 border-t border-[#EFE7DE] bg-[#FDFBF7] grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE7DE]">
                        <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#3E332B] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(draft.is_enabled)}
                            disabled={!canSettings}
                            onChange={(e) => updateDraftField(key, 'is_enabled', e.target.checked)}
                            data-testid={`line-tpl-enabled-${key}`}
                            className="h-4 w-4 accent-[#8B5B43]"
                          />
                          <span>啟用此通知範本</span>
                        </label>
                        {tpl.global_switch && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-[#EFE7DE] text-[#5C493D]">
                            同步全店開關：{tpl.global_switch}
                          </span>
                        )}
                      </div>

                      {fb && (
                        <div
                          data-testid={`line-tpl-feedback-${key}`}
                          className={`rounded-lg px-3 py-2 text-xs border ${
                            fb.type === 'error'
                              ? 'bg-red-50 border-red-200 text-red-700'
                              : 'bg-[#E6F4EA] border-[#B7DFC5] text-[#085E2B]'
                          }`}
                        >
                          {fb.text}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#5C493D] mb-1">
                            上方標籤（{String(draft.tag_text || '').length}/40）
                          </label>
                          <input
                            type="text"
                            maxLength={40}
                            disabled={!canSettings}
                            value={draft.tag_text || ''}
                            onFocus={(e) => {
                              activeFieldRef.current = { key, field: 'tag_text', el: e.target };
                            }}
                            onChange={(e) => updateDraftField(key, 'tag_text', e.target.value)}
                            data-testid={`line-tpl-tag-${key}`}
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#5C493D] mb-1">
                            主標題（{String(draft.title || '').length}/100）
                          </label>
                          <input
                            type="text"
                            maxLength={100}
                            disabled={!canSettings}
                            value={draft.title || ''}
                            onFocus={(e) => {
                              activeFieldRef.current = { key, field: 'title', el: e.target };
                            }}
                            onChange={(e) => updateDraftField(key, 'title', e.target.value)}
                            data-testid={`line-tpl-title-${key}`}
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#5C493D] mb-1">
                          副標題／摘要（{String(draft.subtitle || '').length}/150）
                        </label>
                        <input
                          type="text"
                          maxLength={150}
                          disabled={!canSettings}
                          value={draft.subtitle || ''}
                          onFocus={(e) => {
                            activeFieldRef.current = { key, field: 'subtitle', el: e.target };
                          }}
                          onChange={(e) => updateDraftField(key, 'subtitle', e.target.value)}
                          data-testid={`line-tpl-subtitle-${key}`}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#5C493D] mb-1">
                          卡片內文（{String(draft.body_text || '').length}/1000）
                        </label>
                        <textarea
                          rows={4}
                          maxLength={1000}
                          disabled={!canSettings}
                          value={draft.body_text || ''}
                          onFocus={(e) => {
                            activeFieldRef.current = { key, field: 'body_text', el: e.target };
                          }}
                          onChange={(e) => updateDraftField(key, 'body_text', e.target.value)}
                          data-testid={`line-tpl-body-${key}`}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#5C493D] mb-1">
                            按鈕文字（{String(draft.button_label || '').length}/20）
                          </label>
                          <input
                            type="text"
                            maxLength={20}
                            disabled={!canSettings}
                            value={draft.button_label || ''}
                            onFocus={(e) => {
                              activeFieldRef.current = { key, field: 'button_label', el: e.target };
                            }}
                            onChange={(e) => updateDraftField(key, 'button_label', e.target.value)}
                            data-testid={`line-tpl-button-${key}`}
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#5C493D] mb-1">
                            主卡片頂部封面圖（選填）
                          </label>
                          <select
                            disabled={!canSettings}
                            value={draft.hero_asset_id || ''}
                            onChange={(e) => updateDraftField(key, 'hero_asset_id', e.target.value)}
                            data-testid={`line-tpl-hero-${key}`}
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                          >
                            <option value="">不附帶封面圖片</option>
                            {(assets || []).map((a) => (
                              <option key={a.id} value={String(a.id)}>
                                #{a.id} {a.title}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {Array.isArray(tpl.variables) && tpl.variables.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-[#5C493D] flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5 text-[#8B5B43]" />
                            <span>點擊插入變數（將插入目前焦點欄位或卡片內文）：</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {tpl.variables.map((v) => (
                              <button
                                key={v.key}
                                type="button"
                                disabled={!canSettings}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleInsertVariable(key, v.key)}
                                data-testid={`line-var-chip-${key}-${v.key}`}
                                className="px-2.5 py-1 text-xs rounded-full border border-[#DCD2C7] bg-white text-[#5C493D] hover:bg-[#EFE7DE] disabled:opacity-50"
                              >
                                {v.label} <span className="font-mono text-[#8B5B43]">{`{{${v.key}}}`}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Single-card theme override */}
                      <CardStyleOverrideEditor
                        value={draft.style_json || null}
                        globalTheme={globalCardTheme}
                        disabled={!canSettings}
                        testIdPrefix={`line-tpl-style-${key}`}
                        onChange={(nextStyle) => updateDraftField(key, 'style_json', nextStyle)}
                      />

                      {/* Extra bubbles (<= 4) + Quick Replies (<= 13) */}
                      <div className="pt-2 border-t border-[#EFE7DE]">
                        <MultiBubbleListEditor
                          title={`同次推播夾帶附加氣泡（合計 ${1 + (draft.extra_bubbles_json?.length || 0)} / 5 氣泡）`}
                          bubbles={draft.extra_bubbles_json || []}
                          onChangeBubbles={(nextBubbles) => updateDraftField(key, 'extra_bubbles_json', nextBubbles)}
                          quickReplies={draft.quick_replies_json || []}
                          onChangeQuickReplies={(nextQr) => updateDraftField(key, 'quick_replies_json', nextQr)}
                          showQuickReplies
                          allowedTypes={['text', 'image', 'location', 'sticker']}
                          maxBubbles={4}
                          minBubbles={0}
                          assets={assets}
                          globalTheme={globalCardTheme}
                          varChips={tpl.variables || []}
                          disabled={!canSettings}
                          addButtonTestIdPrefix={`line-tpl-add-extra-${key}`}
                          itemTestIdPrefix={`line-tpl-extra-${key}`}
                        />
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={!canSettings || isBusy}
                            onClick={() => handleSave(key)}
                            data-testid={`line-tpl-save-${key}`}
                            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#8B5B43] text-white hover:bg-[#744A35] disabled:opacity-50 inline-flex items-center gap-1.5"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>儲存範本</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canSettings || isBusy}
                            onClick={() => handleReset(key)}
                            data-testid={`line-tpl-reset-${key}`}
                            className="px-3 py-2 text-xs font-semibold rounded-lg border border-[#DCD2C7] bg-white text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-50 inline-flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>恢復預設</span>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={selectedStaffByKey[key] || ''}
                            onChange={(e) =>
                              setSelectedStaffByKey((p) => ({ ...p, [key]: e.target.value }))
                            }
                            disabled={!canSettings || !staffRecipients?.length}
                            data-testid={`line-tpl-test-staff-${key}`}
                            className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white max-w-[180px]"
                          >
                            {!staffRecipients?.length ? (
                              <option value="">尚無已綁定 LINE 員工帳號</option>
                            ) : (
                              staffRecipients.map((s) => (
                                <option key={s.id} value={String(s.id)}>
                                  {s.name || s.line_display_name}（{s.phone || '已綁定'}）
                                </option>
                              ))
                            )}
                          </select>
                          <button
                            type="button"
                            disabled={!canSettings || isBusy || !staffRecipients?.length}
                            onClick={() => handleTest(key)}
                            data-testid={`line-tpl-test-${key}`}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#085E2B] text-[#085E2B] bg-white hover:bg-[#E6F4EA] disabled:opacity-50 inline-flex items-center gap-1"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>測試傳送</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-5">
                      <LineMessageStackPreview
                        testId={`line-tpl-preview-${key}`}
                        headerLabel="通知範本 1:1 聊天室預覽"
                        bubbles={[
                          {
                            type: 'flex',
                            tag_text: draft.tag_text,
                            title: draft.title,
                            subtitle: draft.subtitle,
                            body_text: draft.body_text,
                            button_label: draft.button_label,
                            hero_asset_id: draft.hero_asset_id || null,
                            heroPreviewUrl: !draft.hero_asset_id ? tpl.hero_asset_preview_url : undefined,
                            style: draft.style_json || null,
                            sampleRows: null
                          },
                          ...(Array.isArray(draft.extra_bubbles_json) ? draft.extra_bubbles_json : [])
                        ]}
                        quickReplies={draft.quick_replies_json || []}
                        assets={assets}
                        globalTheme={globalCardTheme}
                        sampleVars={SAMPLE_PREVIEW_VARS}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
