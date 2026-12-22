import { safeHttpUrl } from '@shared/safeUrl.js';
import { formatDateShort, formatBookingRef, formatYMD } from './format';

/**
 * Reliable 3-tier text copy helper for HTTP and in-app WebViews (LINE / IG / iOS Safari).
 * 1) navigator.clipboard.writeText only inside window.isSecureContext
 * 2) synchronous hidden read-only <textarea> + setSelectionRange + document.execCommand('copy')
 * 3) returns { ok: false, method: 'none' } so callers can present a selectable fallback sheet
 *
 * @param {string} text
 * @returns {Promise<{ ok: boolean, method: 'clipboard' | 'execCommand' | 'none' }>}
 */
export async function copyTextReliable(text) {
  const str = String(text ?? '');
  if (!str) return { ok: false, method: 'none' };

  if (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(str);
      return { ok: true, method: 'clipboard' };
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document !== 'undefined') {
    const prevFocus = document.activeElement;
    const activeDialog =
      prevFocus && typeof prevFocus.closest === 'function'
        ? prevFocus.closest('dialog[open]')
        : null;
    const container = activeDialog || document.body;

    if (container) {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.setAttribute('aria-hidden', 'true');
      ta.tabIndex = -1;
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '0';
      ta.style.width = '1px';
      ta.style.height = '1px';
      ta.style.padding = '0';
      ta.style.border = 'none';
      ta.style.outline = 'none';
      ta.style.boxShadow = 'none';
      ta.style.background = 'transparent';
      ta.style.fontSize = '16px';
      ta.style.opacity = '0.01';

      container.appendChild(ta);
      let copied = false;
      try {
        ta.focus({ preventScroll: true });
        ta.select();
        ta.setSelectionRange(0, str.length);
        if (typeof document.execCommand === 'function') {
          copied = Boolean(document.execCommand('copy'));
        }
      } catch {
        copied = false;
      } finally {
        if (ta.parentNode) {
          ta.parentNode.removeChild(ta);
        }
        if (prevFocus && typeof prevFocus.focus === 'function') {
          try {
            prevFocus.focus({ preventScroll: true });
          } catch {
            // Ignore focus restoration error
          }
        }
      }

      if (copied) {
        return { ok: true, method: 'execCommand' };
      }
    }
  }

  return { ok: false, method: 'none' };
}

/**
 * Build LINE official share deep link URL (`https://line.me/R/share?text=...`).
 * @param {string} text
 * @returns {string}
 */
export function buildLineShareUrl(text) {
  return `https://line.me/R/share?text=${encodeURIComponent(String(text ?? ''))}`;
}

/**
 * Build standardized companion entry guide message for copying or sharing via LINE.
 * @param {object} r
 * @param {object} globalSettings
 * @param {string} [originOverride]
 * @returns {string}
 */
export function buildCompanionGuideText(r, globalSettings, originOverride = '') {
  if (!r) return '';
  const cleanDate = formatYMD(r.session_date || r.session?.session_date);
  const dateText = cleanDate ? formatDateShort(cleanDate) : cleanDate;
  const addressText = globalSettings?.store_address || '請依預約頁面門市資訊前往';
  const mapUrl = safeHttpUrl(globalSettings?.store_map_url);
  const phoneText = globalSettings?.store_phone ? String(globalSettings.store_phone).trim() : '';
  const arrivalNote = r.is_self_service
    ? `半自助日：最早可於 ${r.self_info?.open_at || r.start_time} 入場。同行友人分開抵達時，請在門口報到機點「輸入手機」，輸入預約人手機號碼即可開門（動態進場 QR 僅限預約人手機使用，截圖會失效；請確認已完成預付對帳）`
    : '一般營業日：到店後向櫃檯報到即可（座位保留 15 分鐘）';

  const origin =
    originOverride ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');

  const guideLines = [
    '【拾光製所｜同行友人進場指南】',
    `日期：${dateText}`,
    `時段：${r.start_time} 到 ${r.end_time}${r.is_unlimited ? '（不限時）' : ''} · ${r.pax} 位`,
    `預約編號：${formatBookingRef(r.booking_ref)}`,
    `門市地址：${addressText}`,
    ...(mapUrl ? [`門市地圖：${mapUrl}`] : []),
    ...(phoneText ? [`門市電話：${phoneText}`] : []),
    `報到說明：${arrivalNote}`,
    ...(r.is_self_service
      ? [
          '店內提醒：豆子請至拼豆牆拿取並倒回原格；作品完成後請連同底板放至燙豆區，並於手機完成「選擇作品燙法」或「未完成存版」上傳。',
          `免登入進店指南：${origin}/guide/self-service`
        ]
      : []),
  ];

  return guideLines.join('\n');
}
