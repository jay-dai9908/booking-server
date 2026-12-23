/**
 * Frontend utilities for LINE Admin Hub: image compression, event labels, and date formatting.
 */

export const EVENT_TYPE_LABELS = {
  webhook_text: '顧客傳訊（文字）',
  webhook_image: '顧客傳訊（圖片）',
  webhook_postback: '顧客點選按鈕',
  webhook_other: '顧客互動事件',
  webhook_follow: '加入好友',
  webhook_unfollow: '封鎖／取消追蹤',
  admin_reply: '手動回覆',
  quick_reply: '快捷回覆',
  auto_reply: '關鍵字自動回覆',
  manual_push: '後台手動推播',
  manual_booking_card: '重送預約卡片',
  template_test: '範本測試傳送',
  booking_confirm: '預約確認通知',
  booking_confirmed: '預約確認通知',
  booking_cancel: '預約取消通知',
  booking_cancelled: '預約取消通知',
  booking_reminder_1d: '預約 24h 前提醒',
  shop_order_created: '商品預購成立',
  shop_order_ready: '商品可取貨通知',
  shop_deposit_verified: '商品訂金核對完成',
  shop_arrival: '商品到貨可取貨',
  self_payment_pending: '半自助待付款通知',
  self_prepay_pending: '半自助待付款通知',
  self_payment_expired: '半自助逾期取消',
  self_prepay_expired: '半自助逾期取消',
  self_payment_verified: '半自助對帳通過',
  self_prepay_verified: '半自助對帳通過',
  self_payment_abnormal: '半自助對帳異常',
  self_prepay_mismatch: '半自助對帳異常',
  self_payment_reminder: '半自助匯款提醒',
  self_prepay_remind: '半自助匯款提醒',
  self_first_checkin: '半自助報到進門',
  closure_cancel: '公休取消通知'
};

export function getEventTypeLabel(eventType) {
  return EVENT_TYPE_LABELS[eventType] || eventType || '系統訊息';
}

export function formatTaipeiDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(d);
}

/**
 * Compress an uploaded image File into a JPEG Data URL under maxBytes.
 * @param {File} file
 * @param {{ maxEdge?: number, initialQuality?: number, maxBytes?: number }} options
 * @returns {Promise<{ dataUrl: string, name: string, approxBytes: number }>}
 */
export function compressImageFileToDataUrl(
  file,
  { maxEdge = 1280, initialQuality = 0.84, maxBytes = 1.75 * 1024 * 1024 } = {}
) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('未選擇圖片檔案'));
      return;
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (file.type && !allowed.includes(file.type)) {
      reject(new Error('僅支援 JPG、PNG 或 WEBP 格式圖片'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        if (!width || !height) {
          reject(new Error('無法讀取圖片尺寸'));
          return;
        }
        if (width > maxEdge || height > maxEdge) {
          const ratio = Math.min(maxEdge / width, maxEdge / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('瀏覽器不支援畫布壓縮'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = initialQuality;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        let approxBytes = Math.ceil((dataUrl.length - 'data:image/jpeg;base64,'.length) * 0.75);

        while (approxBytes > maxBytes && quality > 0.35) {
          quality = Math.max(0.35, Number((quality - 0.12).toFixed(2)));
          dataUrl = canvas.toDataURL('image/jpeg', quality);
          approxBytes = Math.ceil((dataUrl.length - 'data:image/jpeg;base64,'.length) * 0.75);
        }

        if (approxBytes > 1.95 * 1024 * 1024) {
          reject(new Error('圖片壓縮後仍超過 2MB 上限，請改選較小圖片'));
          return;
        }

        resolve({
          dataUrl,
          name: file.name || 'image.jpg',
          approxBytes
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('圖片載入失敗，請確認檔案未損毀'));
    };
    img.src = objectUrl;
  });
}
