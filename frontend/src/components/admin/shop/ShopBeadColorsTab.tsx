import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Edit2, Palette, Plus, Search } from 'lucide-react';
import type { ShopProduct, TierDiscountMode } from '@shared/types/shop.js';
import {
  getAdminPaymentMethods,
  getAdminShopProducts,
  updateAdminShopGlobalSettings,
  updateAdminShopProduct
} from '../../../api/shop';
import {
  MARD_SERIES_INFO,
  getBeadSwatchStyle,
  getMergedBeadColors,
  type BeadColorEntry,
  type MardSeriesInfo
} from '../../../utils/mardBeadColors';
import {
  DEFAULT_SHOP_SETTINGS,
  getShopErrorMessage,
  type ColorEditDraft,
  type ConfirmDialogState,
  type ShopSettingsForm,
  type ShowToastFn
} from './shopTypes';
import { ShopBeadColorModal } from './ShopBeadColorModal';

interface ShopBeadColorsTabProps {
  showToast: ShowToastFn;
  onConfirmDialog: (dialog: ConfirmDialogState) => void;
  onBeadColorsChange?: (customColors: BeadColorEntry[]) => void;
}

export function ShopBeadColorsTab({
  showToast,
  onConfirmDialog,
  onBeadColorsChange
}: ShopBeadColorsTabProps) {
  const [shopSettings, setShopSettings] = useState<ShopSettingsForm>(DEFAULT_SHOP_SETTINGS);
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [adminColorSeriesFilter, setAdminColorSeriesFilter] = useState('ALL');
  const [adminColorSearch, setAdminColorSearch] = useState('');
  const [editingColorModal, setEditingColorModal] = useState<ColorEditDraft | null>(null);
  const [savingColor, setSavingColor] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [payRes, prodList] = await Promise.all([getAdminPaymentMethods(), getAdminShopProducts()]);
      const loaded = (payRes.settings || {}) as Partial<ShopSettingsForm>;
      setShopSettings((prev) => ({ ...prev, ...loaded }));
      if (Array.isArray(loaded.bead_colors_json)) {
        onBeadColorsChange?.(loaded.bead_colors_json);
      }
      setProducts(Array.isArray(prodList) ? prodList : []);
    } catch (err) {
      console.error('Failed to fetch bead color settings:', err);
    }
  }, [onBeadColorsChange]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleQuickUpdateBeadsDiscountMode = async (mode: TierDiscountMode) => {
    const beadsProd = products.find((p) => p.category === 'beads');
    if (!beadsProd) return;
    try {
      await updateAdminShopProduct(beadsProd.id, { tier_discount_mode: mode });
      const list = await getAdminShopProducts();
      setProducts(Array.isArray(list) ? list : []);
    } catch {
      showToast('切換階梯優惠計算模式失敗', 'error');
    }
  };

  const allMergedBeadColors = useMemo(
    () => getMergedBeadColors(shopSettings.bead_colors_json || []),
    [shopSettings.bead_colors_json]
  );

  const adminSeriesTabs = useMemo<MardSeriesInfo[]>(() => {
    const existingKeys = new Set(MARD_SERIES_INFO.map((s) => s.key));
    const extraSeries: MardSeriesInfo[] = [];
    for (const c of allMergedBeadColors) {
      if (c.series && !existingKeys.has(c.series)) {
        existingKeys.add(c.series);
        extraSeries.push({
          id: c.series,
          key: c.series,
          name: `${c.series}系列`,
          shortLabel: `${c.series}系`,
          label: `${c.series}系列 (擴充)`,
          group: 'special'
        });
      }
    }
    return [...MARD_SERIES_INFO, ...extraSeries];
  }, [allMergedBeadColors]);

  const filteredAdminBeadColors = useMemo(() => {
    const q = adminColorSearch.trim().toUpperCase();
    return allMergedBeadColors.filter((c) => {
      if (q) {
        return (
          c.code.toUpperCase().includes(q) ||
          Boolean(c.name && c.name.toUpperCase().includes(q)) ||
          Boolean(c.effect && c.effect.toUpperCase().includes(q)) ||
          Boolean(c.series && c.series.toUpperCase().includes(q))
        );
      }
      if (adminColorSeriesFilter === 'ALL') return true;
      if (adminColorSeriesFilter === 'SPECIAL') {
        return !['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'M'].includes(c.series);
      }
      return c.series === adminColorSeriesFilter;
    });
  }, [allMergedBeadColors, adminColorSeriesFilter, adminColorSearch]);

  const saveCustomBeadColorsArray = async (nextCustomArray: BeadColorEntry[]) => {
    setSavingColor(true);
    try {
      const updatedSettings: ShopSettingsForm = {
        ...shopSettings,
        bead_colors_json: nextCustomArray
      };
      await updateAdminShopGlobalSettings({
        ...updatedSettings,
        bead_colors_json: nextCustomArray
      });
      setShopSettings(updatedSettings);
      onBeadColorsChange?.(nextCustomArray);
    } catch (err) {
      showToast('儲存色號設定失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setSavingColor(false);
    }
  };

  const handleToggleColorAvailability = async (color: BeadColorEntry) => {
    const currentCustom = Array.isArray(shopSettings.bead_colors_json)
      ? [...shopSettings.bead_colors_json]
      : [];
    const code = color.code.toUpperCase();
    const nextAvailable = color.is_available === false;
    const idx = currentCustom.findIndex((c) => String(c.code).toUpperCase() === code);

    if (idx >= 0) {
      currentCustom[idx] = { ...currentCustom[idx], is_available: nextAvailable };
    } else {
      currentCustom.push({
        code,
        series: color.series,
        hex: color.hex,
        name: color.name,
        effect: color.effect,
        is_available: nextAvailable
      });
    }
    await saveCustomBeadColorsArray(currentCustom);
  };

  const handleBatchToggleFilteredColors = (makeAvailable: boolean) => {
    if (filteredAdminBeadColors.length === 0) return;
    const actionLabel = makeAvailable ? '🟢 供貨中' : '🔴 補貨中';
    onConfirmDialog({
      title: '批次變更供貨狀態',
      message: `確定要將目前篩選出的 ${filteredAdminBeadColors.length} 個色號全部設為「${actionLabel}」嗎？`,
      confirmText: '確定變更',
      danger: !makeAvailable,
      onConfirm: async () => {
        const currentCustom = Array.isArray(shopSettings.bead_colors_json)
          ? [...shopSettings.bead_colors_json]
          : [];
        const customMap = new Map<string, BeadColorEntry>(
          currentCustom.map((c) => [String(c.code).toUpperCase(), { ...c }])
        );

        for (const color of filteredAdminBeadColors) {
          const code = color.code.toUpperCase();
          const existing = customMap.get(code);
          if (existing) {
            existing.is_available = makeAvailable;
          } else {
            customMap.set(code, {
              code,
              series: color.series,
              hex: color.hex,
              name: color.name,
              effect: color.effect,
              is_available: makeAvailable
            });
          }
        }

        await saveCustomBeadColorsArray(Array.from(customMap.values()));
        showToast(`已將 ${filteredAdminBeadColors.length} 個色號批次設為「${actionLabel}」`, 'success');
      }
    });
  };

  const handleSaveEditingColor = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingColorModal?.code?.trim()) {
      showToast('請輸入色號代碼（例如：Z9、H24）', 'error');
      return;
    }
    const cleanCode = editingColorModal.code.trim().toUpperCase().replace(/^ZG(\d+)$/, 'Z$1');
    const cleanSeries =
      editingColorModal.series?.trim().toUpperCase() || cleanCode.replace(/[0-9]/g, '') || 'Z';
    const cleanHex = editingColorModal.hex?.startsWith('#')
      ? editingColorModal.hex.toUpperCase()
      : `#${editingColorModal.hex || 'CCCCCC'}`.toUpperCase();
    const cleanSubHex = editingColorModal.subHex
      ? editingColorModal.subHex.startsWith('#')
        ? editingColorModal.subHex.toUpperCase()
        : `#${editingColorModal.subHex}`.toUpperCase()
      : undefined;

    const effectVal = editingColorModal.effect || '標準色';
    let resolvedGradient: string | undefined;
    if (effectVal === '光變' || cleanSeries === 'Z') {
      resolvedGradient = `linear-gradient(135deg, #FFFFFF 0%, ${cleanSubHex || '#F3E8D4'} 48%, ${cleanHex} 100%)`;
    } else if (effectVal === '溫變' || cleanSeries === 'Q') {
      resolvedGradient = `linear-gradient(135deg, ${cleanHex} 0%, ${cleanSubHex || '#FFFDF2'} 100%)`;
    }

    const currentCustom = Array.isArray(shopSettings.bead_colors_json)
      ? [...shopSettings.bead_colors_json]
      : [];
    const idx = currentCustom.findIndex((c) => String(c.code).toUpperCase() === cleanCode);
    const entry: BeadColorEntry = {
      code: cleanCode,
      series: cleanSeries,
      hex: cleanHex,
      ...(cleanSubHex ? { subHex: cleanSubHex } : {}),
      ...(resolvedGradient ? { gradient: resolvedGradient } : {}),
      name: editingColorModal.name?.trim() || cleanCode,
      effect: effectVal,
      is_available: editingColorModal.is_available !== false
    };

    if (idx >= 0) currentCustom[idx] = entry;
    else currentCustom.push(entry);

    await saveCustomBeadColorsArray(currentCustom);
    setEditingColorModal(null);
  };

  const beadsProduct = products.find((p) => p.category === 'beads');

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl p-5 border border-[#E8DEC8] shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-black text-base text-[#3E332B] flex items-center gap-2">
            <Palette className="w-5 h-5 text-[#8B5B43]" />
            <span>拼豆色號表與階梯優惠規則設定（目前已建檔 {allMergedBeadColors.length} 色）</span>
          </h3>
          <p className="text-xs text-[#8C8279]">
            已完整歸類 MARD 標準色 (A~M) 與特殊色系：💧L高透(1~7)、✨P珠光(1~23)、🌡️Q溫變(1~5 漸層)、🍬R半透(1~28)、💎T亮片、🌙Y夜光(1~5)、☀️Z光變(1~8 漸層)。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {beadsProduct && (
            <div className="flex items-center bg-[#FAF7F2] p-1 rounded-xl border border-[#E8DEC8] text-xs font-bold">
              <button
                type="button"
                onClick={() => void handleQuickUpdateBeadsDiscountMode('combined')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  (beadsProduct.tier_discount_mode || 'combined') === 'combined'
                    ? 'bg-[#8B5B43] text-white shadow-2xs'
                    : 'text-[#6D5D52] hover:text-[#3E332B]'
                }`}
              >
                混色合計包數享優惠
              </button>
              <button
                type="button"
                onClick={() => void handleQuickUpdateBeadsDiscountMode('per_color')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  beadsProduct.tier_discount_mode === 'per_color'
                    ? 'bg-[#8B5B43] text-white shadow-2xs'
                    : 'text-[#6D5D52] hover:text-[#3E332B]'
                }`}
              >
                單一色號滿包才享優惠
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              setEditingColorModal({
                code: '',
                series: 'T',
                hex: '#E2DFD7',
                name: '',
                effect: '亮片',
                is_available: true,
                isNew: true
              })
            }
            className="px-4 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>新增擴充色號</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl p-4 border border-[#E8DEC8] shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={adminColorSearch}
              onChange={(e) => setAdminColorSearch(e.target.value)}
              placeholder="搜尋色號、名稱或材質（例如：L1、Z1、Q1、高透、半透、亮片、夜光、溫變、光變、珠光...）"
              className="w-full pl-9 pr-4 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold outline-none focus:border-[#8B5B43]"
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={savingColor}
              onClick={() => handleBatchToggleFilteredColors(true)}
              className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>篩選結果全設供貨中</span>
            </button>
            <button
              type="button"
              disabled={savingColor}
              onClick={() => handleBatchToggleFilteredColors(false)}
              className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5"
            >
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span>篩選結果全設補貨中</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setAdminColorSeriesFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
              adminColorSeriesFilter === 'ALL'
                ? 'bg-[#8B5B43] text-white'
                : 'bg-[#FAF7F2] text-[#6D5D52] border border-[#E8DEC8]'
            }`}
          >
            全部 ({allMergedBeadColors.length})
          </button>
          <button
            type="button"
            onClick={() => setAdminColorSeriesFilter('SPECIAL')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
              adminColorSeriesFilter === 'SPECIAL'
                ? 'bg-[#8B5B43] text-white'
                : 'bg-amber-50/80 text-[#8B5B43] border border-amber-200'
            }`}
          >
            ✨ 特殊色系總覽 (
            {allMergedBeadColors.filter((c) => !['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'M'].includes(c.series)).length})
          </button>
          {adminSeriesTabs.map((s) => {
            const count = allMergedBeadColors.filter((c) => c.series === s.key).length;
            const isSpecial = s.group === 'special';
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setAdminColorSeriesFilter(s.key)}
                className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
                  adminColorSeriesFilter === s.key
                    ? 'bg-[#8B5B43] text-white'
                    : isSpecial
                      ? 'bg-[#FAF7F2] text-[#8B5B43] border border-[#D8C6B0]'
                      : 'bg-[#FAF7F2] text-[#6D5D52] border border-[#E8DEC8]'
                }`}
              >
                {s.shortLabel || `${s.key}系`} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E8DEC8] shadow-xs">
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
          {filteredAdminBeadColors.map((color) => {
            const isAvailable = color.is_available !== false;
            const swatchStyle = getBeadSwatchStyle(color);

            return (
              <div
                key={color.code}
                className={`p-2.5 rounded-2xl border flex flex-col justify-between gap-2 transition ${
                  isAvailable ? 'bg-[#FAF7F2]/60 border-[#E8DEC8]' : 'bg-rose-50/40 border-rose-200 opacity-75'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center font-mono font-black text-xs border border-[#E8DEC8]/80 shrink-0"
                    style={swatchStyle}
                    title={color.gradient ? `${color.code} ${color.name} (變色漸層)` : `${color.code} ${color.name || ''}`}
                  >
                    {color.code}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-xs text-[#3E332B] truncate">{color.name || color.code}</div>
                    <div className="text-[10px] text-[#8C8279] flex items-center gap-1 truncate">
                      {color.effect && color.effect !== '標準色' ? (
                        <span className="text-[#8B5B43] font-bold">{color.effect}</span>
                      ) : null}
                      <span className="font-mono">{color.hex}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 pt-1 border-t border-[#E8DEC8]/60">
                  <button
                    type="button"
                    disabled={savingColor}
                    onClick={() => void handleToggleColorAvailability(color)}
                    className={`flex-1 py-1 rounded-lg text-[10px] font-bold transition ${
                      isAvailable
                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                        : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                    }`}
                  >
                    {isAvailable ? '🟢 供貨中' : '🔴 補貨中'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingColorModal({ ...color, isNew: false })}
                    className="p-1 rounded-lg bg-white border border-[#E8DEC8] text-[#6D5D52] hover:text-[#8B5B43]"
                    title="編輯色號名稱與色碼"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ShopBeadColorModal
        colorModal={editingColorModal}
        onChangeColorModal={setEditingColorModal}
        savingColor={savingColor}
        onClose={() => setEditingColorModal(null)}
        onSubmit={(e) => void handleSaveEditingColor(e)}
      />
    </div>
  );
}
