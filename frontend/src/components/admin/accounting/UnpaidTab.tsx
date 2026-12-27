import StatusPill from '../../admin/StatusPill';
import Button from '../../customer/Button';
import type { UnpaidReservationDto } from '../../../api/accounting';
import { formatBookingRef } from '../../../utils/admin/floorSelectors';
import { formatMoney } from '../../../utils/format';

export interface UnpaidTabProps {
  unpaidList: UnpaidReservationDto[];
  unpaidNoShowCount: number;
  loadingUnpaid: boolean;
  onOpenCheckout: (bookingRef: string) => void;
}

export default function UnpaidTab({
  unpaidList,
  unpaidNoShowCount,
  loadingUnpaid,
  onOpenCheckout
}: UnpaidTabProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-sg-muted">
        <span>下列預約訂單尚未完成全額結帳（已扣除卡券折抵價值），點選「結帳」可立即開啟結帳工作台。</span>
        {unpaidNoShowCount > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-sg-paper border border-sg-line text-sg-ink font-medium">
            另有 {unpaidNoShowCount} 組未到預約未列入未結清
          </span>
        )}
      </div>

      <div className="bg-white rounded-3xl border border-sg-line overflow-hidden shadow-xs">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
              <th className="py-2.5 px-3 font-semibold">日期</th>
              <th className="py-2.5 px-3 font-semibold">單號</th>
              <th className="py-2.5 px-3 font-semibold">顧客</th>
              <th className="py-2.5 px-2 font-semibold">人數</th>
              <th className="py-2.5 px-2 font-semibold">狀態</th>
              <th className="py-2.5 px-3 font-semibold text-right">卡券折抵</th>
              <th className="py-2.5 px-3 font-semibold text-right">未收金額</th>
              <th className="py-2.5 px-3 font-semibold text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sg-line">
            {loadingUnpaid ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-sg-muted">載入未結追蹤中...</td>
              </tr>
            ) : unpaidList.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-sg-muted">太棒了！目前沒有未結款項。</td>
              </tr>
            ) : (
              unpaidList.map((r) => {
                const passVal = r.pass_value || 0;
                const due = r.unpaid_amount ?? Math.max(0, (r.amount_due || 0) - (r.amount_received || 0) - passVal);

                return (
                  <tr key={r.booking_ref} className="hover:bg-sg-paper/30 transition">
                    <td className="py-3 px-3 text-sg-muted text-[12px]">
                      {r.session_date
                        ? new Date(r.session_date).toLocaleDateString('zh-TW', {
                            month: 'numeric',
                            day: 'numeric',
                            timeZone: 'Asia/Taipei'
                          })
                        : '-'}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-sg-brown text-[12px]">
                      {String(r.booking_ref || '').startsWith('WALKIN-') ? (
                        <span className="inline-flex items-center gap-1.5 font-sans">
                          <span className="px-1.5 py-0.5 rounded bg-sg-brown-soft text-sg-brown text-[11px] font-bold">
                            現場散客
                          </span>
                          <span className="font-mono text-sg-muted">{formatBookingRef(r.booking_ref)}</span>
                        </span>
                      ) : (
                        r.ref_display || formatBookingRef(r.booking_ref)
                      )}
                    </td>
                    <td className="py-3 px-3 font-bold text-sg-ink">
                      {r.name || r.user?.name || '現場貴賓'}
                    </td>
                    <td className="py-3 px-2 text-sg-muted font-num">{r.pax} 位</td>
                    <td className="py-3 px-2">
                      <StatusPill status={r.billing_status || 'unpaid'} />
                    </td>
                    <td className="py-3 px-3 text-right font-num text-sg-muted">
                      {passVal > 0 ? formatMoney(passVal) : '-'}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-sg-danger font-num">
                      {formatMoney(due)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <Button
                        variant="primary"
                        size="sm"
                        data-testid={`checkout-btn-${r.booking_ref}`}
                        onClick={() => onOpenCheckout(r.booking_ref)}
                      >
                        結帳
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-sg-muted px-1">
        ＊未收金額為依預約人數、時數與系統費率估算之應收餘額（已扣除已收訂金與套用卡券）；實際金額以結帳工作台實算為準。
      </p>
    </div>
  );
}
