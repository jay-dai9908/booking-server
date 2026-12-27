import { useMemo } from 'react';
import { BarChart2, Download } from 'lucide-react';
import Button from '../../customer/Button';
import type { ShopSummaryDto } from '../../../api/accounting';
import { formatMoney, formatMinus } from '../../../utils/format';
import DailyRevenueBarChart from './DailyRevenueBarChart';
import type { FormatPaymentMethodFn } from './accountingTypes';

export interface ShopSummaryTabProps {
  shopSummary: ShopSummaryDto | null;
  loadingShop: boolean;
  dateFrom: string;
  dateTo: string;
  formatPaymentMethod: FormatPaymentMethodFn;
  onDownloadCsv: () => void;
}

export default function ShopSummaryTab({
  shopSummary,
  loadingShop,
  dateFrom,
  dateTo,
  formatPaymentMethod,
  onDownloadCsv
}: ShopSummaryTabProps) {
  const shopDailyData = useMemo(
    () => (shopSummary?.daily || []).map((d) => ({ ...d, revenue: d.net ?? d.income ?? 0 })),
    [shopSummary?.daily]
  );

  const maxShopDaily = useMemo(() => {
    const maxVal = Math.max(0, ...shopDailyData.map((d) => d.revenue ?? 0));
    return maxVal > 0 ? maxVal : 1000;
  }, [shopDailyData]);

  const visibleShopMethods = useMemo(
    () => (shopSummary?.methods || []).filter((m) => m.enabled || (m.count || 0) > 0 || (m.amount || 0) !== 0 || (m.refund_count || 0) > 0),
    [shopSummary?.methods]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-sg-paper border border-sg-line px-4 py-2.5 rounded-2xl text-[12px] text-sg-ink font-medium">
        <span>商城收入不算進上面的營收，交班時商城現金另外一行。</span>
        <Button variant="secondary" size="sm" onClick={onDownloadCsv}>
          <Download className="w-3.5 h-3.5 mr-1" />
          下載商城明細 CSV
        </Button>
      </div>

      {loadingShop && !shopSummary ? (
        <div className="py-12 text-center text-sg-muted text-[13px]">載入商城收入中...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
              <span className="text-sg-muted text-[12px] font-medium block">商城收入</span>
              <div className="text-[24px] font-bold text-sg-ink font-num">
                {formatMoney(shopSummary?.income || 0)}
              </div>
              <span className="text-[11px] text-sg-muted block">
                共 {shopSummary?.charge_count || 0} 筆有效收款
              </span>
            </div>

            <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
              <span className="text-sg-muted text-[12px] font-medium block">商城退款</span>
              <div className="text-[24px] font-bold text-sg-danger font-num">
                {formatMoney(shopSummary?.refunds || 0)}
              </div>
              <span className="text-[11px] text-sg-muted block">
                共 {shopSummary?.refund_count || 0} 筆退款
              </span>
            </div>

            <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
              <span className="text-sg-muted text-[12px] font-medium block">商城淨額</span>
              <div className="text-[24px] font-bold text-sg-sage-ink font-num">
                {formatMoney(shopSummary?.net || 0)}
              </div>
              <span className="text-[11px] text-sg-muted block">
                共 {shopSummary?.order_count || 0} 筆有收款訂單
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {visibleShopMethods.map((m) => (
              <div key={m.key} className="p-3.5 rounded-2xl bg-white border border-sg-line shadow-2xs">
                <span className="text-sg-muted text-[11px] block">
                  {m.label || formatPaymentMethod(m.key)}（{m.count || 0} 筆）
                </span>
                <span className="text-[18px] font-bold text-sg-ink font-num">
                  {formatMoney(m.amount || 0)}
                </span>
                {(m.refund_count || 0) > 0 && (
                  <span className="text-[11px] text-sg-danger block mt-0.5 font-num">
                    退款 {m.refund_count} 筆（{formatMinus(m.refund_amount || 0)}）
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="bg-white p-5 rounded-3xl border border-sg-line shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[15px] font-bold text-sg-ink flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-sg-brown" />
                每日商城收入統計
              </h3>
              <span className="text-[11px] text-sg-muted">
                {dateFrom} 至 {dateTo}
              </span>
            </div>
            <DailyRevenueBarChart
              data={shopDailyData}
              maxVal={maxShopDaily}
              emptyText="此期間無商城收款數據"
            />
          </div>
        </>
      )}
    </div>
  );
}
