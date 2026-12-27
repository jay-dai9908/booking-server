import { useMemo } from 'react';
import { BarChart2 } from 'lucide-react';
import type {
  AccountingMethodStat,
  AccountingSummaryDto,
  DailyRevenuePointDto
} from '../../../api/accounting';
import { formatMoney, formatMinus } from '../../../utils/format';
import DailyRevenueBarChart from './DailyRevenueBarChart';
import type { FormatPaymentMethodFn } from './accountingTypes';

export interface OverviewTabProps {
  summary: AccountingSummaryDto | null;
  dailyRevenue: DailyRevenuePointDto[];
  visibleSummaryMethods: AccountingMethodStat[];
  dateFrom: string;
  dateTo: string;
  formatPaymentMethod: FormatPaymentMethodFn;
}

export default function OverviewTab({
  summary,
  dailyRevenue,
  visibleSummaryMethods,
  dateFrom,
  dateTo,
  formatPaymentMethod
}: OverviewTabProps) {
  const paidOrdersCount = summary?.paid_booking_count ?? 0;
  const avgTicket = summary?.avg_ticket ?? 0;

  const dailyRevenueData = useMemo(
    () => (dailyRevenue || []).map((d) => ({ ...d, revenue: d.net ?? d.revenue ?? 0 })),
    [dailyRevenue]
  );

  const maxDailyRev = useMemo(() => {
    const maxVal = Math.max(0, ...dailyRevenueData.map((d) => d.revenue ?? 0));
    return maxVal > 0 ? maxVal : 1000;
  }, [dailyRevenueData]);

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Top 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
          <span className="text-sg-muted text-[12px] font-medium block">期間實收淨額</span>
          <div className="text-[24px] font-bold text-sg-ink font-num">
            {formatMoney(summary?.net_revenue ?? 0)}
          </div>
          <span className="text-[11px] text-sg-sage-ink block font-medium">
            已扣除退款 {formatMoney(summary?.total_refunds || 0)}
          </span>
        </div>

        <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
          <span className="text-sg-muted text-[12px] font-medium block">預期收益（已預約未結帳）</span>
          <div className="text-[24px] font-bold text-sg-brown font-num">
            {formatMoney(summary?.unpaid?.amount ?? 0)}
          </div>
          <span className="text-[11px] text-sg-muted block">
            共 {summary?.unpaid?.count || 0} 組預約未結帳
            {(summary?.unpaid?.no_show_count || 0) > 0 && `（另 ${summary?.unpaid?.no_show_count} 組未到未列入）`}
          </span>
        </div>

        <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-1">
          <span className="text-sg-muted text-[12px] font-medium block">平均客單價 (客組)</span>
          <div className="text-[24px] font-bold text-sg-ink font-num">
            {formatMoney(avgTicket)}
          </div>
          <span className="text-[11px] text-sg-muted block">
            共 {paidOrdersCount} 組已結帳
          </span>
        </div>
      </div>

      {/* Daily Revenue Bar Chart (SVG) */}
      <div className="p-4 rounded-3xl bg-white border border-sg-line shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-sg-brown" />
            <h3 className="text-[14px] font-bold text-sg-ink">每日營收趨勢</h3>
          </div>
          <span className="text-[12px] text-sg-muted font-medium">
            {dateFrom} 至 {dateTo}
          </span>
        </div>

        <DailyRevenueBarChart
          data={dailyRevenueData}
          maxVal={maxDailyRev}
          emptyText="此期間無營收數據"
        />
      </div>

      {/* Payment Method Breakdown Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {visibleSummaryMethods.map((m) => (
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
        <div className="p-3.5 rounded-2xl bg-white border border-sg-line shadow-2xs">
          <span className="text-sg-muted text-[11px] block">卡券折抵額（不計入營收）</span>
          <span className="text-[18px] font-bold text-sg-brown font-num">
            {formatMoney(summary?.pass_value || 0)}
          </span>
          {(summary?.pass_refunds?.count || 0) > 0 && (
            <span className="text-[11px] text-sg-muted block mt-0.5">
              卡券退回 {summary?.pass_refunds?.count} 筆（不計入營收）
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
