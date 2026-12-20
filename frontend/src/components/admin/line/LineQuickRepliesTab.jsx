import React, { useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Image as ImageIcon,
  AlertTriangle,
  Check,
  X,
  Zap
} from 'lucide-react';
import LineFlexPreview from './LineFlexPreview';
import LineMessageStackPreview from './LineMessageStackPreview';
import CardStyleOverrideEditor from './CardStyleOverrideEditor';
import MultiBubbleListEditor, { createDefaultBubble, sanitizeBubblesForSubmit } from './MultiBubbleListEditor';
import { compressImageFileToDataUrl } from './lineImageHelper';

const QR_CATEGORY_LABELS = {
  general: '一般回覆',
  faq: '常見問題',
  self_service: '半自助指引',
  shop: '商品預購'
};

const ASSET_CATEGORY_LABELS = {
  general: '一般素材',
  guide: '進店引導',
  promo: '活動宣傳',
  shop: '商品展示'
};

const EMPTY_QR_FORM = {
  id: null,
  title: '',
  shortcut: '',
  category: 'general',
  reply_mode: 'messages',
  text: '',
  asset_ids: [],
  flex_tag_text: '',
  flex_title: '',
  flex_subtitle: '',
  flex_body_text: '',
  flex_hero_asset_id: '',
  flex_button_label: '',
  flex_button_url: '',
  flex_style: null,
  bubbles: [createDefaultBubble('text')],
  quick_replies: [],
  sort_order: 0,
  is_active: true
};

export default function LineQuickRepliesTab({
  publicHttpsOrigin,
  quickReplies,
  assets,
  globalCardTheme = null,
  canSettings,
  onRefreshQuickReplies,
  onRefreshAssets,
  apiClient
}) {
  const [qrForm, setQrForm] = useState(EMPTY_QR_FORM);
  const [qrSaving, setQrSaving] = useState(false);
  const [qrFeedback, setQrFeedback] = useState(null);

  const [assetTitle, setAssetTitle] = useState('');
  const [assetCategory, setAssetCategory] = useState('general');
  const [assetDataUrl, setAssetDataUrl] = useState('');
  const [assetUploading, setAssetUploading] = useState(false);
  const [assetFeedback, setAssetFeedback] = useState(null);

  const startEditQuickReply = (qr) => {
    const mj = qr.messages_json && typeof qr.messages_json === 'object' ? qr.messages_json : {};
    const mode = ['flex', 'bubbles', 'messages'].includes(qr.reply_mode) ? qr.reply_mode : 'messages';
    setQrForm({
      id: qr.id,
      title: qr.title || '',
      shortcut: qr.shortcut || '',
      category: qr.category || 'general',
      reply_mode: mode,
      text: mj.text || '',
      asset_ids: Array.isArray(mj.asset_ids) ? mj.asset_ids.map(Number) : [],
      flex_tag_text: mj.tag_text || '',
      flex_title: mj.title || '',
      flex_subtitle: mj.subtitle || '',
      flex_body_text: mj.body_text || '',
      flex_hero_asset_id: mj.hero_asset_id ? String(mj.hero_asset_id) : '',
      flex_button_label: mj.button_label || '',
      flex_button_url: mj.button_url || '',
      flex_style: mj.style || null,
      bubbles: Array.isArray(mj.bubbles) && mj.bubbles.length > 0 ? mj.bubbles : [createDefaultBubble('text')],
      quick_replies: Array.isArray(mj.quick_replies) ? mj.quick_replies : [],
      sort_order: Number(qr.sort_order || 0),
      is_active: qr.is_active !== false
    });
    setQrFeedback(null);
  };

  const toggleAssetSelection = (assetId) => {
    setQrForm((prev) => {
      const exists = prev.asset_ids.includes(assetId);
      if (exists) {
        return { ...prev, asset_ids: prev.asset_ids.filter((id) => id !== assetId) };
      }
      if (prev.asset_ids.length >= 4) {
        setQrFeedback({ type: 'error', text: '單則圖文快捷回覆最多只能附加 4 張圖片素材' });
        return prev;
      }
      return { ...prev, asset_ids: [...prev.asset_ids, assetId] };
    });
  };

  const handleSaveQuickReply = async (e) => {
    e.preventDefault();
    if (!canSettings) return;
    setQrSaving(true);
    setQrFeedback(null);

    const payload = {
      title: qrForm.title.trim(),
      shortcut: qrForm.shortcut.trim() || null,
      category: qrForm.category,
      reply_mode: qrForm.reply_mode,
      sort_order: Number(qrForm.sort_order || 0),
      is_active: Boolean(qrForm.is_active),
      messages_json:
        qrForm.reply_mode === 'bubbles'
          ? {
              bubbles: sanitizeBubblesForSubmit(qrForm.bubbles || []),
              quick_replies: Array.isArray(qrForm.quick_replies) ? qrForm.quick_replies : []
            }
          : qrForm.reply_mode === 'flex'
            ? {
                tag_text: qrForm.flex_tag_text.trim(),
                title: qrForm.flex_title.trim(),
                subtitle: qrForm.flex_subtitle.trim(),
                body_text: qrForm.flex_body_text.trim(),
                hero_asset_id: qrForm.flex_hero_asset_id ? Number(qrForm.flex_hero_asset_id) : null,
                button_label: qrForm.flex_button_label.trim(),
                button_url: qrForm.flex_button_url.trim(),
                ...(qrForm.flex_style ? { style: qrForm.flex_style } : {})
              }
            : {
                text: qrForm.text.trim(),
                asset_ids: qrForm.asset_ids
              }
    };

    try {
      if (qrForm.id) {
        await apiClient.put(`/line/admin/quick-replies/${qrForm.id}`, payload);
        setQrFeedback({ type: 'success', text: '已更新快捷回覆' });
      } else {
        await apiClient.post('/line/admin/quick-replies', payload);
        setQrFeedback({ type: 'success', text: '已新增快捷回覆' });
      }
      setQrForm(EMPTY_QR_FORM);
      await onRefreshQuickReplies();
    } catch (err) {
      setQrFeedback({ type: 'error', text: err?.response?.data?.error || '儲存快捷回覆失敗' });
    } finally {
      setQrSaving(false);
    }
  };

  const handleToggleQuickReplyActive = async (qr) => {
    if (!canSettings) return;
    try {
      await apiClient.put(`/line/admin/quick-replies/${qr.id}`, {
        title: qr.title,
        shortcut: qr.shortcut,
        category: qr.category,
        reply_mode: qr.reply_mode,
        messages_json: qr.messages_json,
        sort_order: qr.sort_order,
        is_active: !qr.is_active
      });
      await onRefreshQuickReplies();
    } catch (err) {
      setQrFeedback({ type: 'error', text: err?.response?.data?.error || '切換狀態失敗' });
    }
  };

  const handleDeleteQuickReply = async (id) => {
    if (!canSettings) return;
    try {
      await apiClient.delete(`/line/admin/quick-replies/${id}`);
      if (qrForm.id === id) setQrForm(EMPTY_QR_FORM);
      setQrFeedback({ type: 'success', text: '已刪除快捷回覆' });
      await onRefreshQuickReplies();
    } catch (err) {
      setQrFeedback({ type: 'error', text: err?.response?.data?.error || '刪除快捷回覆失敗' });
    }
  };

  const handlePickAssetFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAssetFeedback(null);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setAssetDataUrl(compressed.dataUrl);
      if (!assetTitle.trim()) {
        const base = String(file.name || '').replace(/\.[^.]+$/, '').slice(0, 40);
        setAssetTitle(base);
      }
    } catch (err) {
      setAssetFeedback({ type: 'error', text: err.message || '圖片壓縮失敗' });
    }
  };

  const handleUploadAsset = async (e) => {
    e.preventDefault();
    if (!canSettings) return;
    if (!assetTitle.trim() || !assetDataUrl) {
      setAssetFeedback({ type: 'error', text: '請填寫素材名稱並選擇圖片' });
      return;
    }
    setAssetUploading(true);
    setAssetFeedback(null);
    try {
      await apiClient.post('/line/admin/assets', {
        title: assetTitle.trim(),
        category: assetCategory,
        image_base64: assetDataUrl
      });
      setAssetTitle('');
      setAssetDataUrl('');
      setAssetFeedback({ type: 'success', text: '已上傳至常駐公開素材圖庫（不受 14 天清理影響）' });
      await onRefreshAssets();
    } catch (err) {
      setAssetFeedback({ type: 'error', text: err?.response?.data?.error || '上傳素材失敗' });
    } finally {
      setAssetUploading(false);
    }
  };

  const handleDeleteAsset = async (assetId) => {
    if (!canSettings) return;
    setAssetFeedback(null);
    try {
      await apiClient.delete(`/line/admin/assets/${assetId}`);
      setAssetFeedback({ type: 'success', text: '已刪除素材' });
      await onRefreshAssets();
    } catch (err) {
      setAssetFeedback({ type: 'error', text: err?.response?.data?.error || '刪除素材失敗' });
    }
  };

  const selectedHeroAsset = (assets || []).find((a) => String(a.id) === String(qrForm.flex_hero_asset_id));

  return (
    <div role="tabpanel" data-testid="line-panel-quick-replies" className="space-y-6">
      {!publicHttpsOrigin && (
        <div
          data-testid="line-https-origin-warning"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <strong>目前尚未偵測到公開 HTTPS 網域（PUBLIC_SITE_URL）</strong>
            <div className="mt-0.5">
              圖片素材可先預先上傳儲存；若要在收件匣實際透過 LINE 發送圖片或帶圖快捷回覆，請於伺服器設定以{' '}
              <code>https://</code> 開頭的 <code>PUBLIC_SITE_URL</code>。
            </div>
          </div>
        </div>
      )}

      {/* Top Section: Quick Replies */}
      <div className="rounded-2xl border border-[#E5DDD4] bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFE7DE]">
          <div>
            <h2 className="text-base font-bold text-[#3E332B] flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#8B5B43]" />
              <span>店員快捷回覆管理</span>
            </h2>
            <p className="text-xs text-[#7D7066] mt-0.5">
              在收件匣輸入框鍵入「/」或點擊快捷抽屜即可快速帶入或一鍵送出圖文／Flex 卡片。
            </p>
          </div>
        </div>

        {qrFeedback && (
          <div
            data-testid="line-qr-feedback"
            className={`rounded-xl px-4 py-2.5 text-xs border ${
              qrFeedback.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-[#E6F4EA] border-[#B7DFC5] text-[#085E2B]'
            }`}
          >
            {qrFeedback.text}
          </div>
        )}

        <form onSubmit={handleSaveQuickReply} data-testid="line-qr-form" className="rounded-xl border border-[#EFE7DE] bg-[#FDFBF7] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#3E332B]">
              {qrForm.id ? '編輯快捷回覆' : '新增快捷回覆'}
            </h3>
            {qrForm.id && (
              <button
                type="button"
                onClick={() => setQrForm(EMPTY_QR_FORM)}
                className="text-xs text-[#7D7066] hover:text-[#3E332B]"
              >
                取消編輯
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#5C493D] mb-1">快捷標題 *</label>
              <input
                type="text"
                required
                maxLength={40}
                disabled={!canSettings}
                value={qrForm.title}
                onChange={(e) => setQrForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="例如：店內 Wi-Fi 與入口說明"
                data-testid="line-qr-title-input"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C493D] mb-1">斜線代碼（選填）</label>
              <input
                type="text"
                maxLength={20}
                disabled={!canSettings}
                value={qrForm.shortcut}
                onChange={(e) => setQrForm((p) => ({ ...p, shortcut: e.target.value }))}
                placeholder="/wifi"
                data-testid="line-qr-shortcut-input"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C493D] mb-1">分類</label>
              <select
                disabled={!canSettings}
                value={qrForm.category}
                onChange={(e) => setQrForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
              >
                {Object.entries(QR_CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C493D] mb-1">回覆格式</label>
              <select
                disabled={!canSettings}
                value={qrForm.reply_mode}
                onChange={(e) => setQrForm((p) => ({ ...p, reply_mode: e.target.value }))}
                data-testid="line-qr-mode-select"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
              >
                <option value="messages">圖文訊息組合（文字＋最多 4 圖）</option>
                <option value="flex">品牌 Flex 卡片</option>
                <option value="bubbles">多氣泡混搭（最多 5 則＋Quick Reply）</option>
              </select>
            </div>
          </div>

          {qrForm.reply_mode === 'bubbles' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 min-w-0">
                <MultiBubbleListEditor
                  title="多氣泡回覆組合"
                  bubbles={qrForm.bubbles || []}
                  onChangeBubbles={(nextBubbles) => setQrForm((p) => ({ ...p, bubbles: nextBubbles }))}
                  quickReplies={qrForm.quick_replies || []}
                  onChangeQuickReplies={(nextQr) => setQrForm((p) => ({ ...p, quick_replies: nextQr }))}
                  showQuickReplies
                  allowedTypes={['text', 'flex', 'image', 'location', 'sticker']}
                  maxBubbles={5}
                  minBubbles={1}
                  assets={assets}
                  globalTheme={globalCardTheme}
                  disabled={!canSettings}
                  addButtonTestIdPrefix="line-qr-add-bubble"
                  itemTestIdPrefix="line-qr-bubble"
                />
              </div>
              <div className="lg:col-span-5 min-w-0">
                <LineMessageStackPreview
                  testId="line-qr-bubbles-preview"
                  headerLabel="快捷回覆 1:1 聊天室預覽"
                  bubbles={qrForm.bubbles || []}
                  quickReplies={qrForm.quick_replies || []}
                  assets={assets}
                  globalTheme={globalCardTheme}
                />
              </div>
            </div>
          ) : qrForm.reply_mode === 'messages' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#5C493D] mb-1">回覆文字（最多 1000 字）</label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  disabled={!canSettings}
                  value={qrForm.text}
                  onChange={(e) => setQrForm((p) => ({ ...p, text: e.target.value }))}
                  placeholder="輸入常駐回覆文字..."
                  data-testid="line-qr-text-input"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                />
              </div>

              <div>
                <div className="text-xs font-semibold text-[#5C493D] mb-1.5">
                  附加公開素材圖片（已選 {qrForm.asset_ids.length} / 4 張）
                </div>
                {assets?.length ? (
                  <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2">
                    {assets.map((a) => {
                      const selected = qrForm.asset_ids.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          disabled={!canSettings}
                          onClick={() => toggleAssetSelection(a.id)}
                          data-testid={`line-qr-pick-asset-${a.id}`}
                          className={`relative rounded-lg overflow-hidden border text-left transition-all ${
                            selected
                              ? 'border-[#8B5B43] ring-2 ring-[#8B5B43]/30'
                              : 'border-[#DCD2C7] opacity-85 hover:opacity-100'
                          }`}
                        >
                          <img src={a.preview_url} alt={a.title} className="w-full h-16 object-cover bg-[#F3ECE4]" />
                          <div className="px-1.5 py-1 text-[10px] truncate bg-white text-[#3E332B]">{a.title}</div>
                          {selected && (
                            <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#8B5B43] text-white flex items-center justify-center">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs text-[#8E8075]">尚無素材，請於下方「公開素材圖庫」先上傳圖片。</div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5C493D] mb-1">標籤（最多 20 字）</label>
                    <input
                      type="text"
                      maxLength={20}
                      disabled={!canSettings}
                      value={qrForm.flex_tag_text}
                      onChange={(e) => setQrForm((p) => ({ ...p, flex_tag_text: e.target.value }))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5C493D] mb-1">卡片主標題 *</label>
                    <input
                      type="text"
                      maxLength={40}
                      disabled={!canSettings}
                      value={qrForm.flex_title}
                      onChange={(e) => setQrForm((p) => ({ ...p, flex_title: e.target.value }))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5C493D] mb-1">副標題</label>
                  <input
                    type="text"
                    maxLength={60}
                    disabled={!canSettings}
                    value={qrForm.flex_subtitle}
                    onChange={(e) => setQrForm((p) => ({ ...p, flex_subtitle: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5C493D] mb-1">內文 *</label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    disabled={!canSettings}
                    value={qrForm.flex_body_text}
                    onChange={(e) => setQrForm((p) => ({ ...p, flex_body_text: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5C493D] mb-1">頂部封面圖片</label>
                    <select
                      disabled={!canSettings}
                      value={qrForm.flex_hero_asset_id}
                      onChange={(e) => setQrForm((p) => ({ ...p, flex_hero_asset_id: e.target.value }))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                    >
                      <option value="">不附圖</option>
                      {(assets || []).map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5C493D] mb-1">按鈕文字</label>
                    <input
                      type="text"
                      maxLength={20}
                      disabled={!canSettings}
                      value={qrForm.flex_button_label}
                      onChange={(e) => setQrForm((p) => ({ ...p, flex_button_label: e.target.value }))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5C493D] mb-1">按鈕網址（HTTPS）</label>
                    <input
                      type="url"
                      maxLength={500}
                      disabled={!canSettings}
                      value={qrForm.flex_button_url}
                      onChange={(e) => setQrForm((p) => ({ ...p, flex_button_url: e.target.value }))}
                      placeholder="https://..."
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
                    />
                  </div>
                </div>
                <CardStyleOverrideEditor
                  value={qrForm.flex_style || null}
                  globalTheme={globalCardTheme}
                  disabled={!canSettings}
                  testIdPrefix="line-qr-flex-style"
                  onChange={(nextStyle) => setQrForm((p) => ({ ...p, flex_style: nextStyle }))}
                />
              </div>
              <div className="lg:col-span-5">
                <LineFlexPreview
                  tagText={qrForm.flex_tag_text}
                  title={qrForm.flex_title}
                  subtitle={qrForm.flex_subtitle}
                  bodyText={qrForm.flex_body_text}
                  buttonLabel={qrForm.flex_button_label}
                  heroPreviewUrl={selectedHeroAsset?.preview_url || null}
                  sampleRows={[]}
                  theme={globalCardTheme}
                  styleOverride={qrForm.flex_style || null}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE7DE]">
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#5C493D]">
                <span>排序</span>
                <input
                  type="number"
                  disabled={!canSettings}
                  value={qrForm.sort_order}
                  onChange={(e) => setQrForm((p) => ({ ...p, sort_order: Number(e.target.value || 0) }))}
                  className="w-16 px-2 py-1 rounded border border-[#DCD2C7] bg-white"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#3E332B] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canSettings}
                  checked={qrForm.is_active}
                  onChange={(e) => setQrForm((p) => ({ ...p, is_active: e.target.checked }))}
                  className="h-4 w-4 accent-[#8B5B43]"
                />
                <span>啟用中</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!canSettings || qrSaving}
              data-testid="line-qr-submit-btn"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#8B5B43] text-white hover:bg-[#744A35] disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{qrSaving ? '儲存中...' : qrForm.id ? '更新快捷回覆' : '新增快捷回覆'}</span>
            </button>
          </div>
        </form>

        {/* Quick Replies List */}
        <div className="divide-y divide-[#EFE7DE] border border-[#E5DDD4] rounded-xl overflow-hidden">
          {!quickReplies?.length ? (
            <div className="p-6 text-center text-xs text-[#8E8075]">尚未建立任何快捷回覆</div>
          ) : (
            quickReplies.map((qr) => {
              const mj = qr.messages_json || {};
              return (
                <div
                  key={qr.id}
                  data-testid={`line-qr-item-${qr.id}`}
                  className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#3E332B]">{qr.title}</span>
                      {qr.shortcut && (
                        <span className="text-xs px-2 py-0.5 rounded bg-[#EFE7DE] text-[#8B5B43] font-mono">
                          {qr.shortcut}
                        </span>
                      )}
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#F7F1E8] text-[#5C493D]">
                        {QR_CATEGORY_LABELS[qr.category] || qr.category}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded border border-[#DCD2C7] text-[#5C493D]">
                        {qr.reply_mode === 'bubbles'
                          ? `多氣泡×${Array.isArray(mj.bubbles) ? mj.bubbles.length : 0}`
                          : qr.reply_mode === 'flex'
                            ? 'Flex 卡片'
                            : '圖文組合'}
                      </span>
                      {!qr.is_active && (
                        <span className="text-[11px] px-2 py-0.5 rounded bg-gray-100 text-gray-500">已停用</span>
                      )}
                    </div>
                    <div className="text-xs text-[#7D7066] truncate">
                      {qr.reply_mode === 'bubbles'
                        ? (mj.bubbles || []).map((b) => b.title || b.text || b.type).filter(Boolean).join(' / ') || '多氣泡回覆'
                        : qr.reply_mode === 'flex'
                          ? mj.title || mj.body_text
                          : mj.text || '（僅附圖）'}
                    </div>
                    {qr.resolved_assets?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {qr.resolved_assets.map((a) => (
                          <img
                            key={a.id}
                            src={a.preview_url}
                            alt={a.title}
                            className="w-9 h-9 rounded object-cover border border-[#E5DDD4]"
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canSettings}
                      onClick={() => handleToggleQuickReplyActive(qr)}
                      data-testid={`line-qr-toggle-${qr.id}`}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-50"
                    >
                      {qr.is_active ? '停用' : '啟用'}
                    </button>
                    <button
                      type="button"
                      disabled={!canSettings}
                      onClick={() => startEditQuickReply(qr)}
                      data-testid={`line-qr-edit-${qr.id}`}
                      className="p-1.5 rounded-lg border border-[#DCD2C7] text-[#5C493D] hover:bg-[#F7F1E8] disabled:opacity-50"
                      title="編輯"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canSettings}
                      onClick={() => handleDeleteQuickReply(qr.id)}
                      data-testid={`line-qr-delete-${qr.id}`}
                      className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50"
                      title="刪除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Section: Public Asset Library */}
      <div className="rounded-2xl border border-[#E5DDD4] bg-white p-5 space-y-4">
        <div className="pb-3 border-b border-[#EFE7DE]">
          <h2 className="text-base font-bold text-[#3E332B] flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#8B5B43]" />
            <span>公開素材圖庫（常駐保存）</span>
          </h2>
          <p className="text-xs text-[#7D7066] mt-0.5">
            供快捷回覆與常用說明反覆引用，不會受到收件匣臨時圖片保存天數排程清理；單張圖片自動壓縮至 2MB 以內。
          </p>
        </div>

        {assetFeedback && (
          <div
            data-testid="line-asset-feedback"
            className={`rounded-xl px-4 py-2.5 text-xs border ${
              assetFeedback.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-[#E6F4EA] border-[#B7DFC5] text-[#085E2B]'
            }`}
          >
            {assetFeedback.text}
          </div>
        )}

        <form
          onSubmit={handleUploadAsset}
          data-testid="line-asset-upload-form"
          className="rounded-xl border border-[#EFE7DE] bg-[#FDFBF7] p-4 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[160px]">
            <label className="block text-xs font-semibold text-[#5C493D] mb-1">素材名稱 *</label>
            <input
              type="text"
              maxLength={40}
              disabled={!canSettings}
              value={assetTitle}
              onChange={(e) => setAssetTitle(e.target.value)}
              placeholder="例如：5F 電梯入口指引"
              data-testid="line-asset-title-input"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
            />
          </div>

          <div className="w-36">
            <label className="block text-xs font-semibold text-[#5C493D] mb-1">分類</label>
            <select
              disabled={!canSettings}
              value={assetCategory}
              onChange={(e) => setAssetCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCD2C7] bg-white"
            >
              {Object.entries(ASSET_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5C493D] mb-1">選擇圖片 *</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={!canSettings}
              onChange={handlePickAssetFile}
              data-testid="line-asset-file-input"
              className="block text-xs text-[#5C493D] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#DCD2C7] file:bg-white file:text-xs file:font-semibold"
            />
          </div>

          {assetDataUrl && (
            <div className="relative">
              <img src={assetDataUrl} alt="預覽" className="w-12 h-12 rounded-lg object-cover border border-[#DCD2C7]" />
              <button
                type="button"
                onClick={() => setAssetDataUrl('')}
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#3E332B] text-white flex items-center justify-center"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={!canSettings || assetUploading || !assetDataUrl}
            data-testid="line-asset-upload-btn"
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#8B5B43] text-white hover:bg-[#744A35] disabled:opacity-50"
          >
            {assetUploading ? '上傳中...' : '上傳素材'}
          </button>
        </form>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {(assets || []).map((a) => (
            <div
              key={a.id}
              data-testid={`line-asset-card-${a.id}`}
              className="rounded-xl border border-[#E5DDD4] bg-white overflow-hidden flex flex-col"
            >
              <div className="h-28 bg-[#F3ECE4] overflow-hidden">
                <img src={a.preview_url} alt={a.title} className="w-full h-full object-cover" />
              </div>
              <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-bold text-[#3E332B] truncate">{a.title}</div>
                  <div className="text-[11px] text-[#8E8075]">
                    {ASSET_CATEGORY_LABELS[a.category] || a.category} · {Math.max(1, Math.round((a.size || 0) / 1024))} KB
                  </div>
                </div>
                <div className="pt-1.5 flex items-center justify-between gap-2">
                  <span className={`text-[10px] ${a.public_url ? 'text-[#085E2B]' : 'text-amber-700'}`}>
                    {a.public_url ? 'HTTPS 就緒' : '缺 HTTPS 網域'}
                  </span>
                  <button
                    type="button"
                    disabled={!canSettings}
                    onClick={() => handleDeleteAsset(a.id)}
                    data-testid={`line-asset-delete-${a.id}`}
                    className="p-1 rounded border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50"
                    title="刪除素材"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
