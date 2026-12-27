import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus } from 'lucide-react';
import { normalizeMethodKey } from '@shared/paymentMethods.js';
import type { PaymentMethodItem, SettingsFieldErrors } from './settingsTypes';

interface PaymentMethodsSectionProps {
  paymentMethods: PaymentMethodItem[];
  onChangePaymentMethods: (next: PaymentMethodItem[]) => void;
  savedMethodKeys: string[];
  newPaymentMethodLabel: string;
  onChangeNewPaymentMethodLabel: (val: string) => void;
  paymentMethodError: string;
  onChangePaymentMethodError: (val: string) => void;
  fieldErrors: SettingsFieldErrors;
  onAddPaymentMethod: () => void;
}

export function PaymentMethodsSection({
  paymentMethods,
  onChangePaymentMethods,
  savedMethodKeys,
  newPaymentMethodLabel,
  onChangeNewPaymentMethodLabel,
  paymentMethodError,
  onChangePaymentMethodError,
  fieldErrors,
  onAddPaymentMethod
}: PaymentMethodsSectionProps) {
  const [draggedMethodIdx, setDraggedMethodIdx] = useState<number | null>(null);

  return (
    <div className="space-y-3 pt-4 border-t border-gray-200">
      <div>
        <label className="block text-xs font-bold text-gray-700 mb-0.5">現場付款方式清單</label>
        <p
          data-testid="counter-payment-methods-note"
          className="text-xs text-[#6D5D52] bg-[#FAF7F2] border border-[#E8DEC8] rounded-lg px-3 py-2 my-1.5"
        >
          這裡是<strong className="text-[#3E332B]">櫃檯結帳</strong>時店員按的付款方式。顧客線上預購付訂金的方式在『商城管理 → 付款方式』，兩份清單互不影響。
        </p>
        <span className="text-[12px] text-gray-400 block">
          設定現場結帳時可使用的付款方式與顯示順序（最多 12 個）。「現金」固定為「現金」且無法停用；已存檔項目只能停用不可移除。
        </span>
      </div>

      <div className="space-y-2 max-w-xl" data-testid="payment-methods-list">
        {paymentMethods.map((pm, idx) => {
          const isCash = normalizeMethodKey(pm.key) === 'cash';
          const isUnsavedNew = !savedMethodKeys.includes(pm.key);
          return (
            <div
              key={pm.key}
              draggable
              onDragStart={() => setDraggedMethodIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedMethodIdx === null || draggedMethodIdx === idx) return;
                const items = [...paymentMethods];
                const [moved] = items.splice(draggedMethodIdx, 1);
                items.splice(idx, 0, moved);
                onChangePaymentMethods(items);
                setDraggedMethodIdx(null);
              }}
              data-testid={`payment-method-row-${pm.key}`}
              className="flex flex-wrap sm:flex-nowrap items-center justify-between p-3 bg-[#FAF7F2] rounded-xl border border-[#E8DEC8] hover:border-[#8B5B43] transition gap-2 sm:gap-3"
            >
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                <span className="cursor-grab text-gray-400 hover:text-gray-600 shrink-0" title="拖曳排序">
                  <GripVertical className="w-4 h-4" />
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => {
                      if (idx > 0) {
                        const items = [...paymentMethods];
                        [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]];
                        onChangePaymentMethods(items);
                      }
                    }}
                    className="p-1 text-gray-400 hover:text-[#8B5B43] disabled:opacity-30 disabled:hover:text-gray-400 transition"
                    title="往上移"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === paymentMethods.length - 1}
                    onClick={() => {
                      if (idx < paymentMethods.length - 1) {
                        const items = [...paymentMethods];
                        [items[idx + 1], items[idx]] = [items[idx], items[idx + 1]];
                        onChangePaymentMethods(items);
                      }
                    }}
                    className="p-1 text-gray-400 hover:text-[#8B5B43] disabled:opacity-30 disabled:hover:text-gray-400 transition"
                    title="往下移"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
                {isCash ? (
                  <span className="text-sm font-bold text-[#3E332B]">現金</span>
                ) : (
                  <input
                    type="text"
                    maxLength={12}
                    value={pm.label}
                    data-testid={`payment-method-label-${pm.key}`}
                    onChange={(e) => {
                      onChangePaymentMethodError('');
                      const updated = [...paymentMethods];
                      updated[idx] = { ...updated[idx], label: e.target.value };
                      onChangePaymentMethods(updated);
                    }}
                    className="min-w-0 flex-1 max-w-[160px] px-2.5 py-1 bg-white border border-[#E8DEC8] rounded-lg text-sm font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  />
                )}
                <span className="text-[11px] font-mono text-gray-400 shrink-0">{pm.key}</span>
                {isCash && (
                  <span className="text-[12px] bg-[#E8DEC8]/60 text-[#8B5B43] font-bold px-1.5 py-0.5 rounded shrink-0">
                    固定開啟
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isUnsavedNew && !isCash && (
                  <button
                    type="button"
                    data-testid={`payment-method-remove-${pm.key}`}
                    onClick={() => {
                      onChangePaymentMethodError('');
                      onChangePaymentMethods(paymentMethods.filter((_, i) => i !== idx));
                    }}
                    className="text-xs font-bold text-red-600 hover:text-red-700 px-2 py-1 rounded-lg hover:bg-red-50 transition"
                  >
                    移除
                  </button>
                )}
                <label className={`relative inline-flex items-center ${isCash ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} shrink-0`}>
                  <input
                    type="checkbox"
                    checked={isCash ? true : Boolean(pm.enabled)}
                    disabled={isCash}
                    data-testid={`payment-method-toggle-${pm.key}`}
                    onChange={(e) => {
                      if (isCash) return;
                      const updated = [...paymentMethods];
                      updated[idx] = { ...updated[idx], enabled: e.target.checked };
                      onChangePaymentMethods(updated);
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      <div className="max-w-xl pt-1 space-y-1.5">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            maxLength={12}
            value={newPaymentMethodLabel}
            onChange={(e) => {
              onChangePaymentMethodError('');
              onChangeNewPaymentMethodLabel(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddPaymentMethod();
              }
            }}
            placeholder="輸入新付款方式名稱（1～12 字，如：街口）"
            data-testid="new-payment-method-input"
            className="min-w-0 flex-1 px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
          />
          <button
            type="button"
            data-testid="add-payment-method-btn"
            onClick={onAddPaymentMethod}
            disabled={paymentMethods.length >= 12}
            className="shrink-0 px-3.5 py-2 bg-[#FAF7F2] hover:bg-[#F2EAE0] border border-[#E8DEC8] text-[#8B5B43] font-bold rounded-xl text-xs flex items-center gap-1 transition disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新增付款方式</span>
          </button>
        </div>
        {(paymentMethodError || fieldErrors.payment_methods_json) && (
          <p className="text-xs font-bold text-red-600" data-testid="payment-method-error">
            {paymentMethodError || fieldErrors.payment_methods_json}
          </p>
        )}
      </div>
    </div>
  );
}
