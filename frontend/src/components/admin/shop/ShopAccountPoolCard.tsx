import { CreditCard, Plus } from 'lucide-react';
import type { AdminAccountPoolResponse, OneTimeAccountPoolItem } from '@shared/types/shop.js';

interface ShopAccountPoolCardProps {
  accountPool: OneTimeAccountPoolItem[];
  poolSummary: AdminAccountPoolResponse['summary'];
  batchImportText: string;
  onBatchImportTextChange: (val: string) => void;
  importingPool: boolean;
  onBatchImportPool: () => void;
}

export function ShopAccountPoolCard({
  accountPool,
  poolSummary,
  batchImportText,
  onBatchImportTextChange,
  importingPool,
  onBatchImportPool
}: ShopAccountPoolCardProps) {
  return (
    <div className="bg-white rounded-2xl p-6 border border-[#E8DEC8] shadow-xs space-y-5">
      <div>
        <h3 className="text-base font-black text-[#3E332B] flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-emerald-700" />
          <span>中信社群收款（一次性專屬帳號池）</span>
        </h3>
        <p className="text-xs text-[#8C8279] mt-0.5">
          店長可將中信社群收款產生的多組專屬帳號批次貼於此，顧客下單時系統將自動配發 1 組
        </p>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center text-xs">
        <div className="bg-[#FAF7F2] p-2.5 rounded-xl border border-[#E8DEC8]">
          <span className="text-[#8C8279] block text-[10px]">總組數</span>
          <strong className="font-mono font-black text-sm text-[#3E332B]">{poolSummary.total || 0}</strong>
        </div>
        <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
          <span className="text-emerald-700 block text-[10px]">剩餘可用</span>
          <strong className="font-mono font-black text-sm text-emerald-800">{poolSummary.available || 0}</strong>
        </div>
        <div className="bg-amber-50 p-2.5 rounded-xl border border-amber-200">
          <span className="text-amber-700 block text-[10px]">已配給訂單</span>
          <strong className="font-mono font-black text-sm text-amber-800">{poolSummary.assigned || 0}</strong>
        </div>
        <div className="bg-sg-brown-soft/40 p-2.5 rounded-xl border border-sg-line">
          <span className="text-sg-brown block text-[10px]">已對帳收款</span>
          <strong className="font-mono font-black text-sm text-sg-ink">{poolSummary.used || 0}</strong>
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-bold text-[#6D5D52]">
          📥 批次匯入帳號（一行一組，可直接貼上，支援自動略過重複）：
        </label>
        <textarea
          rows={4}
          value={batchImportText}
          onChange={(e) => onBatchImportTextChange(e.target.value)}
          placeholder={'貼上帳號，格式如：\n822123456789012\n822123456789013,https://ctbc.tw/...,訂金$600專用'}
          className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-mono outline-none focus:border-[#8B5B43]"
        />
        <button
          type="button"
          onClick={onBatchImportPool}
          disabled={importingPool || !batchImportText.trim()}
          className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{importingPool ? '匯入處理中...' : '匯入至一次性收款帳號池'}</span>
        </button>
      </div>

      <div className="max-h-60 overflow-y-auto border border-[#E8DEC8] rounded-xl divide-y divide-[#F5F0EB] text-xs">
        {accountPool.length === 0 ? (
          <div className="p-4 text-center text-[#8C8279]">目前帳號池尚無帳號，請由上方批次匯入</div>
        ) : (
          accountPool.slice(0, 30).map((item) => (
            <div key={item.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-[#FAF7F2]">
              <div>
                <span className="font-mono font-bold text-[#3E332B]">{item.account_number}</span>
                {item.assigned_order_ref && (
                  <span className="ml-2 font-mono text-[10px] text-[#8B5B43]">
                    配給 #{item.assigned_order_ref}
                  </span>
                )}
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  item.status === 'AVAILABLE'
                    ? 'bg-emerald-100 text-emerald-800'
                    : item.status === 'ASSIGNED'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-sg-brown-soft text-sg-brown'
                }`}
              >
                {item.status === 'AVAILABLE' ? '可用' : item.status === 'ASSIGNED' ? '已配給' : '已收款'}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
