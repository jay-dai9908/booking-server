import { Trash2 } from 'lucide-react';
import type { DeletingCouponItem } from './couponsTypes';

export interface DeleteConfirmModalProps {
  deletingItem: DeletingCouponItem | null;
  onClose: () => void;
  onConfirmPromo: () => void;
  onConfirmAddon: () => void;
}

export default function DeleteConfirmModal({
  deletingItem,
  onClose,
  onConfirmPromo,
  onConfirmAddon
}: DeleteConfirmModalProps) {
  if (!deletingItem) return null;

  return (
    <div className="fixed inset-0 z-[160] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} />
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden relative z-10 p-6 text-center animate-in zoom-in-95 duration-200">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
          <Trash2 className="w-6 h-6 stroke-[2.2]" />
        </div>
        <h3 className="font-extrabold text-base text-[#3E332B] mb-1">
          確定要刪除「{deletingItem.item.name}」嗎？
        </h3>
        <p className="text-xs text-[#8C8279] mb-5">
          此操作無法復原。若該卡券曾被使用，建議改為停用而非刪除，以保留歷史記錄。
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 bg-white hover:bg-[#FAF7F2] text-[#6D5D52] text-xs font-bold rounded-xl border border-[#E8DEC8] transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            onClick={deletingItem.type === 'promo' ? onConfirmPromo : onConfirmAddon}
            className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
          >
            確定刪除
          </button>
        </div>
      </div>
    </div>
  );
}
