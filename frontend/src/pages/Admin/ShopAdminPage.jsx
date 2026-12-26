import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardList,
  Landmark,
  Package,
  Palette,
  ShoppingBag
} from 'lucide-react';
import ConfirmPanel from '../../components/admin/ConfirmPanel';
import { ShopBeadColorsTab } from '../../components/admin/shop/ShopBeadColorsTab';
import { ShopOrdersTab } from '../../components/admin/shop/ShopOrdersTab';
import { ShopPaymentsPoolTab } from '../../components/admin/shop/ShopPaymentsPoolTab';
import { ShopProductsTab } from '../../components/admin/shop/ShopProductsTab';
import { getMergedBeadColors } from '../../utils/mardBeadColors';

export default function ShopAdminPage() {
  const [activeTab, setActiveTab] = useState('orders');
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [customBeadColors, setCustomBeadColors] = useState([]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message, type = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const beadColorCount = useMemo(
    () => getMergedBeadColors(customBeadColors).length,
    [customBeadColors]
  );

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-5 border border-[#E8DEC8] shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-[#3E332B] flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#8B5B43]" />
            <span>商品預購、金流對帳與商城管理</span>
          </h2>
          <p className="text-xs text-[#8C8279] mt-0.5">
            管理商品套裝預購單、中信社群收款一次性帳號池、商品圖片與 {beadColorCount} 色拼豆色號表
          </p>
        </div>

        <div className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full bg-[#F5F0EB] p-1 rounded-xl text-xs font-bold text-[#6D5D52] self-stretch lg:self-auto gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`shrink-0 px-3.5 py-2 rounded-lg transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'orders' ? 'bg-[#8B5B43] text-white shadow-xs' : 'hover:text-[#3E332B]'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>預購訂單與對帳</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`shrink-0 px-3.5 py-2 rounded-lg transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'payments' ? 'bg-[#8B5B43] text-white shadow-xs' : 'hover:text-[#3E332B]'
            }`}
          >
            <Landmark className="w-4 h-4" />
            <span>中信帳號池與金流</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`shrink-0 px-3.5 py-2 rounded-lg transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'products' ? 'bg-[#8B5B43] text-white shadow-xs' : 'hover:text-[#3E332B]'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>商品與圖片設定</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bead_colors')}
            className={`shrink-0 px-3.5 py-2 rounded-lg transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'bead_colors' ? 'bg-[#8B5B43] text-white shadow-xs' : 'hover:text-[#3E332B]'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>拼豆色號管理 ({beadColorCount}色)</span>
          </button>
        </div>
      </div>

      {activeTab === 'orders' && (
        <ShopOrdersTab
          showToast={showToast}
          onConfirmDialog={setConfirmDialog}
          onBeadColorsLoaded={setCustomBeadColors}
        />
      )}

      {activeTab === 'payments' && (
        <ShopPaymentsPoolTab
          showToast={showToast}
          onBeadColorsLoaded={setCustomBeadColors}
        />
      )}

      {activeTab === 'products' && <ShopProductsTab showToast={showToast} />}

      {activeTab === 'bead_colors' && (
        <ShopBeadColorsTab
          showToast={showToast}
          onConfirmDialog={setConfirmDialog}
          onBeadColorsChange={setCustomBeadColors}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed top-6 right-6 z-[250] px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-sm font-bold animate-in fade-in slide-in-from-top-4 duration-200 ${
            toast.type === 'error'
              ? 'bg-rose-700 text-white'
              : toast.type === 'success'
                ? 'bg-emerald-700 text-white'
                : 'bg-sg-ink text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
          ) : (
            <Check className="w-4 h-4 flex-shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <ConfirmPanel
        isOpen={Boolean(confirmDialog)}
        onClose={() => setConfirmDialog(null)}
        onConfirm={async () => {
          const fn = confirmDialog?.onConfirm;
          setConfirmDialog(null);
          if (fn) await fn();
        }}
        title={confirmDialog?.title || '確認操作'}
        message={confirmDialog?.message || ''}
        confirmText={confirmDialog?.confirmText || '確認'}
        cancelText="取消"
        danger={confirmDialog?.danger || false}
      />
    </div>
  );
}
