import React from 'react';
import {
  ArrowUp,
  ArrowDown,
  Trash2,
  MessageSquare,
  LayoutGrid,
  Image as ImageIcon,
  MapPin,
  Smile,
  X
} from 'lucide-react';
import CardStyleOverrideEditor from './CardStyleOverrideEditor';

export const ALL_BUBBLE_TYPES_META = [
  { type: 'text', label: '文字氣泡', icon: MessageSquare },
  { type: 'flex', label: '互動 Flex 卡', icon: LayoutGrid },
  { type: 'image', label: '素材圖片', icon: ImageIcon },
  { type: 'location', label: '門市地圖', icon: MapPin },
  { type: 'sticker', label: '官方貼圖', icon: Smile }
];

export function createDefaultBubble(type = 'text') {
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
      buttons: [{ type: 'uri', label: '立即線上預約', uri: '{{booking_url}}' }],
      style: null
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

export function sanitizeBubblesForSubmit(bubbles = []) {
  return (bubbles || []).map((b) => {
    if (b.type === 'image') {
      return { type: 'image', asset_id: Number(b.asset_id) || 0 };
    }
    if (b.type === 'flex') {
      return {
        type: 'flex',
        title: b.title || '',
        subtitle: b.subtitle || '',
        tag_text: b.tag_text || '',
        body_text: b.body_text || '',
        hero_asset_id: b.hero_asset_id ? Number(b.hero_asset_id) : null,
        info_rows: Array.isArray(b.info_rows) ? b.info_rows : [],
        buttons: Array.isArray(b.buttons) ? b.buttons : [],
        ...(b.style ? { style: b.style } : {})
      };
    }
    if (b.type === 'location') {
      return {
        type: 'location',
        title: b.title || '',
        address: b.address || '',
        latitude: b.latitude !== '' && b.latitude != null ? Number(b.latitude) : null,
        longitude: b.longitude !== '' && b.longitude != null ? Number(b.longitude) : null
      };
    }
    if (b.type === 'sticker') {
      return {
        type: 'sticker',
        packageId: String(b.packageId || '').trim(),
        stickerId: String(b.stickerId || '').trim()
      };
    }
    return { type: 'text', text: b.text || '' };
  });
}

export default function MultiBubbleListEditor({
  title = '氣泡清單',
  bubbles = [],
  onChangeBubbles,
  quickReplies = [],
  onChangeQuickReplies = null,
  showQuickReplies = false,
  allowedTypes = ['text', 'image', 'location', 'sticker'],
  maxBubbles = 4,
  minBubbles = 0,
  assets = [],
  globalTheme = null,
  varChips = [],
  disabled = false,
  addButtonTestIdPrefix = 'bubble-add',
  itemTestIdPrefix = 'bubble-item'
}) {
  const safeBubbles = Array.isArray(bubbles) ? bubbles : [];
  const safeQuickReplies = Array.isArray(quickReplies) ? quickReplies : [];
  const allowedMeta = ALL_BUBBLE_TYPES_META.filter((m) => allowedTypes.includes(m.type));

  const addBubble = (type) => {
    if (safeBubbles.length >= maxBubbles) return;
    onChangeBubbles([...safeBubbles, createDefaultBubble(type)]);
  };

  const moveBubble = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= safeBubbles.length) return;
    const next = [...safeBubbles];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangeBubbles(next);
  };

  const removeBubble = (idx) => {
    if (safeBubbles.length <= minBubbles) return;
    onChangeBubbles(safeBubbles.filter((_, i) => i !== idx));
  };

  const updateBubble = (idx, patch) => {
    onChangeBubbles(safeBubbles.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#3E332B]">
          {title}（{safeBubbles.length} / {maxBubbles}）
        </span>
        <div className="flex flex-wrap gap-1.5">
          {allowedMeta.map((bm) => {
            const Icon = bm.icon;
            return (
              <button
                key={bm.type}
                type="button"
                disabled={disabled || safeBubbles.length >= maxBubbles}
                onClick={() => addBubble(bm.type)}
                data-testid={`${addButtonTestIdPrefix}-${bm.type}`}
                className="px-2.5 py-1 rounded-lg border border-[#DCD2C7] text-[11px] font-medium text-[#5C493D] bg-white hover:bg-[#F7F1E8] disabled:opacity-40 inline-flex items-center gap-1"
              >
                <Icon className="w-3 h-3" />
                <span>＋{bm.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {safeBubbles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DCD2C7] bg-white px-3 py-3 text-xs text-[#8E8075]">
          目前未附加額外氣泡（可點擊右上方按鈕新增文字、圖片、門市地圖或貼圖，同次推播僅計 1 則額度）。
        </div>
      ) : (
        <div className="space-y-2.5">
          {safeBubbles.map((bubble, bIdx) => (
            <div
              key={bIdx}
              data-testid={`${itemTestIdPrefix}-${bIdx}`}
              className="rounded-xl border border-[#DCD2C7] bg-white p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#8B5B43]">
                  氣泡 #{bIdx + 1}（{ALL_BUBBLE_TYPES_META.find((m) => m.type === bubble.type)?.label || bubble.type}）
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={disabled || bIdx === 0}
                    onClick={() => moveBubble(bIdx, -1)}
                    className="p-1 rounded border border-[#DCD2C7] bg-white disabled:opacity-40"
                    title="上移"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || bIdx === safeBubbles.length - 1}
                    onClick={() => moveBubble(bIdx, 1)}
                    className="p-1 rounded border border-[#DCD2C7] bg-white disabled:opacity-40"
                    title="下移"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || safeBubbles.length <= minBubbles}
                    onClick={() => removeBubble(bIdx)}
                    className="p-1 rounded border border-red-200 text-red-700 bg-white disabled:opacity-40"
                    title="刪除"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {bubble.type === 'text' && (
                <div className="space-y-1.5">
                  <textarea
                    rows={2}
                    disabled={disabled}
                    value={bubble.text || ''}
                    onChange={(e) => updateBubble(bIdx, { text: e.target.value })}
                    placeholder="輸入附加文字內容..."
                    data-testid={`${itemTestIdPrefix}-text-${bIdx}`}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-[#FDFBF7]"
                  />
                  {varChips.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {varChips.map((vc) => (
                        <button
                          key={vc.key}
                          type="button"
                          disabled={disabled}
                          onClick={() => updateBubble(bIdx, { text: `${bubble.text || ''}{{${vc.key}}}` })}
                          className="px-2 py-0.5 rounded bg-[#EFE7DE] text-[#5C493D] text-[10px] font-medium hover:bg-[#E5D7C8]"
                        >
                          {vc.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {bubble.type === 'image' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#5C493D] mb-1">選擇公開素材圖片</label>
                  <select
                    disabled={disabled}
                    value={bubble.asset_id || ''}
                    onChange={(e) => updateBubble(bIdx, { asset_id: e.target.value })}
                    data-testid={`${itemTestIdPrefix}-image-${bIdx}`}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                  >
                    <option value="">-- 請選擇素材圖片 --</option>
                    {(assets || []).map((a) => (
                      <option key={a.id} value={a.id}>
                        #{a.id} {a.title}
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
                      disabled={disabled}
                      value={bubble.title || ''}
                      onChange={(e) => updateBubble(bIdx, { title: e.target.value })}
                      placeholder="卡片主標題 *"
                      data-testid={`${itemTestIdPrefix}-flex-title-${bIdx}`}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                    />
                    <input
                      type="text"
                      disabled={disabled}
                      value={bubble.tag_text || ''}
                      onChange={(e) => updateBubble(bIdx, { tag_text: e.target.value })}
                      placeholder="頂部標籤（選填）"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    disabled={disabled}
                    value={bubble.subtitle || ''}
                    onChange={(e) => updateBubble(bIdx, { subtitle: e.target.value })}
                    placeholder="副標題（選填）"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                  />
                  <select
                    disabled={disabled}
                    value={bubble.hero_asset_id || ''}
                    onChange={(e) => updateBubble(bIdx, { hero_asset_id: e.target.value })}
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
                    disabled={disabled}
                    value={bubble.body_text || ''}
                    onChange={(e) => updateBubble(bIdx, { body_text: e.target.value })}
                    placeholder="卡片內文（選填）"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                  />
                  <CardStyleOverrideEditor
                    value={bubble.style || null}
                    globalTheme={globalTheme}
                    disabled={disabled}
                    testIdPrefix={`${itemTestIdPrefix}-style-${bIdx}`}
                    onChange={(nextStyle) => updateBubble(bIdx, { style: nextStyle })}
                  />
                </div>
              )}

              {bubble.type === 'location' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={disabled}
                    value={bubble.title || ''}
                    onChange={(e) => updateBubble(bIdx, { title: e.target.value })}
                    placeholder="地點名稱（預設拾光製所門市位置）"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                  />
                  <input
                    type="text"
                    disabled={disabled}
                    value={bubble.address || ''}
                    onChange={(e) => updateBubble(bIdx, { address: e.target.value })}
                    placeholder="地址（留空則使用全店門市地址）"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                  />
                </div>
              )}

              {bubble.type === 'sticker' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={disabled}
                    value={bubble.packageId || ''}
                    onChange={(e) => updateBubble(bIdx, { packageId: e.target.value })}
                    placeholder="packageId（數字）"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                  />
                  <input
                    type="text"
                    disabled={disabled}
                    value={bubble.stickerId || ''}
                    onChange={(e) => updateBubble(bIdx, { stickerId: e.target.value })}
                    placeholder="stickerId（數字）"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCD2C7] bg-white"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showQuickReplies && onChangeQuickReplies && (
        <div className="rounded-xl border border-[#EFE7DE] bg-white p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#3E332B]">
              底部 Quick Reply 選項（{safeQuickReplies.length} / 13）
            </span>
            {safeQuickReplies.length < 13 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onChangeQuickReplies([
                    ...safeQuickReplies,
                    { type: 'postback', label: '查詢我的預約', data: 'sg:my_bookings' }
                  ])
                }
                data-testid={`${addButtonTestIdPrefix}-quick-reply`}
                className="text-xs font-semibold text-[#8B5B43] hover:underline disabled:opacity-40"
              >
                ＋新增底部按鈕
              </button>
            )}
          </div>
          {safeQuickReplies.map((qr, qi) => (
            <div
              key={qi}
              className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center bg-[#FDFBF7] p-2 rounded-lg border border-[#E5DDD4]"
            >
              <input
                type="text"
                disabled={disabled}
                value={qr.label || ''}
                onChange={(e) =>
                  onChangeQuickReplies(
                    safeQuickReplies.map((x, xi) => (xi === qi ? { ...x, label: e.target.value } : x))
                  )
                }
                placeholder="按鈕文字"
                className="sm:col-span-4 px-2 py-1 text-[11px] rounded border border-[#DCD2C7] bg-white"
              />
              <select
                disabled={disabled}
                value={qr.type || 'postback'}
                onChange={(e) => {
                  const nt = e.target.value;
                  onChangeQuickReplies(
                    safeQuickReplies.map((x, xi) => {
                      if (xi !== qi) return x;
                      if (nt === 'postback') return { type: 'postback', label: x.label, data: 'sg:today_info' };
                      if (nt === 'uri') return { type: 'uri', label: x.label, uri: '{{booking_url}}' };
                      return { type: 'message', label: x.label, text: x.label || '查詢' };
                    })
                  );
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
                    disabled={disabled}
                    value={qr.data || 'sg:today_info'}
                    onChange={(e) =>
                      onChangeQuickReplies(
                        safeQuickReplies.map((x, xi) => (xi === qi ? { ...x, data: e.target.value } : x))
                      )
                    }
                    className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7] bg-white"
                  >
                    <option value="sg:my_bookings">查詢我的預約</option>
                    <option value="sg:today_info">今日價目與營業</option>
                    <option value="sg:self_guide">半自助日說明</option>
                    <option value="sg:location">門市位置與交通</option>
                    <option value="sg:handoff">轉接真人店員</option>
                  </select>
                ) : qr.type === 'uri' ? (
                  <input
                    type="text"
                    disabled={disabled}
                    value={qr.uri || ''}
                    onChange={(e) =>
                      onChangeQuickReplies(
                        safeQuickReplies.map((x, xi) => (xi === qi ? { ...x, uri: e.target.value } : x))
                      )
                    }
                    placeholder="{{booking_url}}"
                    className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7] bg-white"
                  />
                ) : (
                  <input
                    type="text"
                    disabled={disabled}
                    value={qr.text || ''}
                    onChange={(e) =>
                      onChangeQuickReplies(
                        safeQuickReplies.map((x, xi) => (xi === qi ? { ...x, text: e.target.value } : x))
                      )
                    }
                    placeholder="傳送文字"
                    className="w-full px-2 py-1 text-[11px] rounded border border-[#DCD2C7] bg-white"
                  />
                )}
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChangeQuickReplies(safeQuickReplies.filter((_, xi) => xi !== qi))}
                className="sm:col-span-1 p-1 text-red-700 hover:bg-red-50 rounded justify-self-end"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
