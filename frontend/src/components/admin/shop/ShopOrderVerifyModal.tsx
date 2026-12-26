import { Check, X } from 'lucide-react';
import type { FormEvent } from 'react';
import type { ShopOrder } from '@shared/types/shop.js';
import type { StorePaymentOption } from './shopTypes';

interface VerifyModalProps {
  order: ShopOrder | null;
  storePaymentMethods: StorePaymentOption[];
  verifyPaidAmount: string;
  onVerifyPaidAmountChange: (val: string) => void;
  verifyMethod: string;
  onVerifyMethodChange: (val: string) => void;
  verifyCashReceived: string;
  onVerifyCashReceivedChange: (val: string) => void;
  verifyIsFullPayment: boolean;
  onVerifyIsFullPaymentChange: (checked: boolean) => void;
  verifySendLine: boolean;
  onVerifySendLineChange: (checked: boolean) => void;
  verifyNotFoundConfirm: boolean;
  onVerifyNotFoundConfirmChange: (open: boolean) => void;
  verifyNotFoundNote: string;
  onVerifyNotFoundNoteChange: (val: string) => void;
  verifySubmitting: boolean;
  verifyNotFoundSubmitting: boolean;
  onClose: () => void;
  onSubmitVerify: () => void;
  onSubmitNotFound: (e: FormEvent<HTMLFormElement>) => void;
}

export function ShopOrderVerifyModal({
  order,
  storePaymentMethods,
  verifyPaidAmount,
  onVerifyPaidAmountChange,
  verifyMethod,
  onVerifyMethodChange,
  verifyCashReceived,
  onVerifyCashReceivedChange,
  verifyIsFullPayment,
  onVerifyIsFullPaymentChange,
  verifySendLine,
  onVerifySendLineChange,
  verifyNotFoundConfirm,
  onVerifyNotFoundConfirmChange,
  verifyNotFoundNote,
  onVerifyNotFoundNoteChange,
  verifySubmitting,
  verifyNotFoundSubmitting,
  onClose,
  onSubmitVerify,
  onSubmitNotFound
}: VerifyModalProps) {
  if (!order) return null;

  const balance = Math.max(0, order.balance_amount ?? order.total_amount - (order.paid_amount || 0));

  return (
    <div data-testid="shop-verify-modal" className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in">
        <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
          <h3 className="font-black text-base text-[#3E332B]">✅ 款項對帳確認</h3>
          <button
            type="button"
            disabled={verifySubmitting || verifyNotFoundSubmitting}
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-[#8C8279]">單號：</span>
            <span className="font-mono font-bold text-[#3E332B]">#{order.order_ref}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8C8279]">顧客：</span>
            <span className="font-bold text-[#3E332B]">
              {order.user?.name} ({order.user?.phone})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8C8279]">總額 / 應付訂金：</span>
            <span className="font-bold text-[#8B5B43]">
              總額 NT$ {order.total_amount} / 訂金 NT$ {order.deposit_required}
            </span>
          </div>
          <div className="flex justify-between" data-testid="shop-verify-balance-info">
            <span className="text-[#8C8279]">目前帳況：</span>
            <span className="font-bold text-[#3E332B]">
              已收 NT${order.paid_amount || 0}／尚欠 NT${balance}
            </span>
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#6D5D52] mb-1">這次收到 ($)：</label>
              <input
                type="number"
                data-testid="shop-verify-amount"
                value={verifyPaidAmount}
                onChange={(e) => onVerifyPaidAmountChange(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold text-sm outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#6D5D52] mb-1">付款方式：</label>
              <select
                data-testid="shop-verify-method"
                value={verifyMethod}
                onChange={(e) => onVerifyMethodChange(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold text-sm outline-none bg-white"
              >
                {storePaymentMethods.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          {verifyMethod === 'cash' && (
            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-bold text-[#6D5D52] mb-1">收到現金 ($)：</label>
                <input
                  type="number"
                  value={verifyCashReceived}
                  onChange={(e) => onVerifyCashReceivedChange(e.target.value)}
                  placeholder={verifyPaidAmount || '留空當剛好'}
                  className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold text-sm outline-none"
                />
              </div>
              <div className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] text-xs font-bold flex justify-between">
                <span className="text-[#8C8279]">找零</span>
                <span>
                  NT$ {(() => {
                    const a = Number(verifyPaidAmount) || 0;
                    const r = verifyCashReceived !== '' ? Number(verifyCashReceived) : a;
                    return Math.max(0, r - a);
                  })()}
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="fullPay"
              checked={verifyIsFullPayment}
              onChange={(e) => {
                const checked = e.target.checked;
                onVerifyIsFullPaymentChange(checked);
                if (checked) onVerifyPaidAmountChange(String(balance));
                else onVerifyPaidAmountChange(String(Math.min(balance, order.deposit_required || balance)));
              }}
              className="w-4 h-4 accent-[#8B5B43]"
            />
            <label htmlFor="fullPay" className="text-xs font-bold text-[#3E332B]">
              標記為「本次全額結清剩餘尾款」（尚欠 NT${balance}）
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="sendLine"
              checked={verifySendLine}
              onChange={(e) => onVerifySendLineChange(e.target.checked)}
              className="w-4 h-4 accent-[#8B5B43]"
            />
            <label htmlFor="sendLine" className="text-xs font-bold text-emerald-800">
              同步發送《🎉 訂金對帳成功通知卡》至顧客 LINE
            </label>
          </div>
        </div>

        {verifyNotFoundConfirm ? (
          <form onSubmit={onSubmitNotFound} className="mt-2 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-3">
            <div className="text-xs font-bold text-rose-800">
              二次確認：標記為「已對帳・查無入帳」
            </div>
            <p className="text-[11px] text-rose-700">
              實收將記為 NT$ 0，專屬收款帳號仍會維持綁定保留（待取消訂單並再次查無入帳後再手動釋放）。
            </p>
            <textarea
              rows={2}
              required
              data-testid="shop-verify-not-found-note"
              value={verifyNotFoundNote}
              onChange={(e) => onVerifyNotFoundNoteChange(e.target.value)}
              placeholder="請填寫查帳備註（必填，如：網銀核對當日明細無末五碼入帳）"
              className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs focus:outline-none focus:border-rose-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={verifyNotFoundSubmitting}
                onClick={() => onVerifyNotFoundConfirmChange(false)}
                className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                返回
              </button>
              <button
                type="submit"
                data-testid="shop-verify-not-found-submit"
                disabled={verifyNotFoundSubmitting || !verifyNotFoundNote.trim()}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {verifyNotFoundSubmitting ? '處理中...' : '確認標記查無入帳'}
              </button>
            </div>
          </form>
        ) : (
          <div className="pt-3 flex gap-2 justify-between items-center">
            {(order.paid_amount || 0) === 0 ? (
              <button
                type="button"
                data-testid="shop-verify-not-found-btn"
                disabled={verifySubmitting || verifyNotFoundSubmitting}
                onClick={() => {
                  onVerifyNotFoundConfirmChange(true);
                  onVerifyNotFoundNoteChange('');
                }}
                className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                查無入帳
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={verifySubmitting || verifyNotFoundSubmitting}
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                data-testid="shop-verify-confirm-btn"
                disabled={verifySubmitting || verifyNotFoundSubmitting}
                onClick={onSubmitVerify}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs disabled:opacity-50 inline-flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{verifySubmitting ? '處理中...' : '確認對帳'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface CollectModalProps {
  order: ShopOrder | null;
  storePaymentMethods: StorePaymentOption[];
  collectAmount: string;
  onCollectAmountChange: (val: string) => void;
  collectMethod: string;
  onCollectMethodChange: (val: string) => void;
  collectCashReceived: string;
  onCollectCashReceivedChange: (val: string) => void;
  collectSubmitting: boolean;
  onClose: () => void;
  onSubmitCollect: () => void;
}

export function ShopOrderCollectModal({
  order,
  storePaymentMethods,
  collectAmount,
  onCollectAmountChange,
  collectMethod,
  onCollectMethodChange,
  collectCashReceived,
  onCollectCashReceivedChange,
  collectSubmitting,
  onClose,
  onSubmitCollect
}: CollectModalProps) {
  if (!order) return null;

  return (
    <div data-testid="shop-collect-modal" className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in">
        <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
          <h3 className="font-black text-base text-[#3E332B]">💵 商城訂單收尾款</h3>
          <button
            type="button"
            disabled={collectSubmitting}
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-[#8C8279]">單號：</span>
            <span className="font-mono font-bold text-[#3E332B]">#{order.order_ref}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8C8279]">顧客：</span>
            <span className="font-bold text-[#3E332B]">
              {order.user?.name} ({order.user?.phone})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8C8279]">目前帳況：</span>
            <span className="font-bold text-[#8B5B43]">
              已收 NT${order.paid_amount || 0}／尚欠 NT${order.balance_amount || 0}
            </span>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#6D5D52] mb-1">這次收到 ($)：</label>
              <input
                type="number"
                data-testid="shop-collect-amount"
                value={collectAmount}
                onChange={(e) => onCollectAmountChange(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold text-sm outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#6D5D52] mb-1">付款方式：</label>
              <select
                data-testid="shop-collect-method"
                value={collectMethod}
                onChange={(e) => onCollectMethodChange(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold text-sm outline-none bg-white"
              >
                {storePaymentMethods.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          {collectMethod === 'cash' && (
            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-bold text-[#6D5D52] mb-1">收到現金 ($)：</label>
                <input
                  type="number"
                  data-testid="shop-collect-cash-received"
                  value={collectCashReceived}
                  onChange={(e) => onCollectCashReceivedChange(e.target.value)}
                  placeholder={collectAmount ? `預設剛好 ${collectAmount}` : '留空當剛好'}
                  className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold text-sm outline-none"
                />
              </div>
              <div className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] text-xs font-bold flex justify-between" data-testid="shop-collect-change">
                <span className="text-[#8C8279]">找零</span>
                <span>
                  NT$ {(() => {
                    const a = Number(collectAmount) || 0;
                    const r = collectCashReceived !== '' ? Number(collectCashReceived) : a;
                    return Math.max(0, r - a);
                  })()}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 flex gap-2 justify-end">
          <button
            type="button"
            disabled={collectSubmitting}
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            disabled={collectSubmitting}
            data-testid="shop-collect-confirm-btn"
            onClick={onSubmitCollect}
            className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-xs disabled:opacity-50"
          >
            {collectSubmitting ? '處理中...' : '確認收款'}
          </button>
        </div>
      </div>
    </div>
  );
}
