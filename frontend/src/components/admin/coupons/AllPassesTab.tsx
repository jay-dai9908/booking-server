import { Search } from 'lucide-react';
import type {
  PassPlanDto,
  PassesSummaryDto,
  UserPassOverviewRowDto
} from '../../../api/coupons';

export interface AllPassesTabProps {
  passOverviewSummary: PassesSummaryDto | null;
  passOverviewList: UserPassOverviewRowDto[];
  passOverviewLoading: boolean;
  passSearchQuery: string;
  setPassSearchQuery: (q: string) => void;
  passStatusFilter: string;
  setPassStatusFilter: (s: string) => void;
  passPlanFilter: string;
  setPassPlanFilter: (id: string) => void;
  passExpiringDays: string;
  setPassExpiringDays: (fn: (prev: string) => string) => void;
  passPlans: PassPlanDto[];
  passPage: number;
  setPassPage: (fn: (p: number) => number) => void;
  passTotal: number;
  passTotalPages: number;
  onOpenMember: (passRow: UserPassOverviewRowDto) => void;
  onChangeStatusTarget: (target: { pass: UserPassOverviewRowDto; nextStatus: string }) => void;
  onOpenRefundTarget: (passRow: UserPassOverviewRowDto) => void;
}

export default function AllPassesTab({
  passOverviewSummary,
  passOverviewList,
  passOverviewLoading,
  passSearchQuery,
  setPassSearchQuery,
  passStatusFilter,
  setPassStatusFilter,
  passPlanFilter,
  setPassPlanFilter,
  passExpiringDays,
  setPassExpiringDays,
  passPlans,
  passPage,
  setPassPage,
  passTotal,
  passTotalPages,
  onOpenMember,
  onChangeStatusTarget,
  onOpenRefundTarget
}: AllPassesTabProps) {
  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="pass-overview-summary">
        <div className="bg-white rounded-2xl border border-[#E8DEC8] p-4 shadow-2xs">
          <div className="text-xs font-bold text-[#8C8279]">使用中張數</div>
          <div className="text-2xl font-black text-emerald-700 mt-1" data-testid="summary-active-count">
            {passOverviewSummary?.active_count ?? 0}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E8DEC8] p-4 shadow-2xs">
          <div className="text-xs font-bold text-[#8C8279]">剩餘總次數</div>
          <div className="text-2xl font-black text-[#8B5B43] mt-1" data-testid="summary-active-quota">
            {passOverviewSummary?.active_remaining_quota ?? 0}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E8DEC8] p-4 shadow-2xs">
          <div className="text-xs font-bold text-[#8C8279]">30 天內到期</div>
          <div className="text-2xl font-black text-amber-700 mt-1" data-testid="summary-expiring-count">
            {passOverviewSummary?.expiring_30d_count ?? 0}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E8DEC8] p-4 shadow-2xs">
          <div className="text-xs font-bold text-[#8C8279]">已過期張數</div>
          <div className="text-2xl font-black text-rose-700 mt-1" data-testid="summary-expired-count">
            {passOverviewSummary?.expired_count ?? 0}
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-[#E8DEC8] p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-0 w-full sm:min-w-[200px] sm:w-auto">
          <Search className="w-4 h-4 text-[#8C8279] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={passSearchQuery}
            onChange={(e) => {
              setPassSearchQuery(e.target.value);
              setPassPage(() => 1);
            }}
            placeholder="搜尋會員姓名、電話或卡號..."
            className="w-full pl-9 pr-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B]"
          />
        </div>

        <select
          value={passStatusFilter}
          disabled={Boolean(passExpiringDays)}
          onChange={(e) => {
            setPassStatusFilter(e.target.value);
            setPassPage(() => 1);
          }}
          className="px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] disabled:opacity-50"
        >
          <option value="ALL">全部狀態</option>
          <option value="ACTIVE">使用中</option>
          <option value="EXPIRED">已過期</option>
          <option value="EXHAUSTED">已用罄</option>
          <option value="REVOKED">已作廢</option>
        </select>

        <select
          value={passPlanFilter}
          onChange={(e) => {
            setPassPlanFilter(e.target.value);
            setPassPage(() => 1);
          }}
          className="px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B]"
        >
          <option value="all">全部方案</option>
          {passPlans.map((pl) => (
            <option key={pl.id} value={String(pl.id)}>{pl.name}</option>
          ))}
        </select>

        <button
          type="button"
          data-testid="filter-expiring-30d-btn"
          onClick={() => {
            setPassExpiringDays((prev) => (prev === '30' ? '' : '30'));
            setPassPage(() => 1);
          }}
          className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
            passExpiringDays === '30'
              ? 'bg-amber-600 text-white border-amber-600'
              : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
          }`}
        >
          30 天內到期
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-[#E8DEC8] overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E8DEC8] text-[#8C8279]">
                <th className="py-3 px-4 font-bold">卡號</th>
                <th className="py-3 px-4 font-bold">會員姓名</th>
                <th className="py-3 px-4 font-bold">方案</th>
                <th className="py-3 px-4 font-bold">剩餘 / 總次數</th>
                <th className="py-3 px-4 font-bold">到期日</th>
                <th className="py-3 px-4 font-bold">狀態</th>
                <th className="py-3 px-4 font-bold">來源</th>
                <th className="py-3 px-4 font-bold">建立時間</th>
                <th className="py-3 px-4 font-bold text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8DEC8]/70">
              {passOverviewLoading ? (
                <tr><td colSpan={9} className="py-12 text-center text-[#8C8279]">載入全店卡券中...</td></tr>
              ) : passOverviewList.length === 0 ? (
                <tr><td colSpan={9} className="py-12 text-center text-[#8C8279]">尚無符合條件的卡券</td></tr>
              ) : (
                passOverviewList.map((p) => {
                  const statusMeta = p.status === 'ACTIVE'
                    ? { label: '使用中', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                    : p.status === 'EXPIRED'
                      ? { label: '已過期', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
                      : p.status === 'EXHAUSTED'
                        ? { label: '已用罄', cls: 'bg-gray-100 text-gray-600 border-gray-200' }
                        : p.status === 'REVOKED'
                          ? { label: '已作廢', cls: 'bg-zinc-200 text-zinc-700 border-zinc-300' }
                          : { label: p.status, cls: 'bg-gray-100 text-gray-600 border-gray-200' };

                  const expStr = p.expires_at
                    ? new Date(p.expires_at).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })
                    : '永久';
                  const createdStr = p.created_at
                    ? new Date(p.created_at).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })
                    : '-';

                  return (
                    <tr
                      key={p.id}
                      data-testid={`pass-overview-row-${p.pass_code}`}
                      onClick={() => onOpenMember(p)}
                      className="hover:bg-[#FAF7F2]/60 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-[#3E332B]">{p.pass_code}</td>
                      <td className="py-3 px-4 font-bold text-[#3E332B]">
                        {p.user?.name || '會員'}
                        {p.user?.phone && <span className="block text-[11px] font-normal text-[#8C8279]">{p.user.phone}</span>}
                      </td>
                      <td className="py-3 px-4 text-[#3E332B] font-medium">{p.plan?.name || p.plan_name_snapshot || '-'}</td>
                      <td className="py-3 px-4 font-bold text-[#8B5B43]">
                        {p.remaining_quota !== null && p.remaining_quota !== undefined
                          ? `${p.remaining_quota} / ${p.total_quota ?? p.remaining_quota}`
                          : '無限制'}
                      </td>
                      <td className="py-3 px-4 text-[#6D5D52]">{expStr}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-block whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#6D5D52]">
                        <span className="font-bold text-[#3E332B]">{p.source_label}</span>
                        {p.source_type === 'sale' && p.sale_amount != null && (
                          <span className="block text-[11px] text-[#8C8279]">NT${p.sale_amount} · {p.sale_method}</span>
                        )}
                        {p.source_type === 'gift' && p.gift_reason && (
                          <span className="block text-[11px] text-[#8C8279]">{p.gift_reason}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#8C8279] whitespace-nowrap">{createdStr}</td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {p.status === 'ACTIVE' && (
                          <button
                            type="button"
                            data-testid={`revoke-pass-btn-${p.pass_code}`}
                            onClick={() => onChangeStatusTarget({ pass: p, nextStatus: 'REVOKED' })}
                            className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold"
                          >
                            作廢
                          </button>
                        )}
                        {p.status === 'REVOKED' && (
                          <button
                            type="button"
                            onClick={() => onChangeStatusTarget({ pass: p, nextStatus: 'ACTIVE' })}
                            className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF7F2] text-[#8B5B43] border border-[#E8DEC8] font-bold"
                          >
                            恢復
                          </button>
                        )}
                        {p.source_type === 'sale' && (p.refundable_remaining ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => onOpenRefundTarget(p)}
                            className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold"
                          >
                            退費
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {passTotalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#E8DEC8] flex items-center justify-between text-xs text-[#6D5D52]">
            <span>共 {passTotal} 張（第 {passPage} / {passTotalPages} 頁）</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={passPage <= 1}
                onClick={() => setPassPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-[#E8DEC8] bg-white disabled:opacity-40 font-bold"
              >
                上一頁
              </button>
              <button
                type="button"
                disabled={passPage >= passTotalPages}
                onClick={() => setPassPage((p) => Math.min(passTotalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-[#E8DEC8] bg-white disabled:opacity-40 font-bold"
              >
                下一頁
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
