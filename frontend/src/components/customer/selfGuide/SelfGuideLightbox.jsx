import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export default function SelfGuideLightbox({
  open,
  title = '',
  imageUrl = '',
  imageAlt = '',
  caption = '',
  onClose
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      if (!dlg.open) {
        try {
          dlg.showModal();
        } catch {
          // Fallback if browser environment lacks top-layer modal support
        }
      }
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return undefined;
    dlg.setAttribute('closedby', 'any');

    const handleClose = () => {
      onClose?.();
    };
    dlg.addEventListener('close', handleClose);

    // Fallback light-dismiss when native closedby="any" is unavailable
    let cleanupOutside = null;
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (ev) => {
        const r = dlg.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onPointerDown = (ev) => {
        pressedOutside = isOutside(ev);
      };
      const onPointerUp = (ev) => {
        if (pressedOutside && isOutside(ev)) {
          dlg.close();
        }
      };
      dlg.addEventListener('pointerdown', onPointerDown);
      dlg.addEventListener('pointerup', onPointerUp);
      cleanupOutside = () => {
        dlg.removeEventListener('pointerdown', onPointerDown);
        dlg.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dlg.removeEventListener('close', handleClose);
      cleanupOutside?.();
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      data-testid="self-guide-lightbox"
      aria-labelledby={titleId}
      className="sg-lightbox m-auto"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#DFDDD7]">
        <h2 id={titleId} className="m-0 text-[16px] font-bold text-[#1C1A18] leading-snug">
          {title || '實景圖預覽'}
        </h2>
        <form method="dialog" className="m-0 shrink-0">
          <button
            type="submit"
            aria-label="關閉預覽視窗"
            data-testid="self-guide-lightbox-close"
            className="inline-flex items-center gap-1 rounded-[10px] border border-[#C8C4BC] bg-white hover:bg-[#F6EFEA] px-3 py-1.5 min-h-[36px] text-[13px] font-bold text-[#5D2E18]"
          >
            <X className="w-4 h-4" />
            <span>關閉</span>
          </button>
        </form>
      </div>
      <div className="p-4 grid gap-3">
        {imageUrl && (
          <div className="w-full max-h-[75vh] min-h-[240px] flex items-center justify-center rounded-[10px] overflow-hidden border border-[#DFDDD7] bg-[#211F1D]">
            <img
              src={imageUrl}
              alt={imageAlt || title}
              className="max-h-[75vh] w-auto max-w-full object-contain block"
            />
          </div>
        )}
        {caption && (
          <p className="m-0 text-[13.5px] leading-relaxed text-[#524D48]">
            {caption}
          </p>
        )}
      </div>
    </dialog>
  );
}
