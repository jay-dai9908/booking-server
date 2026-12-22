import prisma from '../../prismaClient.js';

export const TEMPLATE_FIELD_LIMITS = {
  title: 100,
  subtitle: 150,
  body_text: 1000,
  tag_text: 40,
  button_label: 20
};

export const GLOBAL_SWITCH_TO_TEMPLATE_KEY = {
  line_auto_notify_booking: 'booking_confirmed',
  line_auto_notify_cancel: 'booking_cancelled',
  line_auto_reminder_regular: 'booking_reminder_1d_regular',
  line_auto_reminder_self: 'booking_reminder_1d_self'
};

export const SAMPLE_TEMPLATE_VARS = {
  name: '王小明',
  booking_ref: 'BK-TEST-0001',
  order_ref: 'ORD-TEST-0001',
  date: '2026/12/25',
  time_range: '14:00-17:00',
  pax: '2',
  equipment_summary: '中板×1',
  total_amount: '900',
  cancelled_by: '門市人員取消',
  store_address: '台北市測試區拼豆街 100 號 5 樓',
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

export const DEFAULT_LINE_TEMPLATES = [
  {
    template_key: 'booking_confirmed',
    name: '預約成立憑證',
    category: 'booking',
    global_switch: 'line_auto_notify_booking',
    description: '一般日預約成立、或半自助當天現金結帳成立時自動發送。',
    default_enabled: false,
    defaults: {
      tag_text: '✅ 預約確認',
      title: '預約成功電子憑證',
      subtitle: '感謝您的預約，我們期待您的蒞臨！',
      body_text: '親愛的 {{name}} 您好：\n您於【拾光製所】的手作時段已預約完成！現場預約保留 15 分鐘，請預留充裕時間前來門市體驗。',
      button_label: '查看 / 管理我的預約'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'date', label: '預約日期' },
      { key: 'time_range', label: '預約時段' },
      { key: 'pax', label: '人數' },
      { key: 'equipment_summary', label: '智能板摘要' },
      { key: 'total_amount', label: '應付金額' }
    ]
  },
  {
    template_key: 'booking_cancelled',
    name: '預約已取消通知',
    category: 'booking',
    global_switch: 'line_auto_notify_cancel',
    description: '顧客或門市人員取消預約時自動發送。',
    default_enabled: false,
    defaults: {
      tag_text: '⚠️ 預約取消',
      title: '預約已取消通知',
      subtitle: '您的預約時段已成功取消釋出',
      body_text: '親愛的 {{name}} 您好：\n您原定於【拾光製所】的預約體驗已取消。若需重新預約其他時段，歡迎隨時點擊下方按鈕線上挑選！',
      button_label: '前往重新線上預約'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'date', label: '預約日期' },
      { key: 'time_range', label: '原時段' },
      { key: 'cancelled_by', label: '取消來源' }
    ]
  },
  {
    template_key: 'booking_reminder_1d_regular',
    name: '一般日預約前 24 小時提醒',
    category: 'reminder',
    global_switch: 'line_auto_reminder_regular',
    description: '距一般日預約開始前 24 小時滾動發送（若於 24 小時內建立則立即補發）。',
    default_enabled: false,
    defaults: {
      tag_text: '🔔 明日預約提醒',
      title: '明日手作預約提醒',
      subtitle: '{{date}} {{time_range}} 期待與您相見',
      body_text: '親愛的 {{name}} 您好：\n提醒您預約於 {{date}} {{time_range}}（{{pax}} 位）蒞臨【拾光製所】手作拼豆！現場預約保留 15 分鐘，若有行程變動歡迎提前透過官方 LINE 告知。',
      button_label: '查看我的預約'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'date', label: '預約日期' },
      { key: 'time_range', label: '預約時段' },
      { key: 'pax', label: '人數' },
      { key: 'store_address', label: '門市地址' },
      { key: 'store_hours_text', label: '營業時間' }
    ]
  },
  {
    template_key: 'booking_reminder_1d_self',
    name: '半自助日預約前 24 小時提醒',
    category: 'reminder',
    global_switch: 'line_auto_reminder_self',
    description: '距已成立之半自助預約開始前 24 小時發送（未對帳待匯款不發）。',
    default_enabled: false,
    defaults: {
      tag_text: '🔔 半自助進場提醒',
      title: '半自助日預約與進場提醒',
      subtitle: '當天 {{open_at}} 起可透過門口報到機進場',
      body_text: '親愛的 {{name}} 您好：\n提醒您預約於 {{date}} {{time_range}}（{{pax}} 位）來訪【拾光製所】半自助時段！\n• 最早 {{open_at}} 起可於「我的預約」開動態進場 QR 或在門口報到機輸入預約人手機號碼進門（截圖無效）。\n• 色豆請至「拼豆牆」取用並倒回原格；作品完成後請連同底板放至「燙豆區」，並於手機使用「選擇作品燙法」或「未完成存版上傳」（{{iron_text}}）。',
      button_label: '打開我的預約 / 進場 QR'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'date', label: '預約日期' },
      { key: 'time_range', label: '預約時段' },
      { key: 'pax', label: '人數' },
      { key: 'open_at', label: '最早進場時間' },
      { key: 'iron_text', label: '熨燙說明' },
      { key: 'store_address', label: '門市地址' }
    ]
  },
  {
    template_key: 'self_prepay_pending',
    name: '半自助預約待匯款通知',
    category: 'self_service',
    global_switch: null,
    description: '半自助預約選擇匯款保留時發送匯款帳號與繳費期限提醒。',
    default_enabled: true,
    defaults: {
      tag_text: '⏳ 半自助預約待付款',
      title: '預約已保留，請在 {{deadline}} 前完成匯款',
      subtitle: '完成匯款並回報末五碼後，預約才算正式成立',
      body_text: '親愛的 {{name}} 您好：\n您於【拾光製所】的半自助時段預約已暫時保留，請於 {{deadline}} 前完成匯款並於頁面回報帳號末五碼；逾時未完成匯款將自動取消。',
      button_label: '查看匯款帳號與回報末五碼'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'date', label: '預約日期' },
      { key: 'time_range', label: '預約時段' },
      { key: 'amount_due', label: '需匯金額' },
      { key: 'deadline', label: '付款期限' }
    ]
  },
  {
    template_key: 'self_prepay_remind',
    name: '半自助匯款催款提醒',
    category: 'self_service',
    global_switch: null,
    description: '後台手動點選提醒未匯款顧客時發送。',
    default_enabled: true,
    defaults: {
      tag_text: '🔔 匯款提醒',
      title: '半自助預約匯款提醒',
      subtitle: '請於 {{deadline}} 前完成匯款並回報末五碼',
      body_text: '親愛的 {{name}} 您好：\n提醒您於【拾光製所】的半自助時段預約尚未完成匯款與末五碼回報，逾時系統將自動取消預約。若已完成匯款或有疑問，可直接在此 LINE 回傳轉帳截圖聯絡我們。',
      button_label: '前往回報末五碼'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'date', label: '預約日期' },
      { key: 'amount_due', label: '需匯金額' },
      { key: 'deadline', label: '付款期限' }
    ]
  },
  {
    template_key: 'self_prepay_verified',
    name: '半自助對帳完成（可進場）',
    category: 'self_service',
    global_switch: null,
    description: '後台完成半自助匯款對帳確認時自動發送。',
    default_enabled: true,
    defaults: {
      tag_text: '✅ 付款已確認',
      title: '付款已確認，半自助預約成立',
      subtitle: '當天 {{open_at}} 起可進場',
      body_text: '親愛的 {{name}} 您好：\n您的半自助時段款項已核對完成！\n• 進場方式：當天 {{open_at}} 起打開「我的預約」動態進場 QR 掃碼（每 5 分鐘換新，截圖無效），或在門口報到機輸入預約人手機號碼（同行友人分開抵達亦適用）。\n• 店內自助：色豆請至「拼豆牆」取用並倒回原格；作品完成後請連同底板放至「燙豆區」，並於手機完成「選擇作品燙法」或「未完成存版」上傳。',
      button_label: '查看預約詳情'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'date', label: '預約日期' },
      { key: 'time_range', label: '預約時段' },
      { key: 'open_at', label: '最早進場時間' }
    ]
  },
  {
    template_key: 'self_prepay_mismatch',
    name: '半自助匯款金額不符通知',
    category: 'self_service',
    global_switch: null,
    description: '後台標記轉帳金額不符時自動發送。',
    default_enabled: true,
    defaults: {
      tag_text: '⚠️ 對帳異常通知',
      title: '匯款金額核對異常通知',
      subtitle: '請確認匯款金額或聯繫拾光製所',
      body_text: '親愛的 {{name}} 您好：\n您回報的半自助時段預約款項與應匯金額不符{{note_suffix}}，請查看預約頁資訊，或可直接在此 LINE 回傳轉帳截圖聯絡我們。',
      button_label: '查看我的預約'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'amount_due', label: '應匯金額' },
      { key: 'note_suffix', label: '說明附註' }
    ]
  },
  {
    template_key: 'self_prepay_expired',
    name: '半自助預約逾期取消通知',
    category: 'self_service',
    global_switch: null,
    description: '半自助預約逾時未付款由系統自動取消時發送。',
    default_enabled: true,
    defaults: {
      tag_text: '⚠️ 預約逾期取消',
      title: '預約已取消（超過付款期限）',
      subtitle: '逾時未完成匯款，預約名額已釋出',
      body_text: '親愛的 {{name}} 您好：\n您預約的半自助時段因超過付款期限未完成匯款，系統已自動取消。{{pass_restored_line}}\n如已匯款或有疑問，可直接在此 LINE 回傳轉帳截圖聯絡我們。',
      button_label: '前往重新線上預約'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'booking_ref', label: '預約編號' },
      { key: 'date', label: '預約日期' },
      { key: 'time_range', label: '預約時段' },
      { key: 'pass_restored_line', label: '卡券退回說明' }
    ]
  },
  {
    template_key: 'self_first_checkin',
    name: '半自助首次進門 3 按鈕引導卡',
    category: 'self_service',
    global_switch: null,
    description: '門口報到機或櫃檯首次替半自助預約報到時發送（附進場條碼、選擇作品燙法、未完成存版按鈕）。',
    default_enabled: true,
    defaults: {
      tag_text: '🎉 歡迎進場',
      title: '報到成功',
      subtitle: '今天可使用到 {{until}}',
      body_text: '1. {{seat_step_line}}\n2. 自助區拿取傳統板與鑷子；色豆請至「拼豆牆」取用，用完請務必倒回原本相同色號的格子。\n3. 作品完成後，請連同底板放至「燙豆區」，並透過下方按鈕使用手機「選擇作品燙法」或「未完成作品・存版上傳」（{{iron_text}}）。',
      button_label: '打開進場條碼'
    },
    variables: [
      { key: 'until', label: '可用截止時間' },
      { key: 'seat_step_line', label: '座位引導文句' },
      { key: 'iron_text', label: '熨燙說明' }
    ]
  },
  {
    template_key: 'shop_deposit_verified',
    name: '商城預購訂金確認',
    category: 'shop',
    global_switch: null,
    description: '商城預購訂單訂金對帳完成時發送。',
    default_enabled: true,
    defaults: {
      tag_text: '🎉 款項對帳完成',
      title: '預購訂金收款成功',
      subtitle: '您的訂金已成功對帳完成！',
      body_text: '親愛的 {{name}} 您好：\n您於【拾光製所】的預購訂單訂金款項已對帳完成！商品抵達門市時我們將第一時間透過 LINE 通知您前來取貨。',
      button_label: '查看我的預購訂單'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'order_ref', label: '預購單號' },
      { key: 'items_summary', label: '預購品項' },
      { key: 'paid_amount', label: '已收訂金' },
      { key: 'balance_amount', label: '待付尾款' }
    ]
  },
  {
    template_key: 'shop_arrival',
    name: '商城商品到貨取件通知',
    category: 'shop',
    global_switch: null,
    description: '商城預購商品到貨標記可取件時發送。',
    default_enabled: true,
    defaults: {
      tag_text: '🎁 到貨取件通知',
      title: '商品已到貨取件通知',
      subtitle: '您預購的商品已送達門市囉！',
      body_text: '親愛的 {{name}} 您好：\n您預購的拼豆商品已備妥抵達門市！{{hours_reminder}}攜帶手機至門市櫃檯出示預購單號取貨，如需確認取貨時段可直接在此 LINE 聯繫我們。',
      button_label: '查看預購單號與取貨詳情'
    },
    variables: [
      { key: 'name', label: '顧客姓名' },
      { key: 'order_ref', label: '預購單號' },
      { key: 'items_summary', label: '到貨品項' },
      { key: 'hours_reminder', label: '營業時間引導' },
      { key: 'store_hours_text', label: '門市營業時間' },
      { key: 'balance_amount', label: '待付尾款' }
    ]
  }
];

export const TEMPLATE_KEY_MAP = new Map(DEFAULT_LINE_TEMPLATES.map((t) => [t.template_key, t]));

/**
 * Safely interpolate {{var_name}} placeholders without throwing on missing keys.
 */
export function renderTemplateString(templateStr, vars = {}) {
  if (templateStr == null) return '';
  const src = String(templateStr);
  const safeVars = vars && typeof vars === 'object' ? vars : {};
  return src.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) => {
    const val = safeVars[key];
    return val === undefined || val === null ? '' : String(val);
  });
}

function clampField(str, maxLen) {
  const s = String(str ?? '').trim();
  if (!maxLen || s.length <= maxLen) return s;
  return s.slice(0, maxLen);
}

/**
 * Resolve merged template (DB override + GlobalSetting switch + defaults) and render with vars.
 */
export async function resolveLineTemplate(templateKey, vars = {}, client = prisma, overrideDraft = null) {
  const def = TEMPLATE_KEY_MAP.get(templateKey);
  if (!def) {
    throw new Error(`Unknown LINE template key: ${templateKey}`);
  }

  let dbRow = null;
  let globalSetting = null;
  if (client && !overrideDraft) {
    try {
      dbRow = await client.lineMessageTemplate?.findUnique?.({
        where: { template_key: templateKey }
      });
    } catch {
      dbRow = null;
    }
  }
  if (client && def.global_switch) {
    try {
      globalSetting = await client.globalSetting?.findUnique?.({
        where: { id: 1 },
        select: { [def.global_switch]: true }
      });
    } catch {
      globalSetting = null;
    }
  }

  const pickVal = (field) => {
    if (overrideDraft && typeof overrideDraft[field] === 'string' && overrideDraft[field].trim()) {
      return overrideDraft[field].trim();
    }
    if (!overrideDraft && dbRow && typeof dbRow[field] === 'string' && dbRow[field].trim()) {
      return dbRow[field].trim();
    }
    return def.defaults[field] || '';
  };

  if (client && overrideDraft && (
    overrideDraft.hero_asset_id === undefined ||
    overrideDraft.style_json === undefined ||
    overrideDraft.extra_bubbles_json === undefined ||
    overrideDraft.quick_replies_json === undefined
  )) {
    try {
      dbRow = await client.lineMessageTemplate?.findUnique?.({
        where: { template_key: templateKey }
      });
    } catch {
      dbRow = null;
    }
  }

  let isEnabled = def.default_enabled;
  if (def.global_switch) {
    if (overrideDraft && typeof overrideDraft.is_enabled === 'boolean') {
      isEnabled = overrideDraft.is_enabled;
    } else if (globalSetting && typeof globalSetting[def.global_switch] === 'boolean') {
      isEnabled = globalSetting[def.global_switch];
    } else if (dbRow && typeof dbRow.is_enabled === 'boolean') {
      isEnabled = dbRow.is_enabled;
    }
  } else if (overrideDraft && typeof overrideDraft.is_enabled === 'boolean') {
    isEnabled = overrideDraft.is_enabled;
  } else if (dbRow && typeof dbRow.is_enabled === 'boolean') {
    isEnabled = dbRow.is_enabled;
  }

  const templateRowDisabled = Boolean(dbRow && dbRow.is_enabled === false);

  const resolvedHeroAssetId = overrideDraft && overrideDraft.hero_asset_id !== undefined
    ? (overrideDraft.hero_asset_id ? Number(overrideDraft.hero_asset_id) : null)
    : (dbRow?.hero_asset_id ?? null);
  const resolvedStyleJson = overrideDraft && overrideDraft.style_json !== undefined
    ? (overrideDraft.style_json || null)
    : (dbRow?.style_json ?? null);
  const resolvedExtraBubbles = overrideDraft && overrideDraft.extra_bubbles_json !== undefined
    ? (Array.isArray(overrideDraft.extra_bubbles_json) ? overrideDraft.extra_bubbles_json : [])
    : (Array.isArray(dbRow?.extra_bubbles_json) ? dbRow.extra_bubbles_json : []);
  const resolvedQuickReplies = overrideDraft && overrideDraft.quick_replies_json !== undefined
    ? (Array.isArray(overrideDraft.quick_replies_json) ? overrideDraft.quick_replies_json : [])
    : (Array.isArray(dbRow?.quick_replies_json) ? dbRow.quick_replies_json : []);

  return {
    template_key: templateKey,
    category: def.category,
    global_switch: def.global_switch || null,
    is_enabled: isEnabled,
    template_row_disabled: templateRowDisabled,
    has_db_override: Boolean(dbRow),
    title: clampField(renderTemplateString(pickVal('title'), vars), TEMPLATE_FIELD_LIMITS.title),
    subtitle: clampField(renderTemplateString(pickVal('subtitle'), vars), TEMPLATE_FIELD_LIMITS.subtitle),
    body_text: clampField(renderTemplateString(pickVal('body_text'), vars), TEMPLATE_FIELD_LIMITS.body_text),
    tag_text: clampField(renderTemplateString(pickVal('tag_text'), vars), TEMPLATE_FIELD_LIMITS.tag_text),
    button_label: clampField(renderTemplateString(pickVal('button_label'), vars), TEMPLATE_FIELD_LIMITS.button_label),
    hero_asset_id: resolvedHeroAssetId,
    style_json: resolvedStyleJson,
    extra_bubbles_json: resolvedExtraBubbles,
    quick_replies_json: resolvedQuickReplies
  };
}

/**
 * Return all 12 templates merged with DB overrides & GlobalSetting switches for Admin UI.
 */
export async function getAllLineTemplatesWithState(client = prisma) {
  const [rows, gs, assets] = await Promise.all([
    client.lineMessageTemplate?.findMany?.().catch(() => []) ?? [],
    client.globalSetting?.findUnique?.({
      where: { id: 1 },
      select: {
        line_auto_notify_booking: true,
        line_auto_notify_cancel: true,
        line_auto_reminder_regular: true,
        line_auto_reminder_self: true
      }
    }).catch(() => null),
    client.lineAsset?.findMany?.({
      select: { id: true, title: true, public_token: true }
    }).catch(() => []) ?? []
  ]);

  const rowMap = new Map((rows || []).map((r) => [r.template_key, r]));
  const assetMap = new Map((assets || []).map((a) => [a.id, a]));

  return DEFAULT_LINE_TEMPLATES.map((def) => {
    const dbRow = rowMap.get(def.template_key) || null;
    const switchEnabled = def.global_switch && gs && typeof gs[def.global_switch] === 'boolean'
      ? gs[def.global_switch]
      : null;

    const isEnabled = switchEnabled !== null
      ? switchEnabled
      : (dbRow ? Boolean(dbRow.is_enabled) : def.default_enabled);

    const heroAssetId = dbRow?.hero_asset_id ?? null;
    const heroAsset = heroAssetId ? assetMap.get(Number(heroAssetId)) : null;

    return {
      template_key: def.template_key,
      name: def.name,
      category: def.category,
      description: def.description,
      global_switch: def.global_switch || null,
      is_enabled: isEnabled,
      title: dbRow?.title || '',
      subtitle: dbRow?.subtitle || '',
      body_text: dbRow?.body_text || '',
      tag_text: dbRow?.tag_text || '',
      button_label: dbRow?.button_label || '',
      hero_asset_id: heroAssetId,
      hero_asset_preview_url: heroAsset ? `/api/line/assets/${heroAsset.public_token}` : null,
      style_json: dbRow?.style_json ?? null,
      extra_bubbles_json: Array.isArray(dbRow?.extra_bubbles_json) ? dbRow.extra_bubbles_json : [],
      quick_replies_json: Array.isArray(dbRow?.quick_replies_json) ? dbRow.quick_replies_json : [],
      defaults: { ...def.defaults },
      variables: def.variables,
      updated_by: dbRow?.updated_by || null,
      updated_at: dbRow?.updated_at || null
    };
  });
}
