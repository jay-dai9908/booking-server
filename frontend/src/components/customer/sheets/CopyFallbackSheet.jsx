import React, { useRef } from 'react';
import { CheckSquare, Share2 } from 'lucide-react';
import BottomSheet from '../BottomSheet';
import Button from '../Button';
import { buildLineShareUrl } from '../../../utils/customer/clipboard';

export default function CopyFallbackSheet({
  isOpen,
  onClose,
  title = '請手動複製',
  text = '',
  lineShareText = '',
}) {
  const textareaRef = useRef(null);

  const handleSelectAll = () => {
    const el = textareaRef.current;
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
      el.select();
      el.setSelectionRange(0, String(text || '').length);
    } catch {
      // Ignore selection error
    }
  };

  const lineCount = Math.min(10, Math.max(2, String(text || '').split('\n').length + 1));

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={title}>
      <div className="grid gap-3 pb-2 min-w-0">
        <p className="m-0 text-[13px] text-sg-muted leading-relaxed">
          目前瀏覽器阻擋自動複製，請點一下方框全選並長按複製
        </p>

        <textarea
          ref={textareaRef}
          data-testid="copy-fallback-textarea"
          readOnly
          value={text}
          rows={lineCount}
          onClick={handleSelectAll}
          onFocus={handleSelectAll}
          aria-label={title}
          className="w-full rounded-[12px] border-[1.5px] border-sg-line bg-white p-3 text-[16px] leading-relaxed text-sg-ink font-num focus:border-sg-brown focus:outline-none resize-none"
        />

        <div className="grid gap-2">
          <Button
            variant="secondary"
            size="sm"
            data-testid="copy-fallback-select-btn"
            icon={<CheckSquare className="w-4 h-4" />}
            onClick={handleSelectAll}
            className="w-full"
          >
            一鍵全選
          </Button>

          {lineShareText && (
            <a
              href={buildLineShareUrl(lineShareText)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="copy-fallback-line-share-btn"
              className="w-full min-h-[44px] rounded-[12px] bg-[#085E2B] hover:bg-[#054921] text-white text-[14px] font-bold px-4 py-2.5 inline-flex items-center justify-center gap-2 no-underline"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>直接用 LINE 傳給朋友</span>
            </a>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
