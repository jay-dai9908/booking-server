import { Printer, MoreVertical } from 'lucide-react';
import Button from '../../customer/Button';
import { isPrintGloballyEnabled } from '../../../utils/sunmiPrinter';

export interface CheckoutFooterBarProps {
  unpaidCount: number;
  netDue: number;
  hasConflict: boolean;
  canMoneyWrite: boolean;
  isPrintingSplit: boolean;
  showMobileMoreMenu: boolean;
  onToggleMoreMenu: () => void;
  onCloseMoreMenu: () => void;
  onOpenCollect: () => void;
  onOpenSplitCollect: () => void;
  onOpenPreview: () => void;
  onPrintSplitSlips: () => void;
  onOpenWaiveModal: () => void;
  onOpenOverrideModal: () => void;
  onOpenPassCenter: () => void;
  onOpenMarkUnpaidModal: () => void;
}

export function CheckoutFooterBar({
  unpaidCount,
  netDue,
  hasConflict,
  canMoneyWrite,
  isPrintingSplit,
  showMobileMoreMenu,
  onToggleMoreMenu,
  onCloseMoreMenu,
  onOpenCollect,
  onOpenSplitCollect,
  onOpenPreview,
  onPrintSplitSlips,
  onOpenWaiveModal,
  onOpenOverrideModal,
  onOpenPassCenter,
  onOpenMarkUnpaidModal
}: CheckoutFooterBarProps) {
  const printEnabled = isPrintGloballyEnabled();

  return (
    <div className="p-3 sm:p-4 border-t border-sg-line bg-white">
      {/* Mobile bottom bar (< 768px, Spec 4 & 6.11) */}
      <div className="md:hidden flex items-center justify-between gap-2">
        <div>
          <span className="text-[12px] font-bold text-sg-ink whitespace-nowrap">
            {unpaidCount} 位 · 應收{' '}
            <span data-testid="workbench-net-due-mobile" className="text-[16px] text-sg-brown font-num font-bold">
              NT${netDue}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSplitCollect}
            disabled={hasConflict}
            className="text-[12px] font-bold text-sg-brown hover:underline disabled:opacity-40 whitespace-nowrap px-1"
          >
            分開收款
          </button>

          <div className="relative">
            <button
              type="button"
              data-testid="workbench-more-btn"
              onClick={onToggleMoreMenu}
              className="p-1.5 rounded-xl border border-sg-line hover:bg-sg-paper text-sg-muted hover:text-sg-ink"
              aria-label="更多動作"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showMobileMoreMenu && (
              <div
                className="absolute bottom-full right-0 mb-2 w-44 bg-white rounded-2xl shadow-xl border border-sg-line p-1.5 text-left z-30 space-y-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => { onCloseMoreMenu(); onOpenPreview(); }}
                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper rounded-xl"
                >
                  預覽總單
                </button>
                {printEnabled && (
                  <button
                    type="button"
                    data-testid="mobile-print-split-slips-btn"
                    onClick={() => { onCloseMoreMenu(); onPrintSplitSlips(); }}
                    className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper rounded-xl"
                  >
                    印分單
                  </button>
                )}
                {canMoneyWrite && (
                  <button
                    type="button"
                    onClick={() => { onCloseMoreMenu(); onOpenWaiveModal(); }}
                    disabled={unpaidCount === 0}
                    className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-danger hover:bg-sg-danger-soft rounded-xl disabled:opacity-40"
                  >
                    免收（招待）
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { onCloseMoreMenu(); onOpenOverrideModal(); }}
                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-brown hover:bg-sg-brown-soft rounded-xl"
                >
                  直接改應收金額
                </button>
                <button
                  type="button"
                  onClick={() => { onCloseMoreMenu(); onOpenPassCenter(); }}
                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper rounded-xl"
                >
                  卡券中心
                </button>
                {canMoneyWrite ? (
                  <button
                    type="button"
                    data-testid="workbench-mark-unpaid-btn"
                    onClick={() => { onCloseMoreMenu(); onOpenMarkUnpaidModal(); }}
                    className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-danger hover:bg-sg-danger-soft rounded-xl"
                  >
                    標記未結帳
                  </button>
                ) : (
                  <div className="px-3 py-1.5 text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</div>
                )}
              </div>
            )}
          </div>

          <Button
            data-testid="workbench-collect-btn"
            variant="primary"
            size="md"
            className="whitespace-nowrap font-bold"
            onClick={onOpenCollect}
            disabled={unpaidCount === 0 || hasConflict}
          >
            收款
          </Button>
        </div>
      </div>

      {/* Desktop bottom bar (>= 768px) */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onOpenPreview} className="whitespace-nowrap">
            <Printer className="w-4 h-4 mr-1 text-sg-muted" />
            預覽總單
          </Button>
          {printEnabled && (
            <Button
              variant="secondary"
              size="sm"
              data-testid="print-split-slips-btn"
              onClick={onPrintSplitSlips}
              loading={isPrintingSplit}
              className="whitespace-nowrap"
            >
              <Printer className="w-4 h-4 mr-1 text-sg-muted" />
              印分單
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenSplitCollect}
            disabled={hasConflict}
            className="whitespace-nowrap"
          >
            分開收款
          </Button>
          {canMoneyWrite ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenWaiveModal}
              disabled={unpaidCount === 0 || hasConflict}
              className="whitespace-nowrap"
            >
              免收（招待）
            </Button>
          ) : (
            <span className="text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</span>
          )}
          <div className="relative">
            <button
              type="button"
              data-testid="workbench-more-btn-desktop"
              onClick={onToggleMoreMenu}
              className="p-2 rounded-xl border border-sg-line hover:bg-sg-paper text-sg-muted hover:text-sg-ink transition"
              aria-label="更多動作"
              title="更多動作"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showMobileMoreMenu && (
              <div
                className="absolute bottom-full left-0 mb-2 w-44 bg-white rounded-2xl shadow-xl border border-sg-line p-1.5 text-left z-30 space-y-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => { onCloseMoreMenu(); onOpenOverrideModal(); }}
                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-brown hover:bg-sg-brown-soft rounded-xl"
                >
                  直接改應收金額
                </button>
                <button
                  type="button"
                  onClick={() => { onCloseMoreMenu(); onOpenPassCenter(); }}
                  className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-ink hover:bg-sg-paper rounded-xl"
                >
                  卡券中心
                </button>
                {canMoneyWrite ? (
                  <button
                    type="button"
                    data-testid="workbench-mark-unpaid-btn-desktop"
                    onClick={() => { onCloseMoreMenu(); onOpenMarkUnpaidModal(); }}
                    className="w-full text-left px-3 py-1.5 text-[12px] font-bold text-sg-danger hover:bg-sg-danger-soft rounded-xl"
                  >
                    標記未結帳
                  </button>
                ) : (
                  <div className="px-3 py-1.5 text-[11px] text-sg-muted">退款與作廢需要帳務或預約權限</div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <span className="text-[11px] text-sg-muted block">未收 {unpaidCount} 位</span>
            <span data-testid="workbench-net-due" className="text-[16px] font-bold text-sg-ink font-num">NT${netDue}</span>
          </div>
          <Button
            data-testid="workbench-collect-btn"
            variant="primary"
            size="md"
            className="whitespace-nowrap font-bold"
            onClick={onOpenCollect}
            disabled={unpaidCount === 0 || hasConflict}
          >
            收款
          </Button>
        </div>
      </div>
    </div>
  );
}
