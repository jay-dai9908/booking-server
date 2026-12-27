// @ts-check
import { mergeCardTheme } from '../cardTheme.js';
import { toTaipeiDateString } from '../../../../../shared/time.js';

const WEEKDAY_ZH_LINE = ['日', '一', '二', '三', '四', '五', '六'];

/**
 * Format booking reference to consistent BK-XXXX-XXXX display.
 * @param {string | null | undefined} ref
 * @returns {string}
 */
export const formatBookingRef = (ref) => {
  if (!ref) return '';
  const str = String(ref);
  if (str.startsWith('BK-') && str.length === 12) return str;
  const clean = str.replace(/[^a-zA-Z0-9]/g, '');
  if (clean.length >= 8) {
    return `BK-${clean.slice(0, 4).toUpperCase()}-${clean.slice(-4).toUpperCase()}`;
  }
  return str;
};

/**
 * Format date string safely as YYYY/MM/DD.
 * @param {Date | string | number | null | undefined} dateVal
 * @returns {string}
 */
export const formatDateStr = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return String(dateVal);
  return toTaipeiDateString(d).replace(/-/g, '/');
};

/**
 * Format Date/ISO input into Taipei MM/DD（週X）HH:mm string.
 * @param {Date | string | number | null | undefined} dtInput
 * @returns {string}
 */
export function formatTaipeiDateTimeZh(dtInput) {
  if (!dtInput) return '';
  const dt = new Date(dtInput);
  if (isNaN(dt.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    hourCycle: 'h23'
  }).formatToParts(dt);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const ymd = `${map.year}-${map.month}-${map.day}`;
  const hourStr = map.hour === '24' ? '00' : map.hour;
  const wkIdx = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  return `${Number(map.month)}/${Number(map.day)}（${WEEKDAY_ZH_LINE[wkIdx]}）${hourStr}:${map.minute}`;
}

/**
 * @typedef {{
 *   label?: string;
 *   value?: string;
 *   color?: string;
 * }} FlexInfoRow
 */

/**
 * @typedef {{
 *   label?: string;
 *   url?: string;
 *   uri?: string;
 *   type?: string;
 *   data?: string;
 *   displayText?: string;
 *   text?: string;
 *   style?: string;
 *   color?: string;
 * }} FlexButtonDef
 */

/**
 * Build a branded Flex Message Bubble for 拾光製所.
 * Strict rule: Never display any seat number (e.g. A1, B2) or split seating phrasing unless allowSeatRow=true.
 * @param {{
 *   title?: string | null;
 *   subtitle?: string | null;
 *   bodyText?: string | null;
 *   infoRows?: FlexInfoRow[];
 *   buttonLabel?: string | null;
 *   buttonUrl?: string | null;
 *   secondaryButtonLabel?: string | null;
 *   secondaryButtonUrl?: string | null;
 *   buttons?: FlexButtonDef[] | null;
 *   tagText?: string | null;
 *   heroUrl?: string | null;
 *   allowSeatRow?: boolean;
 *   theme?: unknown;
 *   styleOverride?: unknown;
 * }} params
 * @returns {Record<string, unknown>}
 */
export const buildBrandFlexMessage = ({
  title,
  subtitle,
  bodyText,
  infoRows = [],
  buttonLabel,
  buttonUrl,
  secondaryButtonLabel,
  secondaryButtonUrl,
  buttons = null,
  tagText,
  heroUrl = null,
  allowSeatRow = false,
  theme = null,
  styleOverride = null
}) => {
  const resolvedTheme = mergeCardTheme(theme, styleOverride);

  const safeInfoRows = infoRows
    .filter((row) => {
      if (!row || !row.label) return false;
      if (allowSeatRow) return true;
      const lowerLabel = String(row.label).toLowerCase();
      if (lowerLabel.includes('座位') || lowerLabel.includes('桌號') || lowerLabel.includes('seat')) {
        return false;
      }
      return true;
    })
    .map((row) => ({
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      contents: [
        {
          type: 'text',
          text: String(row.label),
          size: 'xs',
          color: '#8C8279',
          flex: 4
        },
        {
          type: 'text',
          text: String(row.value),
          size: 'xs',
          color: row.color || resolvedTheme.body_text_color,
          weight: 'bold',
          flex: 6,
          align: 'end',
          wrap: true
        }
      ]
    }));

  /** @type {Record<string, unknown>} */
  const bubbleContents = {
    type: 'bubble',
    size: resolvedTheme.bubble_size,
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: resolvedTheme.header_bg,
      paddingAll: '18px',
      spacing: 'xs',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          contents: [
            {
              type: 'text',
              text: resolvedTheme.brand_text,
              size: 'xxs',
              color: resolvedTheme.header_brand_color,
              weight: 'bold'
            },
            ...(tagText
              ? [
                  {
                    type: 'text',
                    text: tagText,
                    size: 'xxs',
                    color: resolvedTheme.header_brand_color,
                    align: 'end',
                    weight: 'bold'
                  }
                ]
              : [])
          ]
        },
        {
          type: 'text',
          text: title || '會員專屬通知',
          size: 'lg',
          color: resolvedTheme.header_text_color,
          weight: 'bold',
          wrap: true,
          margin: 'sm'
        },
        ...(subtitle
          ? [
              {
                type: 'text',
                text: subtitle,
                size: 'xs',
                color: resolvedTheme.subtitle_color,
                wrap: true
              }
            ]
          : [])
      ]
    },
    body: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: resolvedTheme.body_bg,
      paddingAll: '18px',
      spacing: 'md',
      contents: [
        ...(bodyText
          ? [
              {
                type: 'text',
                text: bodyText,
                size: 'sm',
                color: resolvedTheme.body_text_color,
                wrap: true,
                lineSpacing: '4px'
              }
            ]
          : []),
        ...(safeInfoRows.length > 0
          ? [
              {
                type: 'box',
                layout: 'vertical',
                backgroundColor: resolvedTheme.info_box_bg,
                cornerRadius: '12px',
                paddingAll: '14px',
                spacing: 'sm',
                borderColor: resolvedTheme.info_box_border_color,
                borderWidth: '1px',
                contents: safeInfoRows
              }
            ]
          : [])
      ]
    }
  };

  const customButtons = Array.isArray(buttons)
    ? buttons
        .filter((b) => b && b.label && (b.url || b.uri || b.data || b.text))
        .slice(0, 4)
    : [];

  if (heroUrl && /^https?:\/\//i.test(String(heroUrl).trim())) {
    bubbleContents.hero = {
      type: 'image',
      url: String(heroUrl).trim(),
      size: 'full',
      aspectRatio: '20:13',
      aspectMode: 'cover'
    };
  }

  if (customButtons.length > 0 || (buttonLabel && buttonUrl) || (secondaryButtonLabel && secondaryButtonUrl)) {
    /** @type {Array<Record<string, unknown>>} */
    const footerButtons = [];
    if (customButtons.length > 0) {
      customButtons.forEach((btn, idx) => {
        const label = String(btn.label).trim().slice(0, 20);
        /** @type {Record<string, unknown>} */
        let action;
        if (btn.type === 'postback' && btn.data) {
          action = {
            type: 'postback',
            label,
            data: String(btn.data).slice(0, 300),
            ...(btn.displayText ? { displayText: String(btn.displayText).slice(0, 300) } : {})
          };
        } else if (btn.type === 'message' && btn.text) {
          action = {
            type: 'message',
            label,
            text: String(btn.text).slice(0, 300)
          };
        } else {
          action = {
            type: 'uri',
            label,
            uri: String(btn.uri || btn.url)
          };
        }
        footerButtons.push({
          type: 'button',
          style: btn.style || (idx === 0 ? 'primary' : 'secondary'),
          color: btn.color || (idx === 0 ? resolvedTheme.primary_btn_color : resolvedTheme.secondary_btn_color),
          height: resolvedTheme.button_height,
          action
        });
      });
    } else {
      if (buttonLabel && buttonUrl) {
        footerButtons.push({
          type: 'button',
          style: 'primary',
          color: resolvedTheme.primary_btn_color,
          height: resolvedTheme.button_height,
          action: {
            type: 'uri',
            label: buttonLabel,
            uri: buttonUrl
          }
        });
      }
      if (secondaryButtonLabel && secondaryButtonUrl) {
        footerButtons.push({
          type: 'button',
          style: 'secondary',
          color: resolvedTheme.secondary_btn_color,
          height: resolvedTheme.button_height,
          action: {
            type: 'uri',
            label: secondaryButtonLabel,
            uri: secondaryButtonUrl
          }
        });
      }
    }
    bubbleContents.footer = {
      type: 'box',
      layout: 'vertical',
      backgroundColor: resolvedTheme.body_bg,
      paddingAll: '14px',
      paddingTop: '0px',
      spacing: 'sm',
      contents: footerButtons
    };
  }

  return {
    type: 'flex',
    altText: title || '拾光製所 通知訊息',
    contents: bubbleContents
  };
};
