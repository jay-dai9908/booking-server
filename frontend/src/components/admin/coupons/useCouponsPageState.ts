import { useState, useEffect, useMemo, useCallback, type FormEvent } from 'react';
import {
  createAddonItem,
  createPromoCode,
  deleteAddonItem,
  deletePromoCode,
  getAddonItems,
  getAdminPassPlans,
  getPromoCodes,
  updateAddonItem,
  updatePromoCode
} from '../../../api/coupons';
import type {
  AddonItemDto,
  PassPlanDto,
  PromoCodeDto
} from '../../../api/coupons';
import { copyTextReliable } from '../../../utils/customer/clipboard';
import { parsePercentInput, initPercentInputFromPromo } from '../../../utils/promoPercent';
import {
  ADDON_CATEGORIES,
  extractCouponsApiError,
  type AddonFormState,
  type CouponsTabId,
  type DeletingCouponItem,
  type PromoFormState
} from './couponsTypes';
import { useCouponsPassAndOverviewState } from './useCouponsPassAndOverviewState';

const DEFAULT_PROMO_FORM: PromoFormState = {
  code: '',
  name: '',
  description: '',
  discount_type: 'fixed_order',
  discount_value: 50,
  percent_mode: 'zhe',
  percent_input: '9',
  max_discount_amount: '',
  channel: 'all',
  target_scope: 'all',
  day_type_limit: 'all',
  mode_limit: 'all',
  min_pax: 1,
  min_hours: 1,
  min_amount: 0,
  max_uses: '',
  max_uses_per_user: '',
  start_date: '',
  end_date: '',
  is_pos_quick_select: true,
  is_active: true
};

const DEFAULT_ADDON_FORM: AddonFormState = {
  name: '',
  price: 30,
  category: 'charm',
  sort_order: 0,
  is_active: true
};

export function useCouponsPageState(canCouponWrite: boolean) {
  const [activeTab, setActiveTab] = useState<CouponsTabId>('coupons');
  const [promoCodes, setPromoCodes] = useState<PromoCodeDto[]>([]);
  const [addonItems, setAddonItems] = useState<AddonItemDto[]>([]);
  const [passPlans, setPassPlans] = useState<PassPlanDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [toastMsg, setToastMsg] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [posOnlyFilter, setPosOnlyFilter] = useState<boolean>(false);

  const [showPromoModal, setShowPromoModal] = useState<boolean>(false);
  const [editingPromo, setEditingPromo] = useState<PromoCodeDto | null>(null);
  const [promoForm, setPromoForm] = useState<PromoFormState>(DEFAULT_PROMO_FORM);

  const [showAddonModal, setShowAddonModal] = useState<boolean>(false);
  const [editingAddon, setEditingAddon] = useState<AddonItemDto | null>(null);
  const [addonForm, setAddonForm] = useState<AddonFormState>(DEFAULT_ADDON_FORM);

  const [deletingItem, setDeletingItem] = useState<DeletingCouponItem | null>(null);
  const [copiedPromoId, setCopiedPromoId] = useState<number | null>(null);
  const [addonCategoryFilter, setAddonCategoryFilter] = useState<string>('all');
  const [reorderingAddonId, setReorderingAddonId] = useState<number | null>(null);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ msg, type });
    setTimeout(() => setToastMsg(null), 3000);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [promosData, addonsData, plansData] = await Promise.all([
        getPromoCodes(),
        getAddonItems(),
        getAdminPassPlans().catch(() => [] as PassPlanDto[])
      ]);
      setPromoCodes(promosData);
      setAddonItems(addonsData);
      setPassPlans(plansData);
    } catch (err) {
      console.error('Failed to load coupons, addons, or pass plans:', err);
      showToast('載入卡券或品項資料失敗', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const passAndOverview = useCouponsPassAndOverviewState({ activeTab, fetchData, showToast });

  const sortedAddonItems = useMemo(
    () => [...addonItems].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.id ?? 0) - (b.id ?? 0)),
    [addonItems]
  );

  const addonCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: sortedAddonItems.length, charm: 0, service: 0, other: 0 };
    for (const item of sortedAddonItems) {
      const cat = item.category || '';
      const key = cat && ADDON_CATEGORIES[cat] ? cat : 'charm';
      counts[key] += 1;
    }
    return counts;
  }, [sortedAddonItems]);

  const filteredAddonItems = useMemo(() => {
    if (addonCategoryFilter === 'all') return sortedAddonItems;
    return sortedAddonItems.filter((a) => (a.category || 'charm') === addonCategoryFilter);
  }, [sortedAddonItems, addonCategoryFilter]);

  const handleCopyPromoCode = async (promo: PromoCodeDto) => {
    const res = await copyTextReliable(promo.code);
    if (res.ok) {
      setCopiedPromoId(promo.id);
      showToast(`已複製優惠碼「${promo.code}」`);
      setTimeout(() => {
        setCopiedPromoId((prev) => (prev === promo.id ? null : prev));
      }, 1800);
    } else {
      showToast('複製失敗，請手動選取優惠碼', 'error');
    }
  };

  const handleMoveAddon = async (item: AddonItemDto, direction: number) => {
    if (!canCouponWrite || reorderingAddonId != null) return;
    const fIdx = filteredAddonItems.findIndex((a) => a.id === item.id);
    const swapItem = filteredAddonItems[fIdx + direction];
    if (fIdx < 0 || !swapItem) return;

    const nextOrder = [...sortedAddonItems];
    const posA = nextOrder.findIndex((a) => a.id === item.id);
    const posB = nextOrder.findIndex((a) => a.id === swapItem.id);
    if (posA < 0 || posB < 0) return;

    [nextOrder[posA], nextOrder[posB]] = [nextOrder[posB], nextOrder[posA]];
    const updates = nextOrder
      .map((a, idx) => ({ id: a.id, prevSort: a.sort_order ?? 0, nextSort: idx + 1 }))
      .filter((u) => u.prevSort !== u.nextSort);

    if (updates.length === 0) return;
    setReorderingAddonId(item.id);
    try {
      const results = await Promise.all(
        updates.map((u) => updateAddonItem(u.id, { sort_order: u.nextSort }))
      );
      const updatedMap = new Map(results.map((r) => [r.id, r]));
      setAddonItems((prev) =>
        prev
          .map((a) => updatedMap.get(a.id) ?? a)
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.id ?? 0) - (b.id ?? 0))
      );
      showToast(`已更新「${item.name}」排序`);
    } catch (err) {
      console.error('Failed to reorder addon items:', err);
      showToast('調整排序失敗，請稍後再試', 'error');
    } finally {
      setReorderingAddonId(null);
    }
  };

  const filteredPromos = useMemo(() => {
    return promoCodes.filter((p) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const codeMatch = (p.code || '').toLowerCase().includes(q);
        const nameMatch = (p.name || '').toLowerCase().includes(q);
        const descMatch = (p.description || '').toLowerCase().includes(q);
        if (!codeMatch && !nameMatch && !descMatch) return false;
      }
      if (channelFilter !== 'all' && p.channel !== 'all' && p.channel !== channelFilter) {
        return false;
      }
      if (statusFilter === 'active' && !p.is_active) return false;
      if (statusFilter === 'inactive' && p.is_active) return false;
      if (posOnlyFilter && !p.is_pos_quick_select) return false;
      return true;
    });
  }, [promoCodes, searchQuery, channelFilter, statusFilter, posOnlyFilter]);

  const metrics = useMemo(() => {
    const totalCoupons = promoCodes.length;
    const activeCoupons = promoCodes.filter((p) => p.is_active).length;
    const posQuickCoupons = promoCodes.filter((p) => p.is_pos_quick_select).length;
    const totalUses = promoCodes.reduce((s, p) => s + (p.used_count || 0), 0);
    return { totalCoupons, activeCoupons, posQuickCoupons, totalUses };
  }, [promoCodes]);

  const handleOpenNewPromo = () => {
    setEditingPromo(null);
    setPromoForm(DEFAULT_PROMO_FORM);
    setShowPromoModal(true);
  };

  const handleOpenEditPromo = (promo: PromoCodeDto) => {
    setEditingPromo(promo);
    const pctInit = promo.discount_type === 'percentage'
      ? initPercentInputFromPromo(promo)
      : { mode: 'zhe', value: '9' };
    setPromoForm({
      code: promo.code || '',
      name: promo.name || '',
      description: promo.description || '',
      discount_type: promo.discount_type || 'fixed_order',
      discount_value: promo.discount_value != null ? promo.discount_value : 50,
      percent_mode: pctInit.mode,
      percent_input: pctInit.value,
      max_discount_amount: promo.max_discount_amount != null ? promo.max_discount_amount : '',
      channel: promo.channel || 'all',
      target_scope: promo.target_scope || 'all',
      day_type_limit: promo.day_type_limit || promo.applicable_days || 'all',
      mode_limit: promo.mode_limit || promo.applicable_mode || 'all',
      min_pax: promo.min_pax != null ? promo.min_pax : 1,
      min_hours: promo.min_hours != null ? promo.min_hours : 1,
      min_amount: promo.min_amount != null ? promo.min_amount : 0,
      max_uses: promo.max_uses != null ? promo.max_uses : '',
      max_uses_per_user: promo.max_uses_per_user != null ? promo.max_uses_per_user : '',
      start_date: promo.start_date ? promo.start_date.substring(0, 10) : '',
      end_date: promo.end_date ? promo.end_date.substring(0, 10) : '',
      is_pos_quick_select: Boolean(promo.is_pos_quick_select),
      is_active: promo.is_active !== false
    });
    setShowPromoModal(true);
  };

  const handleSavePromo = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = promoForm.code.trim().toUpperCase();
    if (!cleanCode || !promoForm.name.trim()) {
      showToast('請填寫優惠碼代號與顯示名稱', 'error');
      return;
    }

    let finalDiscountValue = parseInt(String(promoForm.discount_value), 10) || 0;
    let finalPercentOff: number | undefined;
    if (promoForm.discount_type === 'percentage') {
      const parsed = parsePercentInput({ mode: promoForm.percent_mode, value: promoForm.percent_input });
      if (!parsed.valid || parsed.percent_off == null) {
        showToast(parsed.error || '百分比格式錯誤', 'error');
        return;
      }
      finalPercentOff = parsed.percent_off;
      finalDiscountValue = parsed.percent_off;
    }

    const { percent_mode: _pm, percent_input: _pi, ...formRest } = promoForm;
    const payload = {
      ...formRest,
      code: cleanCode,
      name: promoForm.name.trim(),
      description: promoForm.description ? promoForm.description.trim() : null,
      discount_value: finalDiscountValue,
      ...(finalPercentOff !== undefined ? { percent_off: finalPercentOff } : {}),
      max_discount_amount: promoForm.max_discount_amount !== '' && promoForm.max_discount_amount !== null
        ? parseInt(String(promoForm.max_discount_amount), 10)
        : null,
      min_pax: parseInt(String(promoForm.min_pax), 10) || 1,
      min_hours: parseInt(String(promoForm.min_hours), 10) || 1,
      min_amount: parseInt(String(promoForm.min_amount), 10) || 0,
      max_uses: promoForm.max_uses !== '' && promoForm.max_uses !== null
        ? parseInt(String(promoForm.max_uses), 10)
        : null,
      max_uses_per_user: promoForm.max_uses_per_user !== '' && promoForm.max_uses_per_user !== null
        ? parseInt(String(promoForm.max_uses_per_user), 10)
        : null,
      start_date: promoForm.start_date ? promoForm.start_date : null,
      end_date: promoForm.end_date ? promoForm.end_date : null
    };

    try {
      if (editingPromo) {
        const updated = await updatePromoCode(editingPromo.id, payload);
        setPromoCodes((prev) => prev.map((p) => (p.id === editingPromo.id ? updated : p)));
        showToast(`已成功更新優惠券「${updated.name}」`);
      } else {
        const created = await createPromoCode(payload);
        setPromoCodes((prev) => [created, ...prev]);
        showToast(`已成功新增優惠券「${created.name}」`);
      }
      setShowPromoModal(false);
    } catch (err) {
      showToast(extractCouponsApiError(err, '儲存優惠券失敗'), 'error');
    }
  };

  const handleTogglePromoField = async (promo: PromoCodeDto, field: 'is_pos_quick_select' | 'is_active') => {
    const nextVal = !promo[field];
    try {
      const updated = await updatePromoCode(promo.id, { [field]: nextVal });
      setPromoCodes((prev) => prev.map((p) => (p.id === promo.id ? updated : p)));
      showToast(
        field === 'is_pos_quick_select'
          ? `已${nextVal ? '開啟' : '關閉'}「${promo.name}」櫃檯快捷`
          : `已${nextVal ? '啟用' : '停用'}「${promo.name}」`
      );
    } catch {
      showToast('切換狀態失敗', 'error');
    }
  };

  const handleConfirmDeletePromo = async () => {
    if (!deletingItem || deletingItem.type !== 'promo') return;
    try {
      await deletePromoCode(deletingItem.item.id);
      setPromoCodes((prev) => prev.filter((p) => p.id !== deletingItem.item.id));
      showToast(`已刪除優惠券「${deletingItem.item.name}」`);
    } catch {
      showToast('刪除優惠券失敗', 'error');
    } finally {
      setDeletingItem(null);
    }
  };

  const handleOpenNewAddon = () => {
    setEditingAddon(null);
    setAddonForm({ ...DEFAULT_ADDON_FORM, sort_order: addonItems.length });
    setShowAddonModal(true);
  };

  const handleOpenEditAddon = (item: AddonItemDto) => {
    setEditingAddon(item);
    setAddonForm({
      name: item.name || '',
      price: item.price != null ? item.price : 30,
      category: item.category || 'charm',
      sort_order: item.sort_order || 0,
      is_active: item.is_active !== false
    });
    setShowAddonModal(true);
  };

  const handleSaveAddon = async (e: FormEvent) => {
    e.preventDefault();
    if (!addonForm.name.trim()) {
      showToast('請輸入品項名稱', 'error');
      return;
    }
    const payload = {
      name: addonForm.name.trim(),
      price: parseInt(String(addonForm.price), 10) || 0,
      category: addonForm.category,
      sort_order: parseInt(String(addonForm.sort_order), 10) || 0,
      is_active: Boolean(addonForm.is_active)
    };
    try {
      if (editingAddon) {
        const updated = await updateAddonItem(editingAddon.id, payload);
        setAddonItems((prev) => prev.map((a) => (a.id === editingAddon.id ? updated : a)));
        showToast(`已更新加購品項「${updated.name}」`);
      } else {
        const created = await createAddonItem(payload);
        setAddonItems((prev) => [...prev, created]);
        showToast(`已新增加購品項「${created.name}」`);
      }
      setShowAddonModal(false);
    } catch {
      showToast('儲存加購品項失敗', 'error');
    }
  };

  const handleToggleAddonActive = async (item: AddonItemDto) => {
    const nextVal = !item.is_active;
    try {
      const updated = await updateAddonItem(item.id, { is_active: nextVal });
      setAddonItems((prev) => prev.map((a) => (a.id === item.id ? updated : a)));
      showToast(`已${nextVal ? '上架' : '下架'}「${item.name}」`);
    } catch {
      showToast('切換狀態失敗', 'error');
    }
  };

  const handleConfirmDeleteAddon = async () => {
    if (!deletingItem || deletingItem.type !== 'addon') return;
    try {
      await deleteAddonItem(deletingItem.item.id);
      setAddonItems((prev) => prev.filter((a) => a.id !== deletingItem.item.id));
      showToast(`已刪除加購品項「${deletingItem.item.name}」`);
    } catch {
      showToast('刪除加購品項失敗', 'error');
    } finally {
      setDeletingItem(null);
    }
  };

  return {
    activeTab, setActiveTab,
    promoCodes, addonItems, passPlans, loading, toastMsg, showToast,
    searchQuery, setSearchQuery, channelFilter, setChannelFilter,
    statusFilter, setStatusFilter, posOnlyFilter, setPosOnlyFilter,
    filteredPromos, metrics, copiedPromoId, handleCopyPromoCode,
    showPromoModal, setShowPromoModal, editingPromo, promoForm, setPromoForm,
    handleOpenNewPromo, handleOpenEditPromo, handleSavePromo, handleTogglePromoField, handleConfirmDeletePromo,
    addonCategoryFilter, setAddonCategoryFilter, addonCategoryCounts, filteredAddonItems, reorderingAddonId,
    showAddonModal, setShowAddonModal, editingAddon, addonForm, setAddonForm,
    handleOpenNewAddon, handleOpenEditAddon, handleSaveAddon, handleToggleAddonActive, handleConfirmDeleteAddon, handleMoveAddon,
    deletingItem, setDeletingItem,
    ...passAndOverview
  };
}
