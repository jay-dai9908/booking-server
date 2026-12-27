// @ts-check

const SNAPSHOT_HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

/**
 * Convert raw LINE asset/media URL into a safe relative preview path when matched.
 * @param {unknown} rawUrl
 * @returns {{ preview_url: string | null; original_url: string | null }}
 */
function toSnapshotPreviewUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return { preview_url: null, original_url: null };
  const trimmed = rawUrl.trim();
  if (!trimmed) return { preview_url: null, original_url: null };
  const match = trimmed.match(/\/api\/line\/(assets|public-media)\/([A-Za-z0-9_-]+)/);
  if (match) {
    return {
      preview_url: `/api/line/${match[1]}/${match[2]}`,
      original_url: trimmed.slice(0, 500)
    };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    const clean = trimmed.slice(0, 500);
    return { preview_url: clean, original_url: clean };
  }
  return { preview_url: null, original_url: null };
}

/**
 * @param {unknown} node
 * @param {string[]} bucket
 * @param {number} [limit]
 */
function collectFallbackTexts(node, bucket, limit = 8) {
  if (!node || bucket.length >= limit) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectFallbackTexts(item, bucket, limit);
    }
    return;
  }
  if (typeof node !== 'object') return;
  const obj = /** @type {Record<string, unknown>} */ (node);
  if (obj.type === 'text' && typeof obj.text === 'string' && obj.text.trim()) {
    bucket.push(obj.text.trim());
    return;
  }
  if (Array.isArray(obj.contents)) {
    collectFallbackTexts(obj.contents, bucket, limit);
  }
}

/**
 * @typedef {{
 *   label: string;
 *   type: string;
 *   uri: string | null;
 *   data: string | null;
 *   text: string | null;
 *   style: 'primary' | 'secondary';
 *   color: string | null;
 *   height: 'sm' | 'md';
 * }} SnapshotButtonWithHeight
 */

/**
 * @param {unknown} node
 * @param {SnapshotButtonWithHeight[]} buttons
 * @param {number} [limit]
 */
function collectFooterButtons(node, buttons, limit = 6) {
  if (!node || buttons.length >= limit) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectFooterButtons(item, buttons, limit);
    }
    return;
  }
  if (typeof node !== 'object') return;
  const obj = /** @type {Record<string, unknown>} */ (node);
  if (obj.type === 'button' && obj.action && typeof obj.action === 'object') {
    const act = /** @type {Record<string, unknown>} */ (obj.action);
    const actType = String(act.type || 'uri');
    buttons.push({
      label: String(act.label || obj.label || '按鈕').slice(0, 40),
      type: actType,
      uri: act.uri ? String(act.uri).slice(0, 500) : null,
      data: act.data ? String(act.data).slice(0, 300) : null,
      text: act.text ? String(act.text).slice(0, 300) : null,
      style: obj.style === 'secondary' ? 'secondary' : 'primary',
      color: typeof obj.color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(obj.color.trim())
        ? obj.color.trim().toUpperCase()
        : null,
      height: obj.height === 'md' ? 'md' : 'sm'
    });
    return;
  }
  if (Array.isArray(obj.contents)) {
    collectFooterButtons(obj.contents, buttons, limit);
  }
}

/**
 * @param {unknown} bubbleInput
 * @param {string} [altText]
 * @returns {Record<string, unknown>}
 */
function extractFlexBubbleSnapshot(bubbleInput, altText = '') {
  if (!bubbleInput || typeof bubbleInput !== 'object') {
    return {
      type: 'flex',
      title: String(altText || '卡片訊息').slice(0, 150),
      subtitle: '',
      tag_text: '',
      body_text: '',
      heroPreviewUrl: null,
      hero_url: null,
      info_rows: [],
      buttons: [],
      style: null
    };
  }

  const bubbleObj = /** @type {Record<string, unknown>} */ (bubbleInput);
  /** @type {Record<string, string>} */
  const style = {};
  if (typeof bubbleObj.size === 'string' && ['kilo', 'mega', 'giga'].includes(bubbleObj.size)) {
    style.bubble_size = bubbleObj.size;
  }

  let brandText = '';
  let tagText = '';
  let title = '';
  let subtitle = '';

  const header = bubbleObj.header && typeof bubbleObj.header === 'object'
    ? /** @type {Record<string, unknown>} */ (bubbleObj.header)
    : null;
  if (header) {
    if (typeof header.backgroundColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(header.backgroundColor.trim())) {
      style.header_bg = header.backgroundColor.trim().toUpperCase();
    }
    const headerContents = Array.isArray(header.contents) ? header.contents : [];
    /** @type {Array<Record<string, unknown>>} */
    const headerTexts = [];
    headerContents.forEach((rawItem, idx) => {
      if (!rawItem || typeof rawItem !== 'object') return;
      const item = /** @type {Record<string, unknown>} */ (rawItem);
      if (idx === 0 && item.type === 'box' && item.layout === 'horizontal' && Array.isArray(item.contents)) {
        const left = item.contents[0] && typeof item.contents[0] === 'object' ? /** @type {Record<string, unknown>} */ (item.contents[0]) : null;
        const right = item.contents[1] && typeof item.contents[1] === 'object' ? /** @type {Record<string, unknown>} */ (item.contents[1]) : null;
        if (left?.type === 'text' && left.text) {
          brandText = String(left.text).trim().slice(0, 40);
          if (typeof left.color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(left.color.trim())) {
            style.header_brand_color = left.color.trim().toUpperCase();
          }
        }
        if (right?.type === 'text' && right.text) {
          tagText = String(right.text).trim().slice(0, 60);
        }
      } else if (item.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
        headerTexts.push(item);
      }
    });

    if (headerTexts.length > 0) {
      title = String(headerTexts[0].text).trim().slice(0, 150);
      const firstColor = headerTexts[0].color;
      if (typeof firstColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(firstColor.trim())) {
        style.header_text_color = firstColor.trim().toUpperCase();
      }
    }
    if (headerTexts.length > 1) {
      subtitle = String(headerTexts[1].text).trim().slice(0, 200);
      const secondColor = headerTexts[1].color;
      if (typeof secondColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(secondColor.trim())) {
        style.subtitle_color = secondColor.trim().toUpperCase();
      }
    }
  }

  if (brandText) style.brand_text = brandText;
  if (!title && altText) {
    title = String(altText).trim().slice(0, 150);
  }

  let heroPreviewUrl = null;
  let heroUrl = null;
  const hero = bubbleObj.hero && typeof bubbleObj.hero === 'object'
    ? /** @type {Record<string, unknown>} */ (bubbleObj.hero)
    : null;
  if (hero?.type === 'image' && hero.url) {
    const urls = toSnapshotPreviewUrl(hero.url);
    heroPreviewUrl = urls.preview_url;
    heroUrl = urls.original_url;
  }

  /** @type {string[]} */
  const bodyTexts = [];
  /** @type {Array<{ label: string; value: string; color?: string }>} */
  const infoRows = [];
  const body = bubbleObj.body && typeof bubbleObj.body === 'object'
    ? /** @type {Record<string, unknown>} */ (bubbleObj.body)
    : null;
  if (body) {
    if (typeof body.backgroundColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(body.backgroundColor.trim())) {
      style.body_bg = body.backgroundColor.trim().toUpperCase();
    }
    const bodyContents = Array.isArray(body.contents) ? body.contents : [];
    for (const rawItem of bodyContents) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = /** @type {Record<string, unknown>} */ (rawItem);
      if (item.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
        bodyTexts.push(item.text.trim());
        if (!style.body_text_color && typeof item.color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(item.color.trim())) {
          style.body_text_color = item.color.trim().toUpperCase();
        }
      } else if (item.type === 'box' && Array.isArray(item.contents)) {
        const horizRows = item.contents.filter(
          (sub) => sub && typeof sub === 'object' && sub.type === 'box' && sub.layout === 'horizontal' && Array.isArray(sub.contents) && sub.contents.length >= 2
        );
        if (horizRows.length > 0 && infoRows.length === 0) {
          if (typeof item.backgroundColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(item.backgroundColor.trim())) {
            style.info_box_bg = item.backgroundColor.trim().toUpperCase();
          }
          if (typeof item.borderColor === 'string' && SNAPSHOT_HEX_COLOR_RE.test(item.borderColor.trim())) {
            style.info_box_border_color = item.borderColor.trim().toUpperCase();
          }
          for (const rowBox of horizRows) {
            if (infoRows.length >= 15) break;
            const textNodes = /** @type {Array<Record<string, unknown>>} */ (
              rowBox.contents.filter((c) => c && typeof c === 'object' && c.type === 'text')
            );
            if (textNodes.length >= 2) {
              const label = String(textNodes[0].text || '').trim().slice(0, 60);
              const value = String(textNodes[1].text || '').trim().slice(0, 240);
              const rowColor = typeof textNodes[1].color === 'string' && SNAPSHOT_HEX_COLOR_RE.test(textNodes[1].color.trim())
                ? textNodes[1].color.trim().toUpperCase()
                : undefined;
              if (label && value) {
                infoRows.push(rowColor ? { label, value, color: rowColor } : { label, value });
              }
            }
          }
        } else {
          /** @type {string[]} */
          const fallback = [];
          collectFallbackTexts(item, fallback, 6);
          if (fallback.length > 0) {
            bodyTexts.push(fallback.join('\n'));
          }
        }
      }
    }
  }

  /** @type {SnapshotButtonWithHeight[]} */
  const buttons = [];
  if (bubbleObj.footer) {
    collectFooterButtons(bubbleObj.footer, buttons, 6);
    if (buttons.length > 0) {
      style.button_height = buttons[0].height === 'md' ? 'md' : 'sm';
      if (buttons[0].color && buttons[0].style === 'primary') {
        style.primary_btn_color = buttons[0].color;
      }
    }
  }

  const cleanButtons = buttons.map(({ height: _h, ...rest }) => rest);

  return {
    type: 'flex',
    title,
    subtitle,
    tag_text: tagText,
    body_text: bodyTexts.join('\n').slice(0, 1200),
    heroPreviewUrl,
    hero_url: heroUrl,
    info_rows: infoRows,
    buttons: cleanButtons,
    style: Object.keys(style).length > 0 ? style : null
  };
}

/**
 * Extract structured bubble & quick_reply snapshots from LINE messages array while keeping all existing summary fields intact.
 * @param {Array<Record<string, unknown>>} [messageList]
 * @param {Record<string, unknown> | null} [existingSummary]
 * @returns {Record<string, unknown> | undefined}
 */
export function extractPayloadSnapshotFromMessages(messageList = [], existingSummary = null) {
  /** @type {Record<string, unknown>} */
  const base = existingSummary && typeof existingSummary === 'object' && !Array.isArray(existingSummary)
    ? { ...existingSummary }
    : {};

  const list = Array.isArray(messageList) ? messageList.slice(0, 5) : [];
  /** @type {Array<Record<string, unknown>>} */
  const extractedBubbles = [];
  /** @type {Array<Record<string, unknown>>} */
  let extractedQuickReplies = [];

  for (const msg of list) {
    if (!msg || typeof msg !== 'object') continue;

    const qrObj = msg.quickReply && typeof msg.quickReply === 'object'
      ? /** @type {{ items?: unknown }} */ (msg.quickReply)
      : null;
    if (Array.isArray(qrObj?.items) && qrObj.items.length > 0) {
      extractedQuickReplies = qrObj.items.slice(0, 13).map((rawItem) => {
        const item = rawItem && typeof rawItem === 'object' ? /** @type {{ action?: Record<string, unknown> }} */ (rawItem) : {};
        const act = item.action && typeof item.action === 'object' ? item.action : {};
        return {
          label: String(act.label || '選項').slice(0, 40),
          type: String(act.type || 'message'),
          text: act.text ? String(act.text).slice(0, 300) : null,
          data: act.data ? String(act.data).slice(0, 300) : null,
          uri: act.uri ? String(act.uri).slice(0, 500) : null
        };
      });
    }

    if (msg.type === 'text') {
      extractedBubbles.push({
        type: 'text',
        text: String(msg.text || '').slice(0, 1500)
      });
    } else if (msg.type === 'image') {
      const urls = toSnapshotPreviewUrl(msg.originalContentUrl || msg.previewImageUrl || '');
      extractedBubbles.push({
        type: 'image',
        preview_url: urls.preview_url,
        original_url: urls.original_url
      });
    } else if (msg.type === 'flex') {
      const contents = msg.contents && typeof msg.contents === 'object'
        ? /** @type {Record<string, unknown>} */ (msg.contents)
        : null;
      const altText = typeof msg.altText === 'string' ? msg.altText : '';
      if (contents?.type === 'carousel' && Array.isArray(contents.contents)) {
        extractedBubbles.push({
          type: 'flex_carousel',
          alt_text: altText.slice(0, 150),
          bubbles: contents.contents.slice(0, 10).map((sub) => extractFlexBubbleSnapshot(sub, altText))
        });
      } else {
        extractedBubbles.push(extractFlexBubbleSnapshot(contents, altText));
      }
    } else if (msg.type === 'location') {
      extractedBubbles.push({
        type: 'location',
        title: String(msg.title || '門市位置').slice(0, 120),
        address: String(msg.address || '').slice(0, 300),
        latitude: msg.latitude ?? null,
        longitude: msg.longitude ?? null
      });
    } else if (msg.type === 'sticker') {
      extractedBubbles.push({
        type: 'sticker',
        packageId: msg.packageId ? String(msg.packageId) : '',
        stickerId: msg.stickerId ? String(msg.stickerId) : ''
      });
    }
  }

  if (Array.isArray(base.bubbles) && base.bubbles.length > 0) {
    base.bubbles = base.bubbles.map((existingB, idx) => {
      const extB = extractedBubbles[idx];
      if (!existingB || typeof existingB !== 'object') return extB || existingB;
      const existingObj = /** @type {Record<string, unknown>} */ (existingB);
      if (!extB || extB.type !== existingObj.type) return existingB;
      return { ...extB, ...existingObj };
    });
  } else if (extractedBubbles.length > 0) {
    base.bubbles = extractedBubbles;
  }

  if ((!Array.isArray(base.quick_replies) || base.quick_replies.length === 0) && extractedQuickReplies.length > 0) {
    base.quick_replies = extractedQuickReplies;
  }

  if (base.bubble_count === undefined && Array.isArray(base.bubbles) && base.bubbles.length > 0) {
    base.bubble_count = base.bubbles.length;
  }

  return Object.keys(base).length > 0 ? base : undefined;
}

/**
 * Summarize outgoing message list for LineMessageLog preview & metadata columns.
 * @param {Array<Record<string, unknown>>} messageList
 * @param {{ messageType?: string; title?: string | null; content?: string | null }} [meta]
 * @returns {{ messageType: string; title: string | null; content: string | null; preview: string }}
 */
export function summarizeMessagesForLog(messageList, meta = {}) {
  const first = messageList[0] || {};
  const messageType = String(meta.messageType || first.type || 'text');
  const firstAlt = typeof first.altText === 'string' ? first.altText : null;
  const title = meta.title || (first.type === 'flex' ? firstAlt : null) || null;
  let content = meta.content ?? null;
  if (content === null) {
    if (first.type === 'text') content = typeof first.text === 'string' ? first.text : '';
    else if (first.type === 'flex') content = firstAlt || title || '[卡片訊息]';
    else content = `[${messageType}]`;
  }
  const previewRaw = String(content || title || `[${messageType}]`).replace(/\s+/g, ' ').trim();
  return {
    messageType,
    title: title ? String(title).slice(0, 200) : null,
    content: content !== null ? String(content) : null,
    preview: previewRaw.slice(0, 120)
  };
}
