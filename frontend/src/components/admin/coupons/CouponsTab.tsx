import {
  Check,
  Copy,
  Edit2,
  Search,
  Ticket,
  Trash2,
  Users,
  Zap
} from 'lucide-react';
import type { PromoCodeDto } from '../../../api/coupons';
import { formatPercentageBadge } from '../../../utils/promoPercent';
import {
  CHANNEL_CONFIG,
  DISCOUNT_TYPE_CONFIG
} from './couponsTypes';

export interface CouponsTabProps {
  loading: boolean;
  canCouponWrite: boolean;
  metrics: {
    totalCoupons: number;
    activeCoupons: number;
    posQuickCoupons: number;
    totalUses: number;
  };
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  channelFilter: string;
  setChannelFilter: (c: string) => void;
  statusFilter: string;
  setStatusFilter: (s: string) => void;
  posOnlyFilter: boolean;
  setPosOnlyFilter: (v: boolean) => void;
  filteredPromos: PromoCodeDto[];
  copiedPromoId: number | null;
  onCopyPromoCode: (promo: PromoCodeDto) => void;
  onTogglePromoField: (promo: PromoCodeDto, field: 'is_pos_quick_select' | 'is_active') => void;
  onEditPromo: (promo: PromoCodeDto) => void;
  onDeletePromo: (promo: PromoCodeDto) => void;
}

export default function CouponsTab({
  loading,
  canCouponWrite,
  metrics,
  searchQuery,
  setSearchQuery,
  channelFilter,
  setChannelFilter,
  statusFilter,
  setStatusFilter,
  posOnlyFilter,
  setPosOnlyFilter,
  filteredPromos,
  copiedPromoId,
  onCopyPromoCode,
  onTogglePromoField,
  onEditPromo,
  onDeletePromo
}: CouponsTabProps) {
  return (
    <div className="space-y-5">
      {/* Metrics Banner */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl p-4 border border-[#E8DEC8] shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#8C8279]">總建立卡券</span>
            <span className="p-2 rounded-xl bg-[#FAF7F2] text-[#8B5B43]">
              <Ticket className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-[#3E332B] mt-1">{metrics.totalCoupons}</div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-[#E8DEC8] shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#8C8279]">啟用生效中</span>
            <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
              <Check className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{metrics.activeCoupons}</div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-[#E8DEC8] shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#8C8279]">POS 櫃檯快捷鍵</span>
            <span className="p-2 rounded-xl bg-amber-50 text-amber-700">
              <Zap className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1">{metrics.posQuickCoupons}</div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-[#E8DEC8] shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#8C8279]">總累計使用人次</span>
            <span className="p-2 rounded-xl bg-[#FAF7F2] text-[#8B5B43]">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-[#8B5B43] mt-1">{metrics.totalUses}</div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E8DEC8] p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0 w-full">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-[#8C8279] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋代碼、活動名稱或說明..."
              className="w-full pl-9 pr-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-medium text-[#3E332B] placeholder-[#8C8279] focus:outline-none focus:border-[#8B5B43]"
            />
          </div>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
          >
            <option value="all">通路：全部通路</option>
            <option value="online">通路：線上專用</option>
            <option value="pos">通路：櫃檯現場專用</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
          >
            <option value="all">狀態：全部</option>
            <option value="active">狀態：僅顯示啟用中</option>
            <option value="inactive">狀態：僅顯示已停用</option>
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs font-bold text-[#6D5D52] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={posOnlyFilter}
            onChange={(e) => setPosOnlyFilter(e.target.checked)}
            className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
          />
          <span>僅看櫃檯快捷鍵</span>
        </label>
      </div>

      {/* Coupons Cards Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-[#E8DEC8] p-12 text-center text-[#8C8279] font-medium">
          載入卡券資料中...
        </div>
      ) : filteredPromos.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E8DEC8] p-12 text-center text-[#8C8279]">
          <Ticket className="w-10 h-10 mx-auto text-[#D5CFC9] mb-2" />
          <p className="font-bold text-[#3E332B]">查無符合條件的優惠券</p>
          <p className="text-xs text-[#8C8279] mt-1">您可以點擊右上角「新增優惠券」按鈕建立新活動。</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPromos.map((promo) => {
            const typeCfg = DISCOUNT_TYPE_CONFIG[promo.discount_type] || DISCOUNT_TYPE_CONFIG.fixed_order;
            const channelCfg = CHANNEL_CONFIG[promo.channel || 'all'] || CHANNEL_CONFIG.all;
            const isExpired = Boolean(promo.end_date && new Date(promo.end_date) < new Date());

            let valueDisplay = '';
            if (promo.discount_type === 'fixed_order') {
              valueDisplay = `整單現折 NT$ ${promo.discount_value}`;
            } else if (promo.discount_type === 'fixed_per_pax') {
              valueDisplay = `每人現折 NT$ ${promo.discount_value}`;
            } else if (promo.discount_type === 'percentage') {
              valueDisplay = formatPercentageBadge(promo);
            } else if (promo.discount_type === 'free_hours') {
              valueDisplay = `贈送 ${promo.discount_value} 小時免費時數`;
            }

            return (
              <div
                key={promo.id}
                data-testid={`promo-card-${promo.code}`}
                className={`bg-white rounded-2xl border transition-all duration-200 p-5 flex flex-col justify-between shadow-2xs hover:shadow-warm ${
                  promo.is_active ? 'border-[#E8DEC8]' : 'border-stone-200 opacity-75 bg-stone-50/70'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <div className="inline-flex items-center rounded-lg bg-[#FAF7F2] border border-[#E8DEC8] overflow-hidden">
                        <span className="font-mono font-black text-xs px-2.5 py-1 text-[#8B5B43]">
                          {promo.code}
                        </span>
                        <button
                          type="button"
                          data-testid={`copy-promo-code-${promo.code}`}
                          onClick={() => onCopyPromoCode(promo)}
                          className="px-2 py-1 border-l border-[#E8DEC8] text-[#6D5D52] hover:bg-[#F2E9DD] hover:text-[#3E332B] transition-colors inline-flex items-center gap-1 text-[11px] font-bold"
                          title="複製優惠碼"
                        >
                          {copiedPromoId === promo.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-700" />
                              <span className="text-emerald-700">已複製</span>
                            </>
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${channelCfg.color}`}>
                        {channelCfg.short}
                      </span>
                      {promo.is_pos_quick_select && (
                        <span className="text-[11px] font-black px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-300 inline-flex items-center gap-0.5">
                          <Zap className="w-2.5 h-2.5" /> POS 快捷
                        </span>
                      )}
                    </div>

                    {(promo.is_active && isExpired) ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 bg-rose-50 text-rose-700 border border-rose-200">
                        已過期
                      </span>
                    ) : !canCouponWrite ? (
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 border ${
                          promo.is_active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-stone-100 text-stone-600 border-stone-200'
                        }`}
                      >
                        {promo.is_active ? '啟用中' : '已停用'}
                      </span>
                    ) : null}
                  </div>

                  <h3 className="font-extrabold text-base text-[#3E332B] line-clamp-1">{promo.name}</h3>
                  {promo.description && (
                    <p className="text-xs text-[#8C8279] mt-1 line-clamp-2">{promo.description}</p>
                  )}

                  <div className="mt-3.5 px-3.5 py-3 rounded-xl bg-[#FAF5EE] border border-[#E8DEC8] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[#8C8279] flex items-center gap-1">
                        <typeCfg.icon className="w-3 h-3 text-[#8B5B43]" />
                        <span>{typeCfg.shortLabel}</span>
                      </div>
                      <div className="text-lg font-black tracking-tight text-[#A3472A] mt-0.5 leading-snug">
                        {valueDisplay}
                      </div>
                    </div>
                    {promo.max_discount_amount && promo.max_discount_amount > 0 && (
                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-bold text-[#8C8279]">單筆上限</div>
                        <div className="text-xs font-extrabold text-[#3E332B] font-mono">NT$ {promo.max_discount_amount}</div>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {promo.min_pax > 1 && (
                      <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-[#FAF7F2] text-[#6D5D52] border border-[#E8DEC8]">
                        滿 {promo.min_pax} 人
                      </span>
                    )}
                    {promo.min_hours > 1 && (
                      <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-[#FAF7F2] text-[#6D5D52] border border-[#E8DEC8]">
                        滿 {promo.min_hours} 小時
                      </span>
                    )}
                    {promo.min_amount > 0 && (
                      <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-[#FAF7F2] text-[#6D5D52] border border-[#E8DEC8]">
                        低消 NT${promo.min_amount}
                      </span>
                    )}
                    {(promo.day_type_limit === 'weekday' || promo.applicable_days === 'weekday') && (
                      <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-sg-brown-soft text-sg-brown border border-sg-line">
                        僅限平日
                      </span>
                    )}
                    {(promo.day_type_limit === 'weekend' || promo.applicable_days === 'weekend') && (
                      <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-sg-selected text-sg-ink border border-sg-line">
                        僅限假日
                      </span>
                    )}
                    {(promo.mode_limit === 'unlimited' || promo.applicable_mode === 'unlimited') && (
                      <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                        僅限不限時(封頂)
                      </span>
                    )}
                    {(promo.mode_limit === 'hourly' || promo.applicable_mode === 'hourly') && (
                      <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 border border-stone-200">
                        僅限計時方案
                      </span>
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#E8DEC8]/60 text-[12px] text-[#8C8279] space-y-1">
                    <div className="flex items-center justify-between">
                      <span>有效期限</span>
                      <span className="font-bold text-[#3E332B]">
                        {promo.start_date || promo.end_date
                          ? `${promo.start_date ? promo.start_date.substring(0, 10) : '即日'} ~ ${promo.end_date ? promo.end_date.substring(0, 10) : '永久'}`
                          : '永久有效'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>使用次數</span>
                      <span className="font-bold text-[#3E332B]">
                        已用 {promo.used_count || 0} 次
                        {promo.max_uses ? ` / 上限 ${promo.max_uses}` : ''}
                        {promo.max_uses_per_user ? ` (每人限${promo.max_uses_per_user}次)` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                {canCouponWrite && (
                  <div className="mt-4 pt-3 border-t border-[#E8DEC8] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onTogglePromoField(promo, 'is_pos_quick_select')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors flex items-center gap-1 whitespace-nowrap ${
                          promo.is_pos_quick_select
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : 'bg-white text-[#8C8279] border-[#E8DEC8] hover:bg-[#FAF7F2]'
                        }`}
                        title="在 POS 櫃檯結帳畫面顯示為一鍵套用快捷鍵"
                      >
                        <Zap className="w-3 h-3" />
                        <span>{promo.is_pos_quick_select ? '快捷開' : '快捷關'}</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`toggle-promo-active-${promo.code}`}
                        onClick={() => onTogglePromoField(promo, 'is_active')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                          promo.is_active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                            : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            promo.is_active ? 'bg-emerald-600' : 'bg-stone-400'
                          }`}
                        />
                        <span>{promo.is_active ? '啟用中' : '已停用'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditPromo(promo)}
                        className="p-1.5 text-[#6D5D52] hover:text-[#8B5B43] hover:bg-[#FAF7F2] rounded-lg transition-colors"
                        title="編輯優惠券"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePromo(promo)}
                        className="p-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                        title="刪除優惠券"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
