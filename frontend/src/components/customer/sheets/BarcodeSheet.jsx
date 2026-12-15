import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Sun, Copy, CheckSquare } from 'lucide-react';
import BottomSheet from '../BottomSheet';
import Button from '../Button';
import { useToast } from '../Toast';
import { generateCode128Svg } from '../../../utils/barcodeHelper';
import { formatBookingRef } from '../../../utils/customer/format';
import { copyTextReliable } from '../../../utils/customer/clipboard';

/**
 * BarcodeSheet (Section 6.14 / Round 50 Item 3)
 * Normal-day check-in displays a standard 2D QR code (`qrcode`) + formatted booking ref;
 * Pass redemption retains Code128 1D barcode.
 */
export default function BarcodeSheet({
  isOpen,
  onClose,
  data,
  bookingRef: bookingRefProp = '',
  summaryText: summaryTextProp = '',
  isPass: isPassProp = false,
  passCode: passCodeProp = '',
  passName: passNameProp = '',
}) {
  const toast = useToast();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [manualCopyMode, setManualCopyMode] = useState(false);
  const manualTextareaRef = useRef(null);

  const bookingRef = data?.ref || data?.bookingRef || bookingRefProp;
  const summaryText = data?.summary || data?.summaryText || summaryTextProp;
  const isPass = data?.isPass !== undefined ? data.isPass : isPassProp;
  const passCode = data?.passCode || passCodeProp;
  const passName = data?.passName || passNameProp;

  const rawCode = isPass ? passCode : bookingRef;
  const formattedCode = isPass ? passCode : formatBookingRef(bookingRef);
  const title = isPass ? '卡券條碼' : '到店 QR';
  const subtitle = isPass ? passName : summaryText;
  const copyBtnText = isPass ? '複製卡券編號' : '複製預約編號';
  const copySuccessToast = isPass ? '已複製卡券編號' : '已複製預約編號';

  useEffect(() => {
    if (!isOpen) {
      setManualCopyMode(false);
    }
    if (!isOpen || isPass || !rawCode) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(String(rawCode), {
      errorCorrectionLevel: 'M',
      margin: 4,
      scale: 16,
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isPass, rawCode]);

  // Request screen wakeLock while barcode / QR is open
  useEffect(() => {
    if (!isOpen) return;
    let wakeLock = null;
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      navigator.wakeLock
        .request('screen')
        .then((w) => {
          wakeLock = w;
        })
        .catch(() => {});
    }
    return () => {
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [isOpen]);

  const handleCopy = async () => {
    if (!formattedCode) return;
    const res = await copyTextReliable(formattedCode);
    if (res.ok) {
      setManualCopyMode(false);
      toast.show(copySuccessToast, { type: 'success' });
    } else {
      setManualCopyMode(true);
    }
  };

  const handleSelectManualCode = () => {
    const el = manualTextareaRef.current;
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
      el.select();
      el.setSelectionRange(0, String(formattedCode || '').length);
    } catch {
      // Ignore selection error
    }
  };

  const barcodeSvgHtml = isPass && rawCode ? generateCode128Svg(rawCode, 64) : '';

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={title}>
      <div className="grid justify-items-center text-center gap-[14px] pb-[10px] min-w-0 w-full">
        {subtitle && (
          <div data-testid="barcode-summary" className="text-[13px] text-sg-muted -mt-1">
            {subtitle}
          </div>
        )}

        <div className="grid w-full justify-items-center gap-2 rounded-[16px] border border-sg-line bg-white px-[14px] pt-4 pb-[10px]">
          {isPass ? (
            barcodeSvgHtml ? (
              <div
                className="max-w-full overflow-hidden flex justify-center [&_svg]:max-w-full [&_svg]:h-[64px]"
                dangerouslySetInnerHTML={{ __html: barcodeSvgHtml }}
              />
            ) : (
              <div className="h-[64px] flex items-center justify-center text-sg-muted">
                無條碼
              </div>
            )
          ) : qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="到店 QR"
              data-testid="checkin-qr-image"
              width={220}
              height={220}
              className="w-[220px] h-[220px] block [image-rendering:pixelated]"
              style={{ imageRendering: 'pixelated' }}
            />
          ) : (
            <div className="h-[220px] w-[220px] flex items-center justify-center text-sg-muted">
              產生 QR 中...
            </div>
          )}
          <div className="font-num font-extrabold text-[18px] tracking-[.08em] text-sg-ink">
            {formattedCode}
          </div>
          {!isPass && (
            <div className="text-[12px] text-sg-muted">
              櫃檯也可以輸入這個編號查詢
            </div>
          )}
        </div>

        <div className="flex items-center gap-[6px] text-[13px] text-sg-muted">
          <Sun className="w-4 h-4 text-sg-muted" />
          <span>請把螢幕調亮，讓櫃檯掃描</span>
        </div>

        <Button
          variant="secondary"
          size="sm"
          icon={<Copy className="w-4 h-4" />}
          onClick={handleCopy}
          className="w-full"
        >
          {copyBtnText}
        </Button>

        {manualCopyMode && (
          <div className="w-full grid gap-2 rounded-[12px] border border-sg-line bg-sg-bg p-3 text-left">
            <div className="text-[12.5px] text-sg-muted">
              目前瀏覽器阻擋自動複製，請點一下方框全選並長按複製
            </div>
            <textarea
              ref={manualTextareaRef}
              data-testid="copy-fallback-textarea"
              readOnly
              value={formattedCode}
              rows={2}
              onClick={handleSelectManualCode}
              onFocus={handleSelectManualCode}
              aria-label={copyBtnText}
              className="w-full rounded-[10px] border border-sg-line bg-white px-3 py-2 text-[16px] font-num font-bold text-sg-ink resize-none focus:border-sg-brown focus:outline-none"
            />
            <Button
              variant="secondary"
              size="sm"
              data-testid="copy-fallback-select-btn"
              icon={<CheckSquare className="w-4 h-4" />}
              onClick={handleSelectManualCode}
              className="w-full"
            >
              一鍵全選
            </Button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
