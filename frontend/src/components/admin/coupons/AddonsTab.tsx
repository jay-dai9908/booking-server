import { ChevronDown, ChevronUp, Edit2, ShoppingBag, Trash2 } from 'lucide-react';
import type { AddonItemDto } from '../../../api/coupons';
import { ADDON_CATEGORIES } from './couponsTypes';

export interface AddonsTabProps {
  loading: boolean;
  canCouponWrite: boolean;
  addonItems: AddonItemDto[];
  filteredAddonItems: AddonItemDto[];
  addonCategoryFilter: string;
  setAddonCategoryFilter: (cat: string) => void;
  addonCategoryCounts: Record<string, number>;
  reorderingAddonId: number | null;
  onMoveAddon: (item: AddonItemDto, direction: number) => void;
  onToggleAddonActive: (item: AddonItemDto) => void;
  onEditAddon: (item: AddonItemDto) => void;
  onDeleteAddon: (item: AddonItemDto) => void;
}

export default function AddonsTab({
  loading,
  canCouponWrite,
  addonItems,
  filteredAddonItems,
  addonCategoryFilter,
  setAddonCategoryFilter,
  addonCategoryCounts,
  reorderingAddonId,
  onMoveAddon,
  onToggleAddonActive,
  onEditAddon,
  onDeleteAddon
}: AddonsTabProps) {
  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-[#E8DEC8] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-base text-[#3E332B]">常用吊飾與加購配件清單</h3>
            <p className="text-xs text-[#8C8279] mt-0.5">
              店員可在 POS 結帳時，一鍵將吊飾配件或客製服務計入整單或特定顧客名下；可使用上下箭頭調整顯示順序。
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap" data-testid="addon-category-filter-bar">
            {[
              { key: 'all', label: '全部' },
              { key: 'charm', label: '吊飾配件' },
              { key: 'service', label: '專人服務' },
              { key: 'other', label: '其他周邊' }
            ].map((cat) => (
              <button
                key={cat.key}
                type="button"
                data-testid={`addon-cat-filter-${cat.key}`}
                onClick={() => setAddonCategoryFilter(cat.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                  addonCategoryFilter === cat.key
                    ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                    : 'bg-[#FAF7F2] text-[#6D5D52] border-[#E8DEC8] hover:text-[#3E332B]'
                }`}
              >
                {cat.label} ({addonCategoryCounts[cat.key] ?? 0})
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-[#8C8279]">載入加購品項中...</div>
        ) : filteredAddonItems.length === 0 ? (
          <div className="py-12 text-center text-[#8C8279]">
            <ShoppingBag className="w-10 h-10 mx-auto text-[#D5CFC9] mb-2" />
            <p className="font-bold text-[#3E332B]">
              {addonItems.length === 0 ? '尚未建立任何加購品項' : '此分類目前沒有加購品項'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E8DEC8] border border-[#E8DEC8]/70 rounded-xl overflow-hidden">
            {filteredAddonItems.map((item, idx) => {
              const catCfg = ADDON_CATEGORIES[item.category || 'charm'] || ADDON_CATEGORIES.charm;
              const isFirst = idx === 0;
              const isLast = idx === filteredAddonItems.length - 1;
              return (
                <div
                  key={item.id}
                  data-testid={`addon-row-${item.id}`}
                  className={`py-3 px-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    item.is_active ? 'bg-white hover:bg-[#FAF7F2]/60' : 'bg-stone-50/70 opacity-80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] flex items-center justify-center text-[#8B5B43] shrink-0">
                      <catCfg.icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#3E332B]">{item.name}</span>
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${catCfg.color}`}>
                          {catCfg.label}
                        </span>
                        {!canCouponWrite && !item.is_active && (
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200">
                            已下架
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 ml-auto">
                    <span className="text-sm font-black text-[#8B5B43] font-mono tabular-nums min-w-[68px] text-right">
                      NT$ {item.price}
                    </span>

                    {canCouponWrite ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="inline-flex items-center rounded-lg border border-[#E8DEC8] bg-[#FAF7F2] overflow-hidden">
                          <button
                            type="button"
                            data-testid={`addon-move-up-${item.id}`}
                            disabled={isFirst || reorderingAddonId != null}
                            onClick={() => onMoveAddon(item, -1)}
                            className="p-1.5 text-[#6D5D52] hover:bg-[#EFE6DA] hover:text-[#3E332B] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                            title="上移排序"
                            aria-label="上移排序"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-testid={`addon-move-down-${item.id}`}
                            disabled={isLast || reorderingAddonId != null}
                            onClick={() => onMoveAddon(item, 1)}
                            className="p-1.5 border-l border-[#E8DEC8] text-[#6D5D52] hover:bg-[#EFE6DA] hover:text-[#3E332B] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                            title="下移排序"
                            aria-label="下移排序"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleAddonActive(item)}
                          className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-colors whitespace-nowrap ${
                            item.is_active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                              : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                          }`}
                        >
                          {item.is_active ? '上架中' : '已下架'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditAddon(item)}
                          className="p-1.5 text-[#6D5D52] hover:text-[#8B5B43] hover:bg-[#FAF7F2] rounded-lg transition-colors"
                          title="編輯品項"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAddon(item)}
                          className="p-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                          title="刪除品項"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      item.is_active && (
                        <span className="px-2.5 py-1 text-xs font-bold rounded-lg border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap">
                          上架中
                        </span>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
