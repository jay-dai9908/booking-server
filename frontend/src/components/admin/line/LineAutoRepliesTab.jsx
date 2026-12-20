import React, { useState, useMemo } from 'react';
import {
  Bot,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  Sparkles,
  MapPin,
  Image as ImageIcon,
  MessageSquare,
  LayoutGrid,
  Smile,
  Check,
  X,
  AlertTriangle,
  ExternalLink
} from 'lucide-react';

const VAR_CHIPS = [
  { key: 'name', label: '顧客稱呼', token: '{{name}}' },
  { key: 'store_hours', label: '營業時間', token: '{{store_hours}}' },
  { key: 'store_address', label: '門市地址', token: '{{store_address}}' },
  { key: 'store_phone', label: '門市電話', token: '{{store_phone}}' },
  { key: 'booking_url', label: '預約頁連結', token: '{{booking_url}}' },
  { key: 'history_url', label: '我的預約', token: '{{history_url}}' },
  { key: 'guide_url', label: '進店指南', token: '{{guide_url}}' }
];

const BUILTIN_POSTBACK_CHOICES = [
  { data: 'sg:my_bookings', label: '查詢我的預約' },
  { data: 'sg:today_info', label: '今日價目與營業' },
  { data: 'sg:self_guide', label: '半自助日說明' },
  { data: 'sg:location', label: '門市位置與交通' },
  { data: 'sg:handoff', label: '轉接真人店員' }
];

const TRIGGER_GROUPS = [
  { type: 'follow', title: '加入好友迎賓', desc: '顧客加入或解除封鎖官方帳號時免費回覆（建議設定 1 則啟用）' },
  { type: 'keyword', title: '關鍵字規則', desc: '完全符合（exact）優先於包含比對（contains），同模式依優先序數字由小到大比對' },
  { type: 'postback', title: 'Postback 規則', desc: '按鈕使用 sg:rule:<自訂鍵> 時直接免費觸發對應規則' }
];

const BUBBLE_TYPE_META = [
  { type: 'text', label: '文字氣泡', icon: MessageSquare },
  { type: 'flex', label: '互動 Flex 卡', icon: LayoutGrid },
  { type: 'image', label: '素材圖片', icon: ImageIcon },
  { type: 'location', label: '地圖位置', icon: MapPin },
  { type: 'sticker', label: '官方貼圖', icon: Smile }
];

function createEmptyBubble(type = 'text') {
  if (type === 'image') return { type: 'image', asset_id: '' };
  if (type === 'flex') {
    return {
      type: 'flex',
      title: '',
      subtitle: '',
      tag_text: '',
      body_text: '',
      hero_asset_id: '',
      info_rows: [],
      buttons: [{ type: 'uri', label: '立即線上預約', uri: '{{booking_url}}' }]
    };
  }
  if (type === 'location') {
    return { type: 'location', title: '拾光製所門市位置', address: '', latitude: '', longitude: '' };
  }
  if (type === 'sticker') {
    return { type: 'sticker', packageId: '11537', stickerId: '52002734' };
  }
  return { type: 'text', text: '' };
}

function createEmptyRuleForm() {
  return {
    id: null,
    name: '',
    trigger_type: 'keyword',
    keywordsInput: '',
    keywords: [],
    match_mode: 'contains',
    postback_key: '',
    priority: 100,
    is_active: true,
    mark_unread: false,
    bubbles: [createEmptyBubble('text')],
    quick_replies: []
  };
}

function hydrateFormFromRule(rule) {
  const rawBubbles = Array.isArray(rule?.bubbles_json) && rule.bubbles_json.length > 0
    ? rule.bubbles_json
    : [createEmptyBubble('text')];
  const rawQr = Array.isArray(rule?.quick_replies_json) ? rule.quick_replies_json : [];

  return {
    id: rule.id,
    name: rule.name || '',
    trigger_type: rule.trigger_type || 'keyword',
    keywordsInput: '',
    keywords: Array.isArray(rule.keywords) ? rule.keywords : [],
    match_mode: rule.match_mode === 'exact' ? 'exact' : 'contains',
    postback_key: rule.postback_key || '',
    priority: Number(rule.priority ?? 100),
    is_active: rule.is_active !== false,
    mark_unread: Boolean(rule.mark_unread),
    bubbles: rawBubbles.map((b) => {
      if (b.type === 'flex') {
        return {
          type: 'flex',
          title: b.title || '',
          subtitle: b.subtitle || '',
          tag_text: b.tag_text || '',
          body_text: b.body_text || '',
          hero_asset_id: b.hero_asset_id ? String(b.hero_asset_id) : '',
          info_rows: Array.isArray(b.info_rows) ? b.info_rows.map((r) => ({ ...r })) : [],
          buttons: Array.isArray(b.buttons) ? b.buttons.map((btn) => ({ ...btn })) : []
        };
      }
      if (b.type === 'image') {
        return { type: 'image', asset_id: b.asset_id ? String(b.asset_id) : '' };
      }
      if (b.type === 'location') {
        return {
          type: 'location',
          title: b.title || '',
          address: b.address || '',
          latitude: b.latitude != null ? String(b.latitude) : '',
          longitude: b.longitude != null ? String(b.longitude) : ''
        };
      }
      if (b.type === 'sticker') {
        return {
          type: 'sticker',
          packageId: String(b.packageId || '11537'),
          stickerId: String(b.stickerId || '52002734')
        };
      }
      return { type: 'text', text: b.text || '' };
    }),
    quick_replies: rawQr.map((qr) => ({ ...qr }))
  };
}

function renderSamplePreviewText(raw) {
  return String(raw || '')
    .replaceAll('{{name}}', '王小明')
    .replaceAll('{{store_hours}}', '平日 10:00-21:00｜假日 09:00-21:00')
    .replaceAll('{{store_address}}', '台北市門市地址（示範）')
    .replaceAll('{{store_phone}}', '02-0000-0000')
    .replaceAll('{{booking_url}}', '/booking')
    .replaceAll('{{history_url}}', '/history')
    .replaceAll('{{guide_url}}', '/guide/self-service');
}

function BubblePreviewRenderer({ bubble, assetsMap }) {
  if (!bubble || !bubble.type) return null;

  if (bubble.type === 'text') {
    return (
      <div className="bg-white rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs text-[#2B221B] shadow-sm whitespace-pre-wrap break-words max-w-[280px]">
        {renderSamplePreviewText(bubble.text) || '（尚未輸入文字內容）'}
      </div>
    );
  }

  if (bubble.type === 'image') {
    const asset = bubble.asset_id ? assetsMap.get(Number(bubble.asset_id)) : null;
    return (
      <div className="bg-white rounded-2xl overflow-hidden shadow-sm max-w-[240px] border border-[#E5DDD4]">
        {asset?.preview_url ? (
          <img src={asset.preview_url} alt={asset.title} className="w-full max-h-40 object-cover" />
        ) : (
          <div className="p-4 text-xs text-[#8E8075] text-center">尚未選擇素材圖片</div>
        )}
      </div>
    );
  }

  if (bubble.type === 'location') {
    return (
      <div className="bg-white rounded-2xl p-3 shadow-sm max-w-[260px] border border-[#E5DDD4] space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#3E332B]">
          <MapPin className="w-3.5 h-3.5 text-[#8B5B43]" />
          <span className="break-words">{bubble.title || '拾光製所門市位置'}</span>
        </div>
        <div className="text-[11px] text-[#7D7066] break-words">
          {bubble.address || '（使用全店地址與經緯度座標）'}
        </div>
      </div>
    );
  }

  if (bubble.type === 'sticker') {
    return (
      <div className="bg-white/90 rounded-2xl px-3 py-2 shadow-sm max-w-[200px] border border-[#E5DDD4] text-[11px] text-[#5C493D]">
        LINE 貼圖（pkg {bubble.packageId || '-'} / id {bubble.stickerId || '-'}）
      </div>
    );
  }

  if (bubble.type === 'flex') {
    const hero = bubble.hero_asset_id ? assetsMap.get(Number(bubble.hero_asset_id)) : null;
    const rows = Array.isArray(bubble.info_rows) ? bubble.info_rows.filter((r) => r.label || r.value) : [];
    const btns = Array.isArray(bubble.buttons) ? bubble.buttons.filter((b) => b.label) : [];
    return (
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden max-w-[290px] border border-[#E5DDD4]">
        <div className="bg-[#8B5B43] px-3.5 py-2.5 text-white space-y-0.5">
          <div className="flex items-center justify-between gap-2 text-[10px] text-[#FAF7F2]/90">
            <span className="font-bold">拾光製所 SHIGUANG STUDIO</span>
            {bubble.tag_text && <span className="font-bold truncate">{bubble.tag_text}</span>}
          </div>
          <div className="text-sm font-bold break-words">{renderSamplePreviewText(bubble.title) || '（卡片主標題）'}</div>
          {bubble.subtitle && (
            <div className="text-[11px] text-[#E8DEC8] break-words">{renderSamplePreviewText(bubble.subtitle)}</div>
          )}
        </div>
        {hero?.preview_url && (
          <img src={hero.preview_url} alt={hero.title} className="w-full h-28 object-cover border-b border-[#EFE7DE]" />
        )}
        <div className="p-3 bg-[#FAF7F2] space-y-2">
          {bubble.body_text && (
            <div className="text-[11px] text-[#3E332B] whitespace-pre-wrap break-words leading-relaxed">
              {renderSamplePreviewText(bubble.body_text)}
            </div>
          )}
          {rows.length > 0 && (
            <div className="bg-white rounded-xl p-2.5 border border-[#E8DEC8] space-y-1 text-[11px]">
              {rows.map((r, i) => (
                <div key={i} className="flex items-start justify-between gap-2">
                  <span className="text-[#8C8279] shrink-0">{r.label}</span>
                  <span className="text-[#3E332B] font-semibold text-right break-words">
                    {renderSamplePreviewText(r.value)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {btns.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {btns.map((btn, bi) => (
                <div
                  key={bi}
                  className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold text-center flex items-center justify-center gap-1 ${
                    bi === 0 ? 'bg-[#8B5B43] text-white' : 'bg-[#EFE6DC] text-[#5C493D]'
                  }`}
                >
                  <span className="truncate">{btn.label}</span>
                  {btn.type === 'uri' && <ExternalLink className="w-3 h-3 shrink-0" />}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}

export default function LineAutoRepliesTab({
  apiClient,
  canSettings,
  overview,
  autoReplies,
  assets,
  onRefreshAutoReplies,
  onRefreshOverview
}) {
  const [form, setForm] = useState(createEmptyRuleForm);
  const [showEditor, setShowEditor] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Simulation bar state
  const [simMode, setSimMode] = useState('message');
  const [simInput, setSimInput] = useState('');
  const [simPostback, setSimPostback] = useState('sg:today_info');
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState(null);

  // Store coordinates form state
  const [latInput, setLatInput] = useState(() =>
    overview?.store_latitude != null ? String(overview.store_latitude) : ''
  );
  const [lngInput, setLngInput] = useState(() =>
    overview?.store_longitude != null ? String(overview.store_longitude) : ''
  );
  const [coordsSaving, setCoordsSaving] = useState(false);
  const [coordsFeedback, setCoordsFeedback] = useState(null);

  React.useEffect(() => {
    setLatInput(overview?.store_latitude != null ? String(overview.store_latitude) : '');
    setLngInput(overview?.store_longitude != null ? String(overview.store_longitude) : '');
  }, [overview?.store_latitude, overview?.store_longitude]);

  const assetsMap = useMemo(() => new Map((assets || []).map((a) => [Number(a.id), a])), [assets]);
  const activeCount = useMemo(
    () => (autoReplies || []).filter((r) => r.is_active !== false).length,
    [autoReplies]
  );

  const openNewEditor = () => {
    setForm(createEmptyRuleForm());
    setShowEditor(true);
    setFeedback(null);
  };

  const openEditEditor = (rule) => {
    setForm(hydrateFormFromRule(rule));
    setShowEditor(true);
    setFeedback(null);
  };

  const handleSeedDefaults = async () => {
    if (!canSettings) return;
    setSeeding(true);
    setFeedback(null);
    try {
      const res = await apiClient.post('/line/admin/auto-replies/seed-defaults');
      const created = res.data?.created_count ?? 0;
      const skipped = res.data?.skipped_count ?? 0;
      await Promise.all([onRefreshAutoReplies(), onRefreshOverview()]);
      setFeedback({
        type: 'success',
        text: `已匯入 ${created} 組預設規則${skipped > 0 ? `（略過 ${skipped} 組既有同名規則）` : ''}`
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.error || '匯入預設規則失敗' });
    } finally {
      setSeeding(false);
    }
  };

  const handleSimulate = async () => {
    setSimLoading(true);
    setSimResult(null);
    try {
      const payload =
        simMode === 'follow'
          ? { event_type: 'follow' }
          : simMode === 'postback'
            ? { event_type: 'postback', postback_data: simPostback }
            : { event_type: 'message', text: simInput.trim() };
      const res = await apiClient.post('/line/admin/auto-replies/simulate', payload);
      setSimResult(res.data);
    } catch (err) {
      setSimResult({
        matched: false,
        error: err?.response?.data?.error || '模擬測試失敗'
      });
    } finally {
      setSimLoading(false);
    }
  };

  const handleSaveCoords = async () => {
    if (!canSettings) return;
    setCoordsSaving(true);
    setCoordsFeedback(null);
    try {
      await apiClient.put('/daily-settings/global', {
        store_latitude: latInput.trim() === '' ? null : latInput.trim(),
        store_longitude: lngInput.trim() === '' ? null : lngInput.trim()
      });
      setCoordsFeedback({ type: 'success', text: '門市座標已更新' });
      await onRefreshOverview();
    } catch (err) {
      setCoordsFeedback({ type: 'error', text: err?.response?.data?.error || '儲存座標失敗' });
    } finally {
      setCoordsSaving(false);
    }
  };

  const commitKeywordTokens = () => {
    const raw = form.keywordsInput.trim();
    if (!raw) return;
    const parts = raw.split(/[,，\n\r]+/).map((s) => s.trim()).filter(Boolean);
    setForm((prev) => {
      const next = [...prev.keywords];
      const lowerSet = new Set(next.map((k) => k.toLowerCase()));
      for (const p of parts) {
        if (!lowerSet.has(p.toLowerCase())) {
          next.push(p);
          lowerSet.add(p.toLowerCase());
        }
      }
      return { ...prev, keywords: next, keywordsInput: '' };
    });
  };

  const handleRemoveKeyword = (idx) => {
    setForm((prev) => ({
      ...prev,
      keywords: prev.keywords.filter((_, i) => i !== idx)
    }));
  };

  const handleAddBubble = (type) => {
    setForm((prev) => {
      if (prev.bubbles.length >= 5) return prev;
      return { ...prev, bubbles: [...prev.bubbles, createEmptyBubble(type)] };
    });
  };

  const handleMoveBubble = (idx, dir) => {
    setForm((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.bubbles.length) return prev;
      const next = [...prev.bubbles];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, bubbles: next };
    });
  };

  const handleRemoveBubble = (idx) => {
    setForm((prev) => {
      if (prev.bubbles.length <= 1) return prev;
      return { ...prev, bubbles: prev.bubbles.filter((_, i) => i !== idx) };
    });
  };

  const handleUpdateBubble = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      bubbles: prev.bubbles.map((b, i) => (i === idx ? { ...b, ...patch } : b))
    }));
  };

  const handleInsertVar = (bubbleIdx, token) => {
    setForm((prev) => ({
      ...prev,
      bubbles: prev.bubbles.map((b, i) => (i === bubbleIdx ? { ...b, text: `${b.text || ''}${token}` } : b))
    }));
  };

  const handleSaveRule = async () => {
    if (!canSettings) return;
    setSaving(true);
    setFeedback(null);

    const pendingKeywords = form.keywordsInput
      .split(/[,，\n\r]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const mergedKeywords = [...form.keywords];
    for (const pk of pendingKeywords) {
      if (!mergedKeywords.some((k) => k.toLowerCase() === pk.toLowerCase())) {
        mergedKeywords.push(pk);
      }
    }

    const payload = {
      name: form.name.trim(),
      trigger_type: form.trigger_type,
      keywords: form.trigger_type === 'keyword' ? mergedKeywords : [],
      match_mode: form.match_mode,
      postback_key: form.trigger_type === 'postback' ? form.postback_key.trim() : null,
      priority: Number(form.priority || 100),
      is_active: form.is_active,
      mark_unread: form.mark_unread,
      bubbles_json: form.bubbles.map((b) => {
        if (b.type === 'image') {
          return { type: 'image', asset_id: Number(b.asset_id) || 0 };
        }
        if (b.type === 'flex') {
          return {
            type: 'flex',
            title: b.title,
            subtitle: b.subtitle,
            tag_text: b.tag_text,
            body_text: b.body_text,
            hero_asset_id: b.hero_asset_id ? Number(b.hero_asset_id) : null,
            info_rows: b.info_rows || [],
            buttons: b.buttons || []
          };
        }
        if (b.type === 'location') {
          return {
            type: 'location',
            title: b.title,
            address: b.address,
            latitude: b.latitude === '' ? null : Number(b.latitude),
            longitude: b.longitude === '' ? null : Number(b.longitude)
          };
        }
        return b;
      }),
      quick_replies_json: form.quick_replies.length > 0 ? form.quick_replies : null
    };

    try {
      let msg = '自動回覆規則已建立';
      if (form.id) {
        await apiClient.put(`/line/admin/auto-replies/${form.id}`, payload);
        msg = '自動回覆規則已更新';
      } else {
        await apiClient.post('/line/admin/auto-replies', payload);
      }
      setShowEditor(false);
      await Promise.all([onRefreshAutoReplies(), onRefreshOverview()]);
      setFeedback({ type: 'success', text: msg });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.error || '儲存規則失敗' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (rule) => {
    if (!canSettings) return;
    try {
      await apiClient.put(`/line/admin/auto-replies/${rule.id}`, {
        is_active: !(rule.is_active !== false)
      });
      await Promise.all([onRefreshAutoReplies(), onRefreshOverview()]);
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.error || '切換啟停狀態失敗' });
    }
  };

  const handleDeleteRule = async (rule) => {
    if (!canSettings) return;
    try {
      await apiClient.delete(`/line/admin/auto-replies/${rule.id}`);
      if (form.id === rule.id) {
        setShowEditor(false);
        setForm(createEmptyRuleForm());
      }
      await Promise.all([onRefreshAutoReplies(), onRefreshOverview()]);
      setFeedback({ type: 'success', text: `已刪除規則「${rule.name}」` });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.error || '刪除規則失敗' });
    }
  };

  return (
    <div role="tabpanel" data-testid="line-panel-auto-replies" className="space-y-4">
      {/* Top Toolbar */}
      <div className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="w-5 h-5 text-[#8B5B43] shrink-0" />
            <h2 className="text-base font-bold text-[#3E332B]">免費 Reply 自動回覆與互動卡片引擎</h2>
            <span
              data-testid="auto-reply-active-count"
              className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E6F4EA] text-[#085E2B] border border-[#B7DFC5]"
            >
              啟用中 {activeCount} 條
            </span>
          </div>
          <p className="text-xs text-[#7D7066]">
            加入好友迎賓、關鍵字比對與互動卡片按鈕皆透過免費 Reply API 即時回覆（不扣推播額度，成功後自動清空 replyToken）。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canSettings || seeding}
            onClick={handleSeedDefaults}
            data-testid="seed-default-auto-replies-btn"
            className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#8B5B43] text-[#8B5B43] bg-white hover:bg-[#F7F1E8] disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            <span>{seeding ? '匯入中...' : '一鍵匯入拾光製所預設規則（6 組）'}</span>
          </button>
          <button
            type="button"
            disabled={!canSettings}
            onClick={openNewEditor}
            data-testid="add-auto-reply-btn"
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#8B5B43] text-white hover:bg-[#734A36] disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>新增規則</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          data-testid="auto-reply-feedback"
          className={`rounded-xl px-4 py-2.5 text-xs border flex items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-[#E6F4EA] border-[#B7DFC5] text-[#085E2B]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-semibold hover:underline">
            關閉
          </button>
        </div>
      )}

      {/* Keyword / Event Simulation Bar */}
      <div className="rounded-xl border border-[#E5DDD4] bg-white p-4 space-y-3">
        <div className="text-xs font-bold text-[#3E332B]">即時關鍵字與互動按鈕模擬測試（不會發送真實 LINE 訊息）</div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={simMode}
            onChange={(e) => setSimMode(e.target.value)}
            data-testid="auto-reply-sim-mode"
            className="px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-white text-[#3E332B]"
          >
            <option value="message">顧客傳文字（關鍵字）</option>
            <option value="follow">加入好友迎賓</option>
            <option value="postback">點選卡片 Postback</option>
          </select>

          {simMode === 'message' && (
            <input
              type="text"
              value={simInput}
              onChange={(e) => setSimInput(e.target.value)}
              placeholder="輸入測試文字，例如：價目、半自助、地址"
              data-testid="auto-reply-sim-input"
              className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] focus:outline-none focus:border-[#8B5B43]"
            />
          )}

          {simMode === 'postback' && (
            <select
              value={simPostback}
              onChange={(e) => setSimPostback(e.target.value)}
              data-testid="auto-reply-sim-postback"
              className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-white text-[#3E332B]"
            >
              {BUILTIN_POSTBACK_CHOICES.map((opt) => (
                <option key={opt.data} value={opt.data}>
                  {opt.label} ({opt.data})
                </option>
              ))}
              {(autoReplies || [])
                .filter((r) => r.trigger_type === 'postback' && r.postback_key)
                .map((r) => (
                  <option key={`custom-${r.id}`} value={`sg:rule:${r.postback_key}`}>
                    自訂：{r.name} (sg:rule:{r.postback_key})
                  </option>
                ))}
            </select>
          )}

          <button
            type="button"
            disabled={simLoading}
            onClick={handleSimulate}
            data-testid="auto-reply-sim-btn"
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#3E332B] text-white hover:bg-[#2B221B] disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{simLoading ? '模擬中...' : '模擬測試'}</span>
          </button>
        </div>

        {simResult && (
          <div data-testid="auto-reply-sim-result" className="rounded-xl border border-[#E5DDD4] bg-[#FDFBF7] p-3.5 space-y-2.5">
            {simResult.error ? (
              <div className="text-xs text-red-700">{simResult.error}</div>
            ) : !simResult.matched ? (
              <div className="text-xs text-[#7D7066]">
                未命中任何自動回覆規則（正式站將維持未讀紅點 +1，並保留 replyToken 供店員 50 秒內免費回覆）。
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-[#E6F4EA] text-[#085E2B] font-bold border border-[#B7DFC5]">
                    命中回覆
                  </span>
                  <span className="font-bold text-[#3E332B]">
                    {simResult.rule ? `規則：${simResult.rule.name}` : `內建動態查詢：${simResult.postback_action}`}
                  </span>
                  <span className="text-[#7D7066]">
                    共 {simResult.messages?.length || 0} 則氣泡
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#EFE7DE] text-[#5C493D] font-medium">
                    {simResult.mark_unread || simResult.force_unread ? '會跳未讀紅點' : '不跳未讀紅點'}
                  </span>
                </div>

                {Array.isArray(simResult.warnings) && simResult.warnings.length > 0 && (
                  <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{simResult.warnings.join('；')}</span>
                  </div>
                )}

                <div className="rounded-xl bg-[#8EA8C3] p-3 space-y-2 overflow-hidden">
                  {(simResult.messages || []).map((msg, idx) => {
                    if (msg.type === 'text') {
                      return (
                        <div key={idx} className="bg-white rounded-2xl px-3 py-2 text-xs text-[#2B221B] whitespace-pre-wrap break-words max-w-[300px]">
                          {msg.text}
                        </div>
                      );
                    }
                    if (msg.type === 'location') {
                      return (
                        <div key={idx} className="bg-white rounded-2xl p-3 text-xs text-[#3E332B] max-w-[280px] space-y-1">
                          <div className="font-bold flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#8B5B43]" />
                            <span>{msg.title}</span>
                          </div>
                          <div className="text-[11px] text-[#7D7066] break-words">{msg.address}</div>
                          <div className="text-[10px] text-[#8E8075]">({msg.latitude}, {msg.longitude})</div>
                        </div>
                      );
                    }
                    if (msg.type === 'flex') {
                      const bubble = msg.contents?.type === 'carousel' ? msg.contents.contents?.[0] : msg.contents;
                      return (
                        <div key={idx} className="bg-white rounded-2xl p-3 max-w-[300px] border border-[#E5DDD4] space-y-1">
                          <div className="text-xs font-bold text-[#8B5B43] break-words">{msg.altText}</div>
                          {msg.contents?.type === 'carousel' && (
                            <div className="text-[11px] text-[#7D7066]">輪播卡片共 {msg.contents.contents?.length || 0} 張</div>
                          )}
                          {bubble?.body?.contents?.[0]?.text && (
                            <div className="text-[11px] text-[#3E332B] whitespace-pre-wrap break-words">
                              {bubble.body.contents[0].text}
                            </div>
                          )}
                        </div>
                      );
                    }
                    return (
                      <div key={idx} className="bg-white rounded-xl px-3 py-2 text-xs text-[#5C493D] max-w-[260px] break-all">
                        [{msg.type}] {msg.originalContentUrl || ''}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Store Coordinates Quick Settings */}
      <div className="rounded-xl border border-[#E5DDD4] bg-white p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-[#3E332B] flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#8B5B43]" />
              <span>門市地圖座標設定（供 LINE location 地圖位置氣泡使用）</span>
            </div>
            <p className="text-[11px] text-[#7D7066] mt-0.5">
              在 Google 地圖對準門市右鍵複製經緯度填入（需搭配全店設定的門市地址；若未填座標，地點氣泡將自動安全降級為純文字地址與地圖連結）。
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-[#5C493D] inline-flex items-center gap-1.5">
            <span>緯度</span>
            <input
              type="text"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              disabled={!canSettings}
              placeholder="如 25.0478"
              data-testid="store-latitude-input"
              className="w-32 px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] focus:outline-none focus:border-[#8B5B43]"
            />
          </label>
          <label className="text-xs text-[#5C493D] inline-flex items-center gap-1.5">
            <span>經度</span>
            <input
              type="text"
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
              disabled={!canSettings}
              placeholder="如 121.5170"
              data-testid="store-longitude-input"
              className="w-32 px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] focus:outline-none focus:border-[#8B5B43]"
            />
          </label>
          <button
            type="button"
            disabled={!canSettings || coordsSaving}
            onClick={handleSaveCoords}
            data-testid="save-store-coords-btn"
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#8B5B43] text-white hover:bg-[#734A36] disabled:opacity-50"
          >
            {coordsSaving ? '儲存中...' : '儲存門市座標'}
          </button>
          {coordsFeedback && (
            <span
              data-testid="store-coords-feedback"
              className={`text-xs font-medium ${coordsFeedback.type === 'error' ? 'text-red-700' : 'text-[#085E2B]'}`}
            >
              {coordsFeedback.text}
            </span>
          )}
        </div>
      </div>

      {/* Rule Editor Drawer / Card */}
      {showEditor && (
        <div data-testid="auto-reply-editor" className="rounded-xl border-2 border-[#8B5B43] bg-white p-4 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#EFE7DE] pb-3">
            <h3 className="text-sm font-bold text-[#3E332B]">
              {form.id ? `編輯自動回覆規則：${form.name}` : '新增 LINE 自動回覆規則'}
            </h3>
            <button
              type="button"
              onClick={() => setShowEditor(false)}
              className="p-1 rounded-lg text-[#7D7066] hover:bg-[#F7F1E8]"
              aria-label="關閉編輯器"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Editor Left Form */}
            <div className="lg:col-span-7 space-y-4 min-w-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5C493D] mb-1">規則名稱 *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="1 至 40 字"
                    data-testid="auto-reply-name-input"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCD2C7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5C493D] mb-1">觸發類型</label>
                  <select
                    value={form.trigger_type}
                    onChange={(e) => setForm((p) => ({ ...p, trigger_type: e.target.value }))}
                    data-testid="auto-reply-trigger-select"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                  >
                    <option value="keyword">關鍵字回覆（keyword）</option>
                    <option value="follow">加入好友迎賓（follow）</option>
                    <option value="postback">自訂按鈕（postback）</option>
                  </select>
                </div>
              </div>

              {form.trigger_type === 'keyword' && (
                <div className="space-y-2 rounded-xl border border-[#EFE7DE] bg-[#FDFBF7] p-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#5C493D] mb-1">比對模式</label>
                      <select
                        value={form.match_mode}
                        onChange={(e) => setForm((p) => ({ ...p, match_mode: e.target.value }))}
                        data-testid="auto-reply-match-mode-select"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                      >
                        <option value="contains">包含關鍵字（contains）</option>
                        <option value="exact">完全符合（exact，優先比對）</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5C493D] mb-1">新增關鍵字（逗號或 Enter）</label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={form.keywordsInput}
                          onChange={(e) => setForm((p) => ({ ...p, keywordsInput: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ',') {
                              e.preventDefault();
                              commitKeywordTokens();
                            }
                          }}
                          placeholder="例如：價格,價目"
                          data-testid="auto-reply-keywords-input"
                          className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        />
                        <button
                          type="button"
                          onClick={commitKeywordTokens}
                          className="px-2.5 py-1.5 rounded-lg border border-[#DCD2C7] text-xs font-semibold text-[#5C493D] bg-white hover:bg-[#F7F1E8]"
                        >
                          加入
                        </button>
                      </div>
                    </div>
                  </div>
                  {form.keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {form.keywords.map((kw, ki) => (
                        <span
                          key={ki}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EFE7DE] text-[#5C493D] text-xs font-medium"
                        >
                          <span>{kw}</span>
                          <button type="button" onClick={() => handleRemoveKeyword(ki)} aria-label={`移除 ${kw}`}>
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {form.trigger_type === 'postback' && (
                <div>
                  <label className="block text-xs font-semibold text-[#5C493D] mb-1">
                    自訂 Postback 觸發鍵（按鈕 data 請填 sg:rule:觸發鍵）
                  </label>
                  <input
                    type="text"
                    value={form.postback_key}
                    onChange={(e) => setForm((p) => ({ ...p, postback_key: e.target.value }))}
                    placeholder="例如：menu"
                    data-testid="auto-reply-postback-key-input"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCD2C7]"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5 text-[#5C493D] font-semibold">
                  <span>優先序（數字越小越優先）</span>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={form.priority}
                    onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                    data-testid="auto-reply-priority-input"
                    className="w-20 px-2 py-1 rounded-lg border border-[#DCD2C7]"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#3E332B]">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                  />
                  <span>立即啟用</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#3E332B]">
                  <input
                    type="checkbox"
                    checked={form.mark_unread}
                    onChange={(e) => setForm((p) => ({ ...p, mark_unread: e.target.checked }))}
                    data-testid="auto-reply-mark-unread-checkbox"
                  />
                  <span>命中回覆後仍增加未讀紅點</span>
                </label>
              </div>

              {/* Bubbles List (1 to 5) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#3E332B]">
                    回覆氣泡清單（{form.bubbles.length} / 5 則）
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {BUBBLE_TYPE_META.map((bm) => {
                      const Icon = bm.icon;
                      return (
                        <button
                          key={bm.type}
                          type="button"
                          disabled={form.bubbles.length >= 5}
                          onClick={() => handleAddBubble(bm.type)}
                          data-testid={`add-bubble-${bm.type}-btn`}
                          className="px-2.5 py-1 rounded-lg border border-[#DCD2C7] text-[11px] font-medium text-[#5C493D] bg-white hover:bg-[#F7F1E8] disabled:opacity-40 inline-flex items-center gap-1"
                        >
                          <Icon className="w-3 h-3" />
                          <span>＋{bm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {form.bubbles.map((bubble, bIdx) => (
                  <div
                    key={bIdx}
                    data-testid={`auto-reply-bubble-editor-${bIdx}`}
                    className="rounded-xl border border-[#DCD2C7] bg-[#FDFBF7] p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#8B5B43]">
                        氣泡 #{bIdx + 1}（{BUBBLE_TYPE_META.find((m) => m.type === bubble.type)?.label || bubble.type}）
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={bIdx === 0}
                          onClick={() => handleMoveBubble(bIdx, -1)}
                          className="p-1 rounded border border-[#DCD2C7] bg-white disabled:opacity-40"
                          title="上移"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={bIdx === form.bubbles.length - 1}
                          onClick={() => handleMoveBubble(bIdx, 1)}
                          className="p-1 rounded border border-[#DCD2C7] bg-white disabled:opacity-40"
                          title="下移"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={form.bubbles.length <= 1}
                          onClick={() => handleRemoveBubble(bIdx)}
                          className="p-1 rounded border border-red-200 text-red-700 bg-white disabled:opacity-40"
                          title="刪除氣泡"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {bubble.type === 'text' && (
                      <div className="space-y-1.5">
                        <textarea
                          rows={3}
                          value={bubble.text}
                          onChange={(e) => handleUpdateBubble(bIdx, { text: e.target.value })}
                          placeholder="輸入回覆文字，可點擊下方變數插入"
                          data-testid={`auto-reply-bubble-text-${bIdx}`}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        />
                        <div className="flex flex-wrap gap-1">
                          {VAR_CHIPS.map((vc) => (
                            <button
                              key={vc.key}
                              type="button"
                              onClick={() => handleInsertVar(bIdx, vc.token)}
                              className="px-2 py-0.5 rounded bg-[#EFE7DE] text-[#5C493D] text-[10px] font-medium hover:bg-[#E5D7C8]"
                            >
                              {vc.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {bubble.type === 'image' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5C493D] mb-1">選擇永久素材圖片</label>
                        <select
                          value={bubble.asset_id}
                          onChange={(e) => handleUpdateBubble(bIdx, { asset_id: e.target.value })}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        >
                          <option value="">-- 請選擇素材圖片 --</option>
                          {(assets || []).map((a) => (
                            <option key={a.id} value={a.id}>
                              #{a.id} {a.title} ({a.category})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {bubble.type === 'flex' && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={bubble.title}
                            onChange={(e) => handleUpdateBubble(bIdx, { title: e.target.value })}
                            placeholder="卡片主標題 *"
                            data-testid={`auto-reply-bubble-flex-title-${bIdx}`}
                            className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                          />
                          <input
                            type="text"
                            value={bubble.tag_text}
                            onChange={(e) => handleUpdateBubble(bIdx, { tag_text: e.target.value })}
                            placeholder="頂部標籤（選填）"
                            className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                          />
                        </div>
                        <input
                          type="text"
                          value={bubble.subtitle}
                          onChange={(e) => handleUpdateBubble(bIdx, { subtitle: e.target.value })}
                          placeholder="副標題（選填）"
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        />
                        <select
                          value={bubble.hero_asset_id}
                          onChange={(e) => handleUpdateBubble(bIdx, { hero_asset_id: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        >
                          <option value="">（無封面圖片）</option>
                          {(assets || []).map((a) => (
                            <option key={a.id} value={a.id}>
                              封面圖：#{a.id} {a.title}
                            </option>
                          ))}
                        </select>
                        <textarea
                          rows={2}
                          value={bubble.body_text}
                          onChange={(e) => handleUpdateBubble(bIdx, { body_text: e.target.value })}
                          placeholder="卡片內文（選填）"
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        />

                        {/* Flex Buttons (up to 4) */}
                        <div className="space-y-1.5 pt-1 border-t border-[#EFE7DE]">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-[#5C493D]">
                              卡片按鈕（{bubble.buttons?.length || 0} / 4）
                            </span>
                            {(bubble.buttons?.length || 0) < 4 && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateBubble(bIdx, {
                                    buttons: [...(bubble.buttons || []), { type: 'postback', label: '查詢今日價目', data: 'sg:today_info' }]
                                  })
                                }
                                className="text-[11px] text-[#8B5B43] font-semibold hover:underline"
                              >
                                ＋新增按鈕
                              </button>
                            )}
                          </div>
                          {(bubble.buttons || []).map((btn, btnIdx) => (
                            <div key={btnIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center bg-white p-2 rounded-lg border border-[#E5DDD4]">
                              <input
                                type="text"
                                value={btn.label || ''}
                                onChange={(e) => {
                                  const nextBtns = bubble.buttons.map((x, xi) =>
                                    xi === btnIdx ? { ...x, label: e.target.value } : x
                                  );
                                  handleUpdateBubble(bIdx, { buttons: nextBtns });
                                }}
                                placeholder="按鈕文字"
                                className="sm:col-span-4 px-2 py-1 text-[11px] rounded border border-[#DCD2C7]"
                              />
                              <select
                                value={btn.type || 'uri'}
                                onChange={(e) => {
                                  const nextType = e.target.value;
                                  const nextBtns = bubble.buttons.map((x, xi) => {
                                    if (xi !== btnIdx) return x;
                                    if (nextType === 'postback') return { type: 'postback', label: x.label, data: 'sg:today_info' };
                                    if (nextType === 'message') return { type: 'message', label: x.label, text: x.label || '查詢' };
                                    return { type: 'uri', label: x.label, uri: '{{booking_url}}' };
                                  });
                                  handleUpdateBubble(bIdx, { buttons: nextBtns });
                                }}
                                className="sm:col-span-3 px-2 py-1 text-[11px] rounded border border-[#DCD2C7] bg-white"
                              >
                                <option value="uri">開網址</option>
                                <option value="postback">即時查詢</option>
                                <option value="message">觸發文字</option>
                              </select>
                              <div className="sm:col-span-4">
                                {btn.type === 'postback' ? (
                                  <select
                                    value={btn.data || 'sg:today_info'}
                                    onChange={(e) => {
                                      const nextBtns = bubble.buttons.map((x, xi) =>
                                        xi === btnIdx ? { ...x, data: e.target.value } : x
                                      );
                                      handleUpdateBubble(bIdx, { buttons: nextBtns });
                                    }}
                                    className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7] bg-white"
                                  >
                                    {BUILTIN_POSTBACK_CHOICES.map((opt) => (
                                      <option key={opt.data} value={opt.data}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                ) : btn.type === 'message' ? (
                                  <input
                                    type="text"
                                    value={btn.text || ''}
                                    onChange={(e) => {
                                      const nextBtns = bubble.buttons.map((x, xi) =>
                                        xi === btnIdx ? { ...x, text: e.target.value } : x
                                      );
                                      handleUpdateBubble(bIdx, { buttons: nextBtns });
                                    }}
                                    placeholder="送出文字"
                                    className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7]"
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    value={btn.uri || btn.url || ''}
                                    onChange={(e) => {
                                      const nextBtns = bubble.buttons.map((x, xi) =>
                                        xi === btnIdx ? { ...x, uri: e.target.value } : x
                                      );
                                      handleUpdateBubble(bIdx, { buttons: nextBtns });
                                    }}
                                    placeholder="{{booking_url}} 或 https://..."
                                    className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7]"
                                  />
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateBubble(bIdx, {
                                    buttons: bubble.buttons.filter((_, xi) => xi !== btnIdx)
                                  })
                                }
                                className="sm:col-span-1 p-1 text-red-700 hover:bg-red-50 rounded justify-self-end"
                                title="移除按鈕"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {bubble.type === 'location' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={bubble.title}
                          onChange={(e) => handleUpdateBubble(bIdx, { title: e.target.value })}
                          placeholder="地點名稱（預設拾光製所門市位置）"
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        />
                        <input
                          type="text"
                          value={bubble.address}
                          onChange={(e) => handleUpdateBubble(bIdx, { address: e.target.value })}
                          placeholder="地址（留空則沿用全店門市地址）"
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        />
                      </div>
                    )}

                    {bubble.type === 'sticker' && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={bubble.packageId}
                          onChange={(e) => handleUpdateBubble(bIdx, { packageId: e.target.value })}
                          placeholder="packageId（數字）"
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        />
                        <input
                          type="text"
                          value={bubble.stickerId}
                          onChange={(e) => handleUpdateBubble(bIdx, { stickerId: e.target.value })}
                          placeholder="stickerId（數字）"
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Quick Reply Chips (up to 13) */}
              <div className="rounded-xl border border-[#EFE7DE] bg-[#FDFBF7] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#3E332B]">
                    底部 Quick Reply 快捷引導按鈕（{form.quick_replies.length} / 13）
                  </span>
                  {form.quick_replies.length < 13 && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          quick_replies: [...p.quick_replies, { type: 'postback', label: '今日價目', data: 'sg:today_info' }]
                        }))
                      }
                      className="text-xs font-semibold text-[#8B5B43] hover:underline"
                    >
                      ＋新增引導按鈕
                    </button>
                  )}
                </div>
                {form.quick_replies.map((qr, qi) => (
                  <div key={qi} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center bg-white p-2 rounded-lg border border-[#E5DDD4]">
                    <input
                      type="text"
                      value={qr.label || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          quick_replies: p.quick_replies.map((x, xi) => (xi === qi ? { ...x, label: e.target.value } : x))
                        }))
                      }
                      placeholder="按鈕文字"
                      className="sm:col-span-4 px-2 py-1 text-[11px] rounded border border-[#DCD2C7]"
                    />
                    <select
                      value={qr.type || 'message'}
                      onChange={(e) => {
                        const nt = e.target.value;
                        setForm((p) => ({
                          ...p,
                          quick_replies: p.quick_replies.map((x, xi) => {
                            if (xi !== qi) return x;
                            if (nt === 'postback') return { type: 'postback', label: x.label, data: 'sg:today_info' };
                            if (nt === 'uri') return { type: 'uri', label: x.label, uri: '{{booking_url}}' };
                            return { type: 'message', label: x.label, text: x.label || '查詢' };
                          })
                        }));
                      }}
                      className="sm:col-span-3 px-2 py-1 text-[11px] rounded border border-[#DCD2C7] bg-white"
                    >
                      <option value="postback">即時查詢</option>
                      <option value="message">送出文字</option>
                      <option value="uri">開網址</option>
                    </select>
                    <div className="sm:col-span-4">
                      {qr.type === 'postback' ? (
                        <select
                          value={qr.data || 'sg:today_info'}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              quick_replies: p.quick_replies.map((x, xi) => (xi === qi ? { ...x, data: e.target.value } : x))
                            }))
                          }
                          className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7] bg-white"
                        >
                          {BUILTIN_POSTBACK_CHOICES.map((opt) => (
                            <option key={opt.data} value={opt.data}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : qr.type === 'uri' ? (
                        <input
                          type="text"
                          value={qr.uri || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              quick_replies: p.quick_replies.map((x, xi) => (xi === qi ? { ...x, uri: e.target.value } : x))
                            }))
                          }
                          placeholder="{{booking_url}}"
                          className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7]"
                        />
                      ) : (
                        <input
                          type="text"
                          value={qr.text || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              quick_replies: p.quick_replies.map((x, xi) => (xi === qi ? { ...x, text: e.target.value } : x))
                            }))
                          }
                          placeholder="傳送文字"
                          className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7]"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          quick_replies: p.quick_replies.filter((_, xi) => xi !== qi)
                        }))
                      }
                      className="sm:col-span-1 p-1 text-red-700 hover:bg-red-50 rounded justify-self-end"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={!canSettings || saving}
                  onClick={handleSaveRule}
                  data-testid="auto-reply-save-btn"
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5B43] text-white hover:bg-[#734A36] disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? '儲存中...' : form.id ? '儲存規則修改' : '建立自動回覆規則'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  data-testid="auto-reply-cancel-btn"
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#DCD2C7] text-[#5C493D] bg-white hover:bg-[#F7F1E8]"
                >
                  取消
                </button>
              </div>
            </div>

            {/* Editor Right Live Preview */}
            <div className="lg:col-span-5 min-w-0">
              <div
                data-testid="auto-reply-live-preview"
                className="rounded-xl p-4 bg-[#8EA8C3] border border-[#7994B0] space-y-2.5 sticky top-4"
              >
                <div className="text-[11px] font-bold text-white/95">
                  擬真 LINE 對話氣泡即時預覽（{form.bubbles.length}/5 則）
                </div>
                <div className="space-y-2">
                  {form.bubbles.map((b, i) => (
                    <BubblePreviewRenderer key={i} bubble={b} assetsMap={assetsMap} />
                  ))}
                </div>
                {form.quick_replies.length > 0 && (
                  <div className="pt-2 border-t border-white/25 flex flex-wrap gap-1.5">
                    {form.quick_replies.map((qr, qi) => (
                      <span
                        key={qi}
                        className="px-2.5 py-1 rounded-full bg-white text-[#3E332B] text-[11px] font-semibold shadow-sm border border-[#E5DDD4]"
                      >
                        {qr.label || '按鈕'}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rules List by Trigger Group */}
      <div className="space-y-4">
        {TRIGGER_GROUPS.map((group) => {
          const groupRules = (autoReplies || []).filter((r) => r.trigger_type === group.type);
          return (
            <div key={group.type} className="rounded-xl border border-[#E5DDD4] bg-white overflow-hidden">
              <div className="px-4 py-3 bg-[#FDFBF7] border-b border-[#EFE7DE] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#3E332B]">
                    {group.title}（{groupRules.length}）
                  </h3>
                  <p className="text-[11px] text-[#7D7066]">{group.desc}</p>
                </div>
              </div>

              {groupRules.length === 0 ? (
                <div className="p-4 text-xs text-[#8E8075]">目前尚無此類型規則。</div>
              ) : (
                <div className="divide-y divide-[#EFE7DE]">
                  {groupRules.map((rule) => {
                    const bubbleCount = Array.isArray(rule.bubbles_json) ? rule.bubbles_json.length : 0;
                    const kws = Array.isArray(rule.keywords) ? rule.keywords : [];
                    return (
                      <div
                        key={rule.id}
                        data-testid={`auto-reply-row-${rule.id}`}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] px-2 py-0.5 rounded bg-[#F7F1E8] text-[#5C493D] font-mono">
                              #{rule.priority}
                            </span>
                            <span className="text-sm font-bold text-[#3E332B] break-words">{rule.name}</span>
                            <span className="text-[11px] px-2 py-0.5 rounded bg-[#EFE7DE] text-[#5C493D]">
                              {bubbleCount}/5 氣泡
                            </span>
                            <span className="text-[11px] text-[#7D7066]">
                              命中 {rule.hit_count ?? 0} 次
                            </span>
                            {rule.mark_unread && (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                                跳未讀紅點
                              </span>
                            )}
                          </div>

                          {rule.trigger_type === 'keyword' && kws.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-[#8E8075]">
                                {rule.match_mode === 'exact' ? '完全符合：' : '包含關鍵字：'}
                              </span>
                              {kws.map((kw, ki) => (
                                <span
                                  key={ki}
                                  className="px-2 py-0.5 rounded-full bg-[#FAF7F2] border border-[#E5DDD4] text-[11px] text-[#5C493D]"
                                >
                                  {kw}
                                </span>
                              ))}
                            </div>
                          )}

                          {rule.trigger_type === 'postback' && rule.postback_key && (
                            <div className="text-[11px] text-[#7D7066] font-mono">
                              觸發鍵：sg:rule:{rule.postback_key}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <label className="inline-flex items-center gap-1.5 text-xs text-[#5C493D] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={rule.is_active !== false}
                              disabled={!canSettings}
                              onChange={() => handleToggleRule(rule)}
                              data-testid={`auto-reply-toggle-${rule.id}`}
                            />
                            <span>{rule.is_active !== false ? '啟用' : '停用'}</span>
                          </label>
                          <button
                            type="button"
                            disabled={!canSettings}
                            onClick={() => openEditEditor(rule)}
                            data-testid={`auto-reply-edit-${rule.id}`}
                            className="px-2.5 py-1.5 rounded-lg border border-[#DCD2C7] text-xs font-medium text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-40 inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>編輯</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canSettings}
                            onClick={() => handleDeleteRule(rule)}
                            data-testid={`auto-reply-delete-${rule.id}`}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>刪除</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
