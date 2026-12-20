import React, { useState, useEffect, useMemo } from 'react';
import { 
  Ticket, 
  Plus, 
  Search, 
  Edit2, 
  Trash2, 
  Check, 
  X, 
  Tag, 
  Calendar, 
  Users, 
  Clock, 
  Sparkles, 
  ShoppingBag, 
  Zap, 
  AlertCircle,
  Percent,
  DollarSign,
  Gift,
  Layers,
  Copy,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import api from '../../api/axios';
import { copyTextReliable } from '../../utils/customer/clipboard';
import { useAdminPermissions, COUPON_WRITE } from '../../hooks/admin/useAdminPermissions';
import MemberDetailsModal from '../../components/MemberDetailsModal';
import { PassStatusReasonModal, PassRefundModal } from '../../components/admin/PassActionModals';
import {
  parsePercentInput,
  initPercentInputFromPromo,
  formatPercentConversionHint,
  formatPercentageBadge
} from '../../utils/promoPercent';

const DISCOUNT_TYPE_CONFIG = {
  fixed_order: {
    label: '整單折抵固定金額 ($)',
    shortLabel: '整單折抵',
    unit: 'NT$',
    icon: DollarSign,
    color: 'text-amber-800 bg-amber-50 border-amber-200'
  },
  fixed_per_pax: {
    label: '依人數每人折抵 ($)',
    shortLabel: '每人折抵',
    unit: 'NT$/人',
    icon: Users,
    color: 'text-[#8B5B43] bg-[#FAF7F2] border-[#E8DEC8]'
  },
  percentage: {
    label: '百分比折抵 (打幾折 / 折 %)',
    shortLabel: '折數優惠',
    unit: '折 / %',
    icon: Percent,
    color: 'text-rose-700 bg-rose-50 border-rose-200'
  },
  free_hours: {
    label: '贈送免費時數 (小時)',
    shortLabel: '贈送時數',
    unit: '小時',
    icon: Clock,
    color: 'text-emerald-700 bg-emerald-50 border-emerald-200'
  }
};

const CHANNEL_CONFIG = {
  all: { label: '全通路通用 (線上+櫃檯)', short: '全通路', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  online: { label: '僅限顧客線上預約', short: '線上專用', color: 'bg-sg-brown-soft text-sg-brown border-sg-line' },
  pos: { label: '僅限現場 POS 櫃檯', short: '現場櫃檯', color: 'bg-amber-50 text-amber-900 border-amber-200' }
};

const ADDON_CATEGORIES = {
  charm: { label: '吊飾配件', icon: Sparkles, color: 'text-amber-800 bg-amber-50 border-amber-200' },
  service: { label: '專人服務', icon: Clock, color: 'text-[#8B5B43] bg-[#FAF7F2] border-[#E8DEC8]' },
  other: { label: '其他周邊', icon: ShoppingBag, color: 'text-stone-700 bg-stone-50 border-stone-200' }
};

export default function CouponsPage() {
  const { can } = useAdminPermissions();
  const canCouponWrite = can(COUPON_WRITE);
  const [activeTab, setActiveTab] = useState('coupons'); // 'coupons' | 'addons' | 'plans'
  const [promoCodes, setPromoCodes] = useState([]);
  const [addonItems, setAddonItems] = useState([]);
  const [passPlans, setPassPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);

  // Filters for Coupons
  const [searchQuery, setSearchQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [posOnlyFilter, setPosOnlyFilter] = useState(false);

  // Modal states for Coupons
  const [showPromoModal, setShowPromoModal] = useState(false);
  const [editingPromo, setEditingPromo] = useState(null);
  const [promoForm, setPromoForm] = useState({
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
  });

  // Modal states for Addon Items
  const [showAddonModal, setShowAddonModal] = useState(false);
  const [editingAddon, setEditingAddon] = useState(null);
  const [addonForm, setAddonForm] = useState({
    name: '',
    price: 30,
    category: 'charm',
    sort_order: 0,
    is_active: true
  });

  // Modal states for Pass Plans (Section 3.9)
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    pass_type: 'TIME_PASS',
    price: 600,
    original_value: '',
    total_quota: 5,
    unit_name: '小時',
    description: '',
    max_hours_per_day: '',
    max_days_per_week: '',
    max_hours_per_week: '',
    valid_days: '',
    day_restriction: 'ALL',
    is_active: true,
    checkout_effect: '',
    checkout_scope: 'entry',
    checkout_value: ''
  });

  // Delete confirmation
  const [deletingItem, setDeletingItem] = useState(null); // { type: 'promo' | 'addon', item }

  // Store-wide passes overview state (Round 46 Item 3)
  const [passOverviewList, setPassOverviewList] = useState([]);
  const [passOverviewSummary, setPassOverviewSummary] = useState(null);
  const [passOverviewLoading, setPassOverviewLoading] = useState(false);
  const [passStatusFilter, setPassStatusFilter] = useState('ALL');
  const [passPlanFilter, setPassPlanFilter] = useState('all');
  const [passExpiringDays, setPassExpiringDays] = useState('');
  const [passSearchQuery, setPassSearchQuery] = useState('');
  const [passPage, setPassPage] = useState(1);
  const [passTotal, setPassTotal] = useState(0);
  const [passTotalPages, setPassTotalPages] = useState(1);
  const [selectedPassMember, setSelectedPassMember] = useState(null);
  const [passStatusTarget, setPassStatusTarget] = useState(null);
  const [passRefundTarget, setPassRefundTarget] = useState(null);
  const [copiedPromoId, setCopiedPromoId] = useState(null);
  const [addonCategoryFilter, setAddonCategoryFilter] = useState('all');
  const [reorderingAddonId, setReorderingAddonId] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToastMsg({ msg, type });
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const [promosRes, addonsRes, plansRes] = await Promise.all([
        api.get('/checkout/promo-codes'),
        api.get('/checkout/addons'),
        api.get('/passes/admin/plans').catch(() => ({ data: [] }))
      ]);
      setPromoCodes(promosRes.data || []);
      setAddonItems(addonsRes.data || []);
      setPassPlans(plansRes.data || []);
    } catch (err) {
      console.error('Failed to load coupons, addons, or pass plans:', err);
      showToast('載入卡券或品項資料失敗', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const fetchPassesOverview = async () => {
    setPassOverviewLoading(true);
    try {
      const [summaryRes, listRes] = await Promise.all([
        api.get('/passes/admin/summary'),
        api.get('/passes/admin/all', {
          params: {
            status: passExpiringDays ? undefined : (passStatusFilter !== 'ALL' ? passStatusFilter : undefined),
            plan_id: passPlanFilter !== 'all' ? passPlanFilter : undefined,
            expiring_days: passExpiringDays || undefined,
            q: passSearchQuery.trim() || undefined,
            page: passPage,
            limit: 30
          }
        })
      ]);
      setPassOverviewSummary(summaryRes.data || null);
      setPassOverviewList(listRes.data?.passes || []);
      setPassTotal(listRes.data?.total ?? 0);
      setPassTotalPages(listRes.data?.totalPages ?? 1);
    } catch (err) {
      console.error('Failed to load passes overview:', err);
      showToast('載入卡券總表失敗', 'error');
    } finally {
      setPassOverviewLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'all_passes') {
      fetchPassesOverview();
    }
  }, [activeTab, passStatusFilter, passPlanFilter, passExpiringDays, passSearchQuery, passPage]);

  const handleOpenMemberFromPass = async (passRow) => {
    if (!passRow?.user?.id) return;
    try {
      const res = await api.get(`/users/${passRow.user.id}`);
      setSelectedPassMember(res.data?.user || res.data || passRow.user);
    } catch {
      setSelectedPassMember(passRow.user);
    }
  };

  const sortedAddonItems = useMemo(() => {
    return [...addonItems].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.id ?? 0) - (b.id ?? 0)
    );
  }, [addonItems]);

  const addonCategoryCounts = useMemo(() => {
    const counts = { all: sortedAddonItems.length, charm: 0, service: 0, other: 0 };
    for (const item of sortedAddonItems) {
      const key = ADDON_CATEGORIES[item.category] ? item.category : 'charm';
      counts[key] += 1;
    }
    return counts;
  }, [sortedAddonItems]);

  const filteredAddonItems = useMemo(() => {
    if (addonCategoryFilter === 'all') return sortedAddonItems;
    return sortedAddonItems.filter((a) => (a.category || 'charm') === addonCategoryFilter);
  }, [sortedAddonItems, addonCategoryFilter]);

  const handleCopyPromoCode = async (promo) => {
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

  const handleMoveAddon = async (item, direction) => {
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
        updates.map((u) => api.put(`/checkout/addons/${u.id}`, { sort_order: u.nextSort }))
      );
      const updatedMap = new Map(results.map((r) => [r.data.id, r.data]));
      setAddonItems((prev) =>
        prev
          .map((a) => (updatedMap.has(a.id) ? updatedMap.get(a.id) : a))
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

  // Filtered coupons
  const filteredPromos = useMemo(() => {
    return promoCodes.filter(p => {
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

  // Metrics
  const metrics = useMemo(() => {
    const totalCoupons = promoCodes.length;
    const activeCoupons = promoCodes.filter(p => p.is_active).length;
    const posQuickCoupons = promoCodes.filter(p => p.is_pos_quick_select).length;
    const totalUses = promoCodes.reduce((s, p) => s + (p.used_count || 0), 0);
    return { totalCoupons, activeCoupons, posQuickCoupons, totalUses };
  }, [promoCodes]);

  // Open modal for new promo
  const handleOpenNewPromo = () => {
    setEditingPromo(null);
    setPromoForm({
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
    });
    setShowPromoModal(true);
  };

  // Open modal for editing promo
  const handleOpenEditPromo = (promo) => {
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

  // Save promo code (create or update)
  const handleSavePromo = async (e) => {
    e.preventDefault();
    const cleanCode = promoForm.code.trim().toUpperCase();
    if (!cleanCode || !promoForm.name.trim()) {
      showToast('請填寫優惠碼代號與顯示名稱', 'error');
      return;
    }

    let finalDiscountValue = parseInt(promoForm.discount_value, 10) || 0;
    let finalPercentOff;
    if (promoForm.discount_type === 'percentage') {
      const parsed = parsePercentInput({ mode: promoForm.percent_mode, value: promoForm.percent_input });
      if (!parsed.valid) {
        showToast(parsed.error, 'error');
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
        ? parseInt(promoForm.max_discount_amount, 10)
        : null,
      min_pax: parseInt(promoForm.min_pax, 10) || 1,
      min_hours: parseInt(promoForm.min_hours, 10) || 1,
      min_amount: parseInt(promoForm.min_amount, 10) || 0,
      max_uses: promoForm.max_uses !== '' && promoForm.max_uses !== null
        ? parseInt(promoForm.max_uses, 10)
        : null,
      max_uses_per_user: promoForm.max_uses_per_user !== '' && promoForm.max_uses_per_user !== null
        ? parseInt(promoForm.max_uses_per_user, 10)
        : null,
      start_date: promoForm.start_date ? promoForm.start_date : null,
      end_date: promoForm.end_date ? promoForm.end_date : null,
    };

    try {
      if (editingPromo) {
        const res = await api.put(`/checkout/promo-codes/${editingPromo.id}`, payload);
        setPromoCodes(prev => prev.map(p => p.id === editingPromo.id ? res.data : p));
        showToast(`已成功更新優惠券「${res.data.name}」`);
      } else {
        const res = await api.post('/checkout/promo-codes', payload);
        setPromoCodes(prev => [res.data, ...prev]);
        showToast(`已成功新增優惠券「${res.data.name}」`);
      }
      setShowPromoModal(false);
    } catch (err) {
      showToast(err.response?.data?.error || '儲存優惠券失敗', 'error');
    }
  };

  // Toggle quick fields
  const handleTogglePromoField = async (promo, field) => {
    const nextVal = !promo[field];
    try {
      const res = await api.put(`/checkout/promo-codes/${promo.id}`, {
        [field]: nextVal
      });
      setPromoCodes(prev => prev.map(p => p.id === promo.id ? res.data : p));
      showToast(
        field === 'is_pos_quick_select'
          ? `已${nextVal ? '開啟' : '關閉'}「${promo.name}」櫃檯快捷`
          : `已${nextVal ? '啟用' : '停用'}「${promo.name}」`
      );
    } catch (err) {
      showToast('切換狀態失敗', 'error');
    }
  };

  // Delete Promo
  const handleConfirmDeletePromo = async () => {
    if (!deletingItem || deletingItem.type !== 'promo') return;
    try {
      await api.delete(`/checkout/promo-codes/${deletingItem.item.id}`);
      setPromoCodes(prev => prev.filter(p => p.id !== deletingItem.item.id));
      showToast(`已刪除優惠券「${deletingItem.item.name}」`);
    } catch (err) {
      showToast('刪除優惠券失敗', 'error');
    } finally {
      setDeletingItem(null);
    }
  };

  // Addon Handlers
  const handleOpenNewAddon = () => {
    setEditingAddon(null);
    setAddonForm({
      name: '',
      price: 30,
      category: 'charm',
      sort_order: addonItems.length,
      is_active: true
    });
    setShowAddonModal(true);
  };

  const handleOpenEditAddon = (item) => {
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

  const handleSaveAddon = async (e) => {
    e.preventDefault();
    if (!addonForm.name.trim()) {
      showToast('請輸入品項名稱', 'error');
      return;
    }
    const payload = {
      name: addonForm.name.trim(),
      price: parseInt(addonForm.price, 10) || 0,
      category: addonForm.category,
      sort_order: parseInt(addonForm.sort_order, 10) || 0,
      is_active: Boolean(addonForm.is_active)
    };
    try {
      if (editingAddon) {
        const res = await api.put(`/checkout/addons/${editingAddon.id}`, payload);
        setAddonItems(prev => prev.map(a => a.id === editingAddon.id ? res.data : a));
        showToast(`已更新加購品項「${res.data.name}」`);
      } else {
        const res = await api.post('/checkout/addons', payload);
        setAddonItems(prev => [...prev, res.data]);
        showToast(`已新增加購品項「${res.data.name}」`);
      }
      setShowAddonModal(false);
    } catch (err) {
      showToast('儲存加購品項失敗', 'error');
    }
  };

  const handleToggleAddonActive = async (item) => {
    const nextVal = !item.is_active;
    try {
      const res = await api.put(`/checkout/addons/${item.id}`, { is_active: nextVal });
      setAddonItems(prev => prev.map(a => a.id === item.id ? res.data : a));
      showToast(`已${nextVal ? '上架' : '下架'}「${item.name}」`);
    } catch (err) {
      showToast('切換狀態失敗', 'error');
    }
  };

  const handleConfirmDeleteAddon = async () => {
    if (!deletingItem || deletingItem.type !== 'addon') return;
    try {
      await api.delete(`/checkout/addons/${deletingItem.item.id}`);
      setAddonItems(prev => prev.filter(a => a.id !== deletingItem.item.id));
      showToast(`已刪除加購品項「${deletingItem.item.name}」`);
    } catch (err) {
      showToast('刪除加購品項失敗', 'error');
    } finally {
      setDeletingItem(null);
    }
  };

  const handleOpenNewPlan = () => {
    setEditingPlan(null);
    setPlanForm({
      name: '',
      pass_type: 'TIME_PASS',
      price: 600,
      original_value: '',
      total_quota: 5,
      unit_name: '小時',
      description: '',
      max_hours_per_day: '',
      max_days_per_week: '',
      max_hours_per_week: '',
      valid_days: '',
      day_restriction: 'ALL',
      is_active: true,
      checkout_effect: '',
      checkout_scope: 'entry',
      checkout_value: ''
    });
    setShowPlanModal(true);
  };

  const handleOpenEditPlan = (plan) => {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name || '',
      pass_type: plan.pass_type || 'TIME_PASS',
      price: plan.price != null ? plan.price : 0,
      original_value: plan.original_value != null ? plan.original_value : '',
      total_quota: plan.total_quota != null ? plan.total_quota : '',
      unit_name: plan.unit_name || '次',
      description: plan.description || '',
      max_hours_per_day: plan.max_hours_per_day != null ? plan.max_hours_per_day : '',
      max_days_per_week: plan.max_days_per_week != null ? plan.max_days_per_week : '',
      max_hours_per_week: plan.max_hours_per_week != null ? plan.max_hours_per_week : '',
      valid_days: plan.valid_days != null ? plan.valid_days : '',
      day_restriction: plan.day_restriction || 'ALL',
      is_active: plan.is_active !== false,
      checkout_effect: plan.checkout_effect || '',
      checkout_scope: plan.checkout_scope || 'entry',
      checkout_value: plan.checkout_value != null ? plan.checkout_value : ''
    });
    setShowPlanModal(true);
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    if (!planForm.name.trim()) {
      showToast('請填寫方案名稱', 'error');
      return;
    }
    try {
      const allowNullQuota = planForm.pass_type === 'MONTHLY_PASS' || planForm.pass_type === 'TIME_PASS';
      const payload = {
        ...planForm,
        name: planForm.name.trim(),
        price: planForm.price === '' || planForm.price === null ? '' : Number(planForm.price),
        original_value: planForm.original_value !== '' && planForm.original_value !== null ? Number(planForm.original_value) : null,
        total_quota: (planForm.total_quota === '' || planForm.total_quota === null)
          ? (allowNullQuota ? null : '')
          : Number(planForm.total_quota),
        unit_name: (planForm.unit_name || '').trim(),
        max_hours_per_day: planForm.max_hours_per_day !== '' && planForm.max_hours_per_day !== null ? Number(planForm.max_hours_per_day) : null,
        max_days_per_week: planForm.max_days_per_week !== '' && planForm.max_days_per_week !== null ? Number(planForm.max_days_per_week) : null,
        max_hours_per_week: planForm.max_hours_per_week !== '' && planForm.max_hours_per_week !== null ? Number(planForm.max_hours_per_week) : null,
        valid_days: planForm.valid_days !== '' && planForm.valid_days !== null ? Number(planForm.valid_days) : null,
        checkout_effect: planForm.checkout_effect || null,
        checkout_scope: planForm.checkout_scope || 'entry',
        checkout_value: planForm.checkout_value !== '' && planForm.checkout_value !== null ? Number(planForm.checkout_value) : null,
      };

      if (editingPlan) {
        await api.put(`/passes/admin/plans/${editingPlan.id}`, payload);
        showToast('方案更新成功');
      } else {
        await api.post('/passes/admin/plans', payload);
        showToast('方案建立成功');
      }
      setShowPlanModal(false);
      fetchData();
    } catch (err) {
      console.error('Failed to save pass plan:', err);
      showToast(err.response?.data?.error || '儲存卡券方案失敗', 'error');
    }
  };

  const handleTogglePlanActive = async (plan) => {
    try {
      await api.put(`/passes/admin/plans/${plan.id}`, { is_active: !plan.is_active });
      showToast(`已${!plan.is_active ? '啟用' : '停用'}「${plan.name}」`);
      fetchData();
    } catch (err) {
      showToast('切換方案狀態失敗', 'error');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed top-6 right-6 z-[200] px-4 py-3 rounded-2xl shadow-lg border text-sm font-bold flex items-center gap-2 animate-in slide-in-from-top-4 duration-200 ${
            toastMsg.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {toastMsg.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
          <span>{toastMsg.msg}</span>
        </div>
      )}

      {!canCouponWrite && (
        <div
          data-testid="coupons-readonly-banner"
          className="px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-bold flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>唯讀：需要卡券與優惠權限才能修改</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        {/* Tab Switcher */}
        <div className="bg-white border border-[#E8DEC8] p-1 rounded-xl flex items-center gap-1 shadow-2xs max-w-full overflow-x-auto min-w-0">
          <button
            type="button"
            data-testid="coupons-tab-coupons"
            onClick={() => setActiveTab('coupons')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'coupons'
                ? 'bg-[#8B5B43] text-white shadow-xs'
                : 'text-[#6D5D52] hover:text-[#3E332B] hover:bg-[#FAF7F2]'
            }`}
          >
            <Ticket className="w-3.5 h-3.5 shrink-0" />
            <span>折扣碼與通用優惠券 ({promoCodes.length})</span>
          </button>
          <button
            type="button"
            data-testid="coupons-tab-addons"
            onClick={() => setActiveTab('addons')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'addons'
                ? 'bg-[#8B5B43] text-white shadow-xs'
                : 'text-[#6D5D52] hover:text-[#3E332B] hover:bg-[#FAF7F2]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>加購品項與周邊 ({addonItems.length})</span>
          </button>
          <button
            type="button"
            data-testid="coupons-tab-plans"
            onClick={() => setActiveTab('plans')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'plans'
                ? 'bg-[#8B5B43] text-white shadow-xs'
                : 'text-[#6D5D52] hover:text-[#3E332B] hover:bg-[#FAF7F2]'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>會員卡券方案 ({passPlans.length})</span>
          </button>
          <button
            type="button"
            data-testid="coupons-tab-all-passes"
            onClick={() => setActiveTab('all_passes')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'all_passes'
                ? 'bg-[#8B5B43] text-white shadow-xs'
                : 'text-[#6D5D52] hover:text-[#3E332B] hover:bg-[#FAF7F2]'
            }`}
          >
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span>卡券總表</span>
          </button>
        </div>

        {/* Single Unified Primary Action Button */}
        {canCouponWrite && activeTab === 'coupons' && (
          <button
            type="button"
            data-testid="coupons-primary-add-btn"
            onClick={handleOpenNewPromo}
            className="self-start sm:self-auto px-4 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>新增優惠券</span>
          </button>
        )}
        {canCouponWrite && activeTab === 'addons' && (
          <button
            type="button"
            data-testid="coupons-primary-add-btn"
            onClick={handleOpenNewAddon}
            className="self-start sm:self-auto px-4 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>新增加購品項</span>
          </button>
        )}
        {canCouponWrite && activeTab === 'plans' && (
          <button
            type="button"
            data-testid="coupons-primary-add-btn"
            onClick={handleOpenNewPlan}
            className="self-start sm:self-auto px-4 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>新增卡券方案</span>
          </button>
        )}
      </div>

      {/* TAB 1: COUPONS & PROMO CODES */}
      {activeTab === 'coupons' && (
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
              {/* Search */}
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-[#8C8279] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="搜尋代碼、活動名稱或說明..."
                  className="w-full pl-9 pr-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-medium text-[#3E332B] placeholder-[#8C8279] focus:outline-none focus:border-[#8B5B43]"
                />
              </div>

              {/* Channel Filter */}
              <select
                value={channelFilter}
                onChange={e => setChannelFilter(e.target.value)}
                className="px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              >
                <option value="all">通路：全部通路</option>
                <option value="online">通路：線上專用</option>
                <option value="pos">通路：櫃檯現場專用</option>
              </select>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
              >
                <option value="all">狀態：全部</option>
                <option value="active">狀態：僅顯示啟用中</option>
                <option value="inactive">狀態：僅顯示已停用</option>
              </select>
            </div>

            {/* Quick POS Filter Toggle */}
            <label className="flex items-center gap-2 text-xs font-bold text-[#6D5D52] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={posOnlyFilter}
                onChange={e => setPosOnlyFilter(e.target.checked)}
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
              {filteredPromos.map(promo => {
                const typeCfg = DISCOUNT_TYPE_CONFIG[promo.discount_type] || DISCOUNT_TYPE_CONFIG.fixed_order;
                const channelCfg = CHANNEL_CONFIG[promo.channel] || CHANNEL_CONFIG.all;
                const isExpired = promo.end_date && new Date(promo.end_date) < new Date();

                // Format discount label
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
                      {/* Top Bar: Code + Copy, Channel, POS Quick, Single Status/Expired Badge */}
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <div className="inline-flex items-center rounded-lg bg-[#FAF7F2] border border-[#E8DEC8] overflow-hidden">
                            <span className="font-mono font-black text-xs px-2.5 py-1 text-[#8B5B43]">
                              {promo.code}
                            </span>
                            <button
                              type="button"
                              data-testid={`copy-promo-code-${promo.code}`}
                              onClick={() => handleCopyPromoCode(promo)}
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

                      {/* Title & Description */}
                      <h3 className="font-extrabold text-base text-[#3E332B] line-clamp-1">{promo.name}</h3>
                      {promo.description && (
                        <p className="text-xs text-[#8C8279] mt-1 line-clamp-2">{promo.description}</p>
                      )}

                      {/* Main Discount Display */}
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

                      {/* Condition Badges */}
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

                      {/* Validity & Usage Counts */}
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

                    {/* Bottom Actions Bar */}
                    {canCouponWrite && (
                      <div className="mt-4 pt-3 border-t border-[#E8DEC8] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTogglePromoField(promo, 'is_pos_quick_select')}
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
                            onClick={() => handleTogglePromoField(promo, 'is_active')}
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
                            onClick={() => handleOpenEditPromo(promo)}
                            className="p-1.5 text-[#6D5D52] hover:text-[#8B5B43] hover:bg-[#FAF7F2] rounded-lg transition-colors"
                            title="編輯優惠券"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingItem({ type: 'promo', item: promo })}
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
      )}

      {/* TAB 2: ADDON ITEMS & MERCHANDISE */}
      {activeTab === 'addons' && (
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
                  const catCfg = ADDON_CATEGORIES[item.category] || ADDON_CATEGORIES.charm;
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
                                onClick={() => handleMoveAddon(item, -1)}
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
                                onClick={() => handleMoveAddon(item, 1)}
                                className="p-1.5 border-l border-[#E8DEC8] text-[#6D5D52] hover:bg-[#EFE6DA] hover:text-[#3E332B] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                title="下移排序"
                                aria-label="下移排序"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleAddonActive(item)}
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
                              onClick={() => handleOpenEditAddon(item)}
                              className="p-1.5 text-[#6D5D52] hover:text-[#8B5B43] hover:bg-[#FAF7F2] rounded-lg transition-colors"
                              title="編輯品項"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingItem({ type: 'addon', item })}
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
      )}

      {/* TAB 3: MEMBER PASS PLANS (Section 3.9) */}
      {activeTab === 'plans' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#E8DEC8] p-5 shadow-2xs space-y-4">
            <div>
              <h3 className="font-extrabold text-base text-[#3E332B]">會員卡券方案範本</h3>
              <p className="text-xs text-[#8C8279] mt-0.5">
                定義時數券、計次卡與方案的結帳折抵規則（折抵方式、範圍與金額），由店員或系統發行給會員。
              </p>
            </div>

            {loading ? (
              <div className="py-12 text-center text-[#8C8279]">載入卡券方案中...</div>
            ) : passPlans.length === 0 ? (
              <div className="py-12 text-center text-[#8C8279]">
                <Layers className="w-10 h-10 mx-auto text-[#D5CFC9] mb-2" />
                <p className="font-bold text-[#3E332B]">尚未建立任何卡券方案</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {passPlans.map(plan => {
                  const passTypeLabels = {
                    TIME_PASS: '時數券',
                    PUNCH_CARD: '計次卡',
                    MONTHLY_PASS: '月票',
                    DISCOUNT_VOUCHER: '折扣券'
                  };
                  const effectLabels = {
                    entry_hours: '每單位折 1 小時入場',
                    entry_full: '每次折一位入場費',
                    percent_off: '打折優惠',
                    fixed_amount: `每次折固定金額 NT$${plan.checkout_value || 0}`
                  };
                  return (
                    <div
                      key={plan.id}
                      className={`rounded-2xl border p-5 shadow-2xs hover:shadow-warm transition-all relative flex flex-col justify-between ${
                        plan.is_active ? 'bg-white border-[#E8DEC8]' : 'bg-stone-50/70 border-stone-200 opacity-80'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#FAF7F2] text-[#8B5B43] border border-[#E8DEC8]">
                            {passTypeLabels[plan.pass_type] || plan.pass_type}
                          </span>
                          {!canCouponWrite && (
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                plan.is_active
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-stone-100 text-stone-600 border-stone-200'
                              }`}
                            >
                              {plan.is_active ? '啟用中' : '已停用'}
                            </span>
                          )}
                        </div>

                        <h4 className="font-extrabold text-base text-[#3E332B]">{plan.name}</h4>
                        {plan.description && (
                          <p className="text-xs text-[#8C8279] mt-1 line-clamp-2">{plan.description}</p>
                        )}

                        <div className="mt-3.5 p-3 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8]/80 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#8C8279] shrink-0">售價 / 額度</span>
                            <span className="font-extrabold text-[#3E332B] text-right font-mono">
                              NT$ {plan.price} / {plan.total_quota != null ? `${plan.total_quota} ${plan.unit_name || '次'}` : '不限次數'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#8C8279] shrink-0">折抵方式</span>
                            <span className="font-bold text-[#8B5B43] text-right">
                              {effectLabels[plan.checkout_effect] || '依卡券類型（預設）'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#8C8279] shrink-0">折抵範圍</span>
                            <span className="font-medium text-[#3E332B] text-right">
                              {plan.checkout_scope === 'all' ? '入場＋智能板＋加購' : '只折入場'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#8C8279] shrink-0">有效期限</span>
                            <span className="font-medium text-[#3E332B] text-right">
                              {plan.valid_days ? `${plan.valid_days} 天` : '永久有效'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {canCouponWrite && (
                        <div className="mt-4 pt-3 border-t border-[#E8DEC8]/70 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleTogglePlanActive(plan)}
                            className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition-colors inline-flex items-center gap-1.5 ${
                              plan.is_active
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                                : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                plan.is_active ? 'bg-emerald-600' : 'bg-stone-400'
                              }`}
                            />
                            <span>{plan.is_active ? '啟用中' : '已停用'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditPlan(plan)}
                            className="px-3 py-1 bg-white hover:bg-[#FAF7F2] text-[#8B5B43] border border-[#E8DEC8] rounded-lg text-xs font-bold transition-colors flex items-center gap-1"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>編輯</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PROMO ADD / EDIT MODAL */}
      {activeTab === 'all_passes' && (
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
                onChange={(e) => { setPassSearchQuery(e.target.value); setPassPage(1); }}
                placeholder="搜尋會員姓名、電話或卡號..."
                className="w-full pl-9 pr-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B]"
              />
            </div>

            <select
              value={passStatusFilter}
              disabled={Boolean(passExpiringDays)}
              onChange={(e) => { setPassStatusFilter(e.target.value); setPassPage(1); }}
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
              onChange={(e) => { setPassPlanFilter(e.target.value); setPassPage(1); }}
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
                setPassPage(1);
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
                          onClick={() => handleOpenMemberFromPass(p)}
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
                                onClick={() => setPassStatusTarget({ pass: p, nextStatus: 'REVOKED' })}
                                className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold"
                              >
                                作廢
                              </button>
                            )}
                            {p.status === 'REVOKED' && (
                              <button
                                type="button"
                                onClick={() => setPassStatusTarget({ pass: p, nextStatus: 'ACTIVE' })}
                                className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF7F2] text-[#8B5B43] border border-[#E8DEC8] font-bold"
                              >
                                恢復
                              </button>
                            )}
                            {p.source_type === 'sale' && p.refundable_remaining > 0 && (
                              <button
                                type="button"
                                onClick={() => setPassRefundTarget(p)}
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
      )}

      {showPromoModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setShowPromoModal(false)} />
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden relative z-10 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4.5 bg-[#FAF7F2] border-b border-[#E8DEC8] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white border border-[#E8DEC8] flex items-center justify-center text-[#8B5B43]">
                  <Ticket className="w-4 h-4" />
                </div>
                <h3 className="font-extrabold text-lg text-[#3E332B]">
                  {editingPromo ? '編輯優惠券 / 折扣碼' : '新增優惠券 / 折扣碼'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPromoModal(false)}
                className="p-1.5 text-[#8C8279] hover:text-[#3E332B] rounded-full hover:bg-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSavePromo} className="p-6 overflow-y-auto space-y-5 flex-1">
              {/* Basic Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">
                    優惠代碼 (Code) *
                  </label>
                  <input
                    type="text"
                    required
                    value={promoForm.code}
                    onChange={e => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                    placeholder="例如: CHECKIN50, VIP10OFF"
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-mono font-bold uppercase text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  />
                  <p className="text-[12px] text-[#8C8279] mt-1">顧客線上輸入或櫃檯輸入之代號，英數字自動轉大寫</p>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">
                    顯示名稱 (Title) *
                  </label>
                  <input
                    type="text"
                    required
                    value={promoForm.name}
                    onChange={e => setPromoForm({ ...promoForm, name: e.target.value })}
                    placeholder="例如: IG拍照打卡折50元、雙人同行9折"
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  />
                  <p className="text-[12px] text-[#8C8279] mt-1">顯示於預約單明細、結帳單與 POS 快捷按鈕</p>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="text-xs font-bold text-[#3E332B] block mb-1">說明與備註</label>
                <textarea
                  rows={2}
                  value={promoForm.description}
                  onChange={e => setPromoForm({ ...promoForm, description: e.target.value })}
                  placeholder="補充說明活動規則、出示憑證或適用條件..."
                  className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                />
              </div>

              {/* Channel & Scope */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">適用通路渠道</label>
                  <select
                    value={promoForm.channel}
                    onChange={e => setPromoForm({ ...promoForm, channel: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  >
                    <option value="all">全通路通用（線上顧客預約 + 櫃檯現場結帳）</option>
                    <option value="online">僅限線上顧客預約（LINE 預約時輸入）</option>
                    <option value="pos">僅限現場櫃檯（店員結帳時套用）</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">平假日適用限制</label>
                  <select
                    value={promoForm.day_type_limit}
                    onChange={e => setPromoForm({ ...promoForm, day_type_limit: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  >
                    <option value="all">平假日皆適用</option>
                    <option value="weekday">僅限平日（週一至週五）</option>
                    <option value="weekend">僅限假日（週六、週日）</option>
                  </select>
                </div>
              </div>

              {/* Discount Type & Value */}
              <div className="bg-[#FAF7F2] p-4 rounded-2xl border border-[#E8DEC8] space-y-3">
                <div className="text-xs font-black text-[#8B5B43] flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  <span>折扣計算方式與數值設定</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">折扣類型</label>
                    <select
                      data-testid="coupon-discount-type-select"
                      value={promoForm.discount_type}
                      onChange={e => setPromoForm({ ...promoForm, discount_type: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                    >
                      <option value="fixed_order">整單折抵固定金額 ($)</option>
                      <option value="fixed_per_pax">依人數每人折抵 ($)</option>
                      <option value="percentage">百分比折抵 (打幾折 / 折 %)</option>
                      <option value="free_hours">贈送免費時數 (小時)</option>
                    </select>
                  </div>

                  {promoForm.discount_type === 'percentage' ? (
                    <div>
                      <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">輸入方式與折數</label>
                      <div className="flex gap-1 mb-1.5">
                        <button
                          type="button"
                          data-testid="coupon-pct-mode-zhe"
                          onClick={() => setPromoForm(prev => ({ ...prev, percent_mode: 'zhe', percent_input: prev.percent_mode === 'zhe' ? prev.percent_input : '9' }))}
                          className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border ${
                            promoForm.percent_mode === 'zhe'
                              ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                              : 'bg-white text-[#3E332B] border-[#E8DEC8]'
                          }`}
                        >
                          打幾折
                        </button>
                        <button
                          type="button"
                          data-testid="coupon-pct-mode-pct"
                          onClick={() => setPromoForm(prev => ({ ...prev, percent_mode: 'pct', percent_input: prev.percent_mode === 'pct' ? prev.percent_input : '10' }))}
                          className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border ${
                            promoForm.percent_mode === 'pct'
                              ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                              : 'bg-white text-[#3E332B] border-[#E8DEC8]'
                          }`}
                        >
                          折掉幾 %
                        </button>
                      </div>
                      <input
                        type="number"
                        required
                        data-testid="coupon-pct-value-input"
                        min={promoForm.percent_mode === 'zhe' ? '1' : '1'}
                        max={promoForm.percent_mode === 'zhe' ? '9.9' : '99'}
                        step={promoForm.percent_mode === 'zhe' ? '0.1' : '1'}
                        value={promoForm.percent_input}
                        onChange={e => setPromoForm({ ...promoForm, percent_input: e.target.value })}
                        placeholder={promoForm.percent_mode === 'zhe' ? '例：9 或 8.5' : '例：10 或 60'}
                        className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-black text-[#8B5B43]"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">
                        折抵數值 ({DISCOUNT_TYPE_CONFIG[promoForm.discount_type]?.unit})
                      </label>
                      <input
                        type="number"
                        required
                        min="1"
                        value={promoForm.discount_value}
                        onChange={e => setPromoForm({ ...promoForm, discount_value: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-black text-[#8B5B43]"
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">
                      單筆最高折抵上限 ($，選填)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={promoForm.max_discount_amount}
                      onChange={e => setPromoForm({ ...promoForm, max_discount_amount: e.target.value })}
                      placeholder="無上限請留空"
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                    />
                  </div>
                </div>

                {promoForm.discount_type === 'percentage' && (
                  <div data-testid="coupon-pct-conversion-hint" className="text-[12px] font-bold text-[#8B5B43]">
                    {(() => {
                      const parsed = parsePercentInput({ mode: promoForm.percent_mode, value: promoForm.percent_input });
                      return parsed.valid
                        ? formatPercentConversionHint(parsed.percent_off, 600)
                        : parsed.error;
                    })()}
                  </div>
                )}
              </div>

              {/* Thresholds & Mode limits */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">最低人數門檻</label>
                  <input
                    type="number"
                    min="1"
                    value={promoForm.min_pax}
                    onChange={e => setPromoForm({ ...promoForm, min_pax: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">最低預約時數</label>
                  <input
                    type="number"
                    min="1"
                    value={promoForm.min_hours}
                    onChange={e => setPromoForm({ ...promoForm, min_hours: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">最低消費門檻 ($)</label>
                  <input
                    type="number"
                    min="0"
                    value={promoForm.min_amount}
                    onChange={e => setPromoForm({ ...promoForm, min_amount: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">方案限制</label>
                  <select
                    value={promoForm.mode_limit}
                    onChange={e => setPromoForm({ ...promoForm, mode_limit: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  >
                    <option value="all">全方案適用</option>
                    <option value="hourly">僅一般計時</option>
                    <option value="unlimited">僅不限時方案</option>
                  </select>
                </div>
              </div>

              {/* Usage & Date Limits */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">總使用次數上限</label>
                  <input
                    type="number"
                    min="1"
                    value={promoForm.max_uses}
                    onChange={e => setPromoForm({ ...promoForm, max_uses: e.target.value })}
                    placeholder="無上限留空"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">每位會員限用次數</label>
                  <input
                    type="number"
                    min="1"
                    value={promoForm.max_uses_per_user}
                    onChange={e => setPromoForm({ ...promoForm, max_uses_per_user: e.target.value })}
                    placeholder="無限制留空"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">開始生效日期</label>
                  <input
                    type="date"
                    value={promoForm.start_date}
                    onChange={e => setPromoForm({ ...promoForm, start_date: e.target.value })}
                    className="w-full px-2 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs text-[#3E332B]"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">截止日期</label>
                  <input
                    type="date"
                    value={promoForm.end_date}
                    onChange={e => setPromoForm({ ...promoForm, end_date: e.target.value })}
                    className="w-full px-2 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs text-[#3E332B]"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="pt-2 border-t border-[#E8DEC8] flex flex-wrap items-center justify-between gap-4">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-extrabold text-amber-900">
                  <input
                    type="checkbox"
                    checked={promoForm.is_pos_quick_select}
                    onChange={e => setPromoForm({ ...promoForm, is_pos_quick_select: e.target.checked })}
                    className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
                  />
                  <span>設為 POS 現場結帳快捷鍵（店員可在結帳頁面一鍵點擊帶入）</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#3E332B]">
                  <input
                    type="checkbox"
                    checked={promoForm.is_active}
                    onChange={e => setPromoForm({ ...promoForm, is_active: e.target.checked })}
                    className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
                  />
                  <span>即刻啟用生效</span>
                </label>
              </div>

              {/* Modal Actions */}
              <div className="pt-4 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPromoModal(false)}
                  className="px-4 py-2 bg-white hover:bg-[#FAF7F2] text-[#6D5D52] text-xs font-bold rounded-xl border border-[#E8DEC8] transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
                >
                  {editingPromo ? '儲存變更' : '確認建立優惠券'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADDON ITEM ADD / EDIT MODAL */}
      {showAddonModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setShowAddonModal(false)} />
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden relative z-10 flex flex-col animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4.5 bg-[#FAF7F2] border-b border-[#E8DEC8] flex items-center justify-between">
              <h3 className="font-extrabold text-base text-[#3E332B]">
                {editingAddon ? '編輯加購品項' : '新增加購品項'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddonModal(false)}
                className="p-1.5 text-[#8C8279] hover:text-[#3E332B] rounded-full hover:bg-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAddon} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-[#3E332B] block mb-1">品項名稱 *</label>
                <input
                  type="text"
                  required
                  value={addonForm.name}
                  onChange={e => setAddonForm({ ...addonForm, name: e.target.value })}
                  placeholder="例如: 夜光吊飾扣、專人精緻熨燙服務"
                  className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">單價 (NT$) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={addonForm.price}
                    onChange={e => setAddonForm({ ...addonForm, price: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-black text-[#8B5B43] focus:outline-none focus:border-[#8B5B43]"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">分類類別</label>
                  <select
                    value={addonForm.category}
                    onChange={e => setAddonForm({ ...addonForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  >
                    <option value="charm">吊飾配件 (charm)</option>
                    <option value="service">專人服務 (service)</option>
                    <option value="other">其他周邊 (other)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#3E332B] block mb-1">排序權重 (越小越靠前)</label>
                <input
                  type="number"
                  value={addonForm.sort_order}
                  onChange={e => setAddonForm({ ...addonForm, sort_order: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#3E332B] pt-1">
                <input
                  type="checkbox"
                  checked={addonForm.is_active}
                  onChange={e => setAddonForm({ ...addonForm, is_active: e.target.checked })}
                  className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
                />
                <span>上架並顯示於結帳加購按鈕</span>
              </label>

              <div className="pt-3 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddonModal(false)}
                  className="px-4 py-2 bg-white hover:bg-[#FAF7F2] text-[#6D5D52] text-xs font-bold rounded-xl border border-[#E8DEC8] transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
                >
                  {editingAddon ? '儲存變更' : '確認建立品項'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PASS PLAN ADD / EDIT MODAL (Section 3.9) */}
      {showPlanModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setShowPlanModal(false)} />
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden relative z-10 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4.5 bg-[#FAF7F2] border-b border-[#E8DEC8] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white border border-[#E8DEC8] flex items-center justify-center text-[#8B5B43]">
                  <Layers className="w-4 h-4" />
                </div>
                <h3 className="font-extrabold text-lg text-[#3E332B]">
                  {editingPlan ? '編輯卡券方案' : '新增卡券方案'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPlanModal(false)}
                className="p-1.5 text-[#8C8279] hover:text-[#3E332B] rounded-full hover:bg-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSavePlan} className="p-6 overflow-y-auto space-y-5 flex-1">
              {editingPlan && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
                  修改只影響之後發出的卡券（已發出的卡券保留原本剩餘額度與效期）。
                </div>
              )}
              {/* Basic Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">
                    方案名稱 *
                  </label>
                  <input
                    type="text"
                    required
                    value={planForm.name}
                    onChange={e => setPlanForm({ ...planForm, name: e.target.value })}
                    placeholder="例如: 平日10小時券、單次暢遊卡"
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">
                    卡券類型 *
                  </label>
                  <select
                    value={planForm.pass_type}
                    onChange={e => setPlanForm({ ...planForm, pass_type: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  >
                    <option value="TIME_PASS">時數券 (TIME_PASS)</option>
                    <option value="PUNCH_CARD">次數卡 (PUNCH_CARD)</option>
                    <option value="MONTHLY_PASS">月票 (MONTHLY_PASS)</option>
                    <option value="DISCOUNT_VOUCHER">折扣券 (DISCOUNT_VOUCHER)</option>
                  </select>
                </div>
              </div>

              {/* Price & Quota */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">售價 ($) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={planForm.price}
                    onChange={e => setPlanForm({ ...planForm, price: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">參考原價 ($)</label>
                  <input
                    type="number"
                    min="0"
                    value={planForm.original_value}
                    onChange={e => setPlanForm({ ...planForm, original_value: e.target.value })}
                    placeholder="無則留空"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">
                    額度 {planForm.pass_type === 'MONTHLY_PASS' || planForm.pass_type === 'TIME_PASS' ? '（選填）' : '*'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    required={planForm.pass_type !== 'MONTHLY_PASS' && planForm.pass_type !== 'TIME_PASS'}
                    value={planForm.total_quota}
                    onChange={e => setPlanForm({ ...planForm, total_quota: e.target.value })}
                    placeholder={planForm.pass_type === 'MONTHLY_PASS' || planForm.pass_type === 'TIME_PASS' ? '不限次數可留空' : ''}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">單位名稱 *</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    value={planForm.unit_name}
                    onChange={e => setPlanForm({ ...planForm, unit_name: e.target.value })}
                    placeholder="小時 / 次 / 天"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                  />
                </div>
              </div>

              {/* Validity & Day Restrictions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">適用日期限制</label>
                  <select
                    value={planForm.day_restriction}
                    onChange={e => setPlanForm({ ...planForm, day_restriction: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B]"
                  >
                    <option value="ALL">全日通用 (平日+假日)</option>
                    <option value="WEEKDAY_ONLY">僅限平日使用</option>
                    <option value="WEEKEND_ONLY">僅限週末假日使用</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-[#3E332B] block mb-1">有效天數 (發行日起算)</label>
                  <input
                    type="number"
                    min="1"
                    value={planForm.valid_days}
                    onChange={e => setPlanForm({ ...planForm, valid_days: e.target.value })}
                    placeholder="永久有效請留空"
                    className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B]"
                  />
                </div>
              </div>

              {/* Section 3.9: 結帳時怎麼折抵 */}
              <div className="p-4 rounded-2xl bg-[#FAF0ED] border border-[#F2D6CD] space-y-3">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-[#C25E3E]" />
                  <span className="text-xs font-extrabold text-[#3E332B]">結帳時怎麼折抵 (Section 3.9)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">折抵方式</label>
                    <select
                      value={planForm.checkout_effect}
                      onChange={e => setPlanForm({ ...planForm, checkout_effect: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                    >
                      <option value="">依卡券類型（預設）</option>
                      <option value="entry_hours">每單位折 1 小時入場</option>
                      <option value="entry_full">每次折一位的入場費</option>
                      <option value="percent_off">打折</option>
                      <option value="fixed_amount">每次折固定金額</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">折抵範圍</label>
                    <select
                      value={planForm.checkout_scope}
                      onChange={e => setPlanForm({ ...planForm, checkout_scope: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                    >
                      <option value="entry">只折入場</option>
                      <option value="all">入場、智能板、加購都折</option>
                    </select>
                  </div>
                </div>

                {planForm.checkout_effect === 'fixed_amount' && (
                  <div>
                    <label className="text-[12px] font-bold text-[#6D5D52] block mb-1">每次折固定金額 ($) *</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={planForm.checkout_value}
                      onChange={e => setPlanForm({ ...planForm, checkout_value: e.target.value })}
                      placeholder="例如: 100 代表每次核銷折 NT$100"
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs font-bold text-[#3E332B]"
                    />
                  </div>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="text-xs font-bold text-[#3E332B] block mb-1">方案說明</label>
                <textarea
                  rows={2}
                  value={planForm.description}
                  onChange={e => setPlanForm({ ...planForm, description: e.target.value })}
                  placeholder="顯示於前台或會員中心之卡券權益說明..."
                  className="w-full px-3 py-2 bg-white border border-[#E8DEC8] rounded-xl text-xs text-[#3E332B]"
                />
              </div>

              {/* Active Toggle */}
              <div className="pt-2 border-t border-[#E8DEC8] flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#3E332B]">
                  <input
                    type="checkbox"
                    checked={planForm.is_active}
                    onChange={e => setPlanForm({ ...planForm, is_active: e.target.checked })}
                    className="rounded border-[#E8DEC8] text-[#8B5B43] focus:ring-[#8B5B43]"
                  />
                  <span>即刻啟用方案（可在會員中心發行）</span>
                </label>
              </div>

              {/* Modal Actions */}
              <div className="pt-4 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPlanModal(false)}
                  className="px-4 py-2 bg-white hover:bg-[#FAF7F2] text-[#6D5D52] text-xs font-bold rounded-xl border border-[#E8DEC8] transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
                >
                  {editingPlan ? '儲存變更' : '確認建立方案'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {deletingItem && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setDeletingItem(null)} />
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden relative z-10 p-6 text-center animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6 stroke-[2.2]" />
            </div>
            <h3 className="font-extrabold text-base text-[#3E332B] mb-1">
              確定要刪除「{deletingItem.item.name}」嗎？
            </h3>
            <p className="text-xs text-[#8C8279] mb-5">
              此操作無法復原。若該卡券曾被使用，建議改為停用而非刪除，以保留歷史記錄。
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="flex-1 py-2.5 bg-white hover:bg-[#FAF7F2] text-[#6D5D52] text-xs font-bold rounded-xl border border-[#E8DEC8] transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                onClick={deletingItem.type === 'promo' ? handleConfirmDeletePromo : handleConfirmDeleteAddon}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
              >
                確定刪除
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedPassMember && (
        <MemberDetailsModal
          member={selectedPassMember}
          onClose={() => setSelectedPassMember(null)}
          onMemberUpdated={() => {
            if (activeTab === 'all_passes') fetchPassesOverview();
          }}
        />
      )}

      <PassStatusReasonModal
        target={passStatusTarget}
        onClose={() => setPassStatusTarget(null)}
        onSuccess={() => {
          setPassStatusTarget(null);
          showToast('卡券狀態已更新');
          fetchPassesOverview();
        }}
        onError={(msg) => showToast(msg, 'error')}
      />

      <PassRefundModal
        pass={passRefundTarget}
        onClose={() => setPassRefundTarget(null)}
        onSuccess={() => {
          setPassRefundTarget(null);
          showToast('卡券退費完成並已作廢');
          fetchPassesOverview();
        }}
        onError={(msg) => showToast(msg, 'error')}
      />
    </div>
  );
}
