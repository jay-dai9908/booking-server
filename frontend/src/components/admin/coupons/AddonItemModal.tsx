import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { X } from 'lucide-react';
import type { AddonItemDto } from '../../../api/coupons';
import type { AddonFormState } from './couponsTypes';

export interface AddonItemModalProps {
  isOpen: boolean;
  editingAddon: AddonItemDto | null;
  addonForm: AddonFormState;
  setAddonForm: Dispatch<SetStateAction<AddonFormState>>;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export default function AddonItemModal({
  isOpen,
  editingAddon,
  addonForm,
  setAddonForm,
  onClose,
  onSubmit
}: AddonItemModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} />
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden relative z-10 flex flex-col animate-in zoom-in-95 duration-200">
        <div className="px-6 py-4.5 bg-[#FAF7F2] border-b border-[#E8DEC8] flex items-center justify-between">
          <h3 className="font-extrabold text-base text-[#3E332B]">
            {editingAddon ? '編輯加購品項' : '新增加購品項'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#8C8279] hover:text-[#3E332B] rounded-full hover:bg-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-6 space-y-4">
          <div>
            <label className="text-xs font-bold text-[#3E332B] block mb-1">品項名稱 *</label>
            <input
              type="text"
              required
              value={addonForm.name}
              onChange={(e) => setAddonForm({ ...addonForm, name: e.target.value })}
              placeholder="例如: 夜光吊飾扣、專人精緻熨燙服務"
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">單價 (NT$) *</label>
              <input
                type="number"
                required
                min="0"
                value={addonForm.price}
                onChange={(e) => setAddonForm({ ...addonForm, price: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-black text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#3E332B] block mb-1">分類類別</label>
              <select
                value={addonForm.category}
                onChange={(e) => setAddonForm({ ...addonForm, category: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              >
                <option value="charm">吊飾配件 (charm)</option>
                <option value="service">專人服務 (service)</option>
                <option value="other">其他周邊 (other)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#3E332B] block mb-1">排序權重 (越小越靠前)</label>
            <input
              type="number"
              value={addonForm.sort_order}
              onChange={(e) => setAddonForm({ ...addonForm, sort_order: e.target.value })}
              className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#3E332B] pt-1">
            <input
              type="checkbox"
              checked={addonForm.is_active}
              onChange={(e) => setAddonForm({ ...addonForm, is_active: e.target.checked })}
              className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
            />
            <span>上架並顯示於結帳加購按鈕</span>
          </label>

          <div className="pt-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-[#FAF7F2] text-[#6D5D52] text-xs font-bold rounded-xl border border-[#E8DEC8] transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
            >
              {editingAddon ? '儲存變更' : '確認建立品項'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
