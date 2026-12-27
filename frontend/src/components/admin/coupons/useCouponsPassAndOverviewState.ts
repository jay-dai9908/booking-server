import { useState, useEffect, useCallback, type FormEvent } from 'react';
import {
  createPassPlan,
  getAllPassesAdmin,
  getCouponMemberDetails,
  getPassesSummaryAdmin,
  updatePassPlan
} from '../../../api/coupons';
import type {
  PassPlanDto,
  PassesSummaryDto,
  UserPassOverviewRowDto
} from '../../../api/coupons';
import {
  extractCouponsApiError,
  type CouponsTabId,
  type PlanFormState
} from './couponsTypes';

const DEFAULT_PLAN_FORM: PlanFormState = {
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
};

interface UseCouponsPassAndOverviewParams {
  activeTab: CouponsTabId;
  fetchData: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export function useCouponsPassAndOverviewState({
  activeTab,
  fetchData,
  showToast
}: UseCouponsPassAndOverviewParams) {
  const [showPlanModal, setShowPlanModal] = useState<boolean>(false);
  const [editingPlan, setEditingPlan] = useState<PassPlanDto | null>(null);
  const [planForm, setPlanForm] = useState<PlanFormState>(DEFAULT_PLAN_FORM);

  const [passOverviewList, setPassOverviewList] = useState<UserPassOverviewRowDto[]>([]);
  const [passOverviewSummary, setPassOverviewSummary] = useState<PassesSummaryDto | null>(null);
  const [passOverviewLoading, setPassOverviewLoading] = useState<boolean>(false);
  const [passStatusFilter, setPassStatusFilter] = useState<string>('ALL');
  const [passPlanFilter, setPassPlanFilter] = useState<string>('all');
  const [passExpiringDays, setPassExpiringDays] = useState<string>('');
  const [passSearchQuery, setPassSearchQuery] = useState<string>('');
  const [passPage, setPassPage] = useState<number>(1);
  const [passTotal, setPassTotal] = useState<number>(0);
  const [passTotalPages, setPassTotalPages] = useState<number>(1);
  const [selectedPassMember, setSelectedPassMember] = useState<Record<string, unknown> | null>(null);
  const [passStatusTarget, setPassStatusTarget] = useState<{ pass: UserPassOverviewRowDto; nextStatus: string } | null>(null);
  const [passRefundTarget, setPassRefundTarget] = useState<UserPassOverviewRowDto | null>(null);

  const fetchPassesOverview = useCallback(async () => {
    setPassOverviewLoading(true);
    try {
      const [summaryData, listData] = await Promise.all([
        getPassesSummaryAdmin(),
        getAllPassesAdmin({
          status: passExpiringDays ? undefined : (passStatusFilter !== 'ALL' ? passStatusFilter : undefined),
          plan_id: passPlanFilter !== 'all' ? passPlanFilter : undefined,
          expiring_days: passExpiringDays || undefined,
          q: passSearchQuery.trim() || undefined,
          page: passPage,
          limit: 30
        })
      ]);
      setPassOverviewSummary(summaryData || null);
      setPassOverviewList(listData?.passes || []);
      setPassTotal(listData?.total ?? 0);
      setPassTotalPages(listData?.totalPages ?? 1);
    } catch (err) {
      console.error('Failed to load passes overview:', err);
      showToast('載入卡券總表失敗', 'error');
    } finally {
      setPassOverviewLoading(false);
    }
  }, [passExpiringDays, passStatusFilter, passPlanFilter, passSearchQuery, passPage, showToast]);

  useEffect(() => {
    if (activeTab === 'all_passes') {
      fetchPassesOverview();
    }
  }, [activeTab, fetchPassesOverview]);

  const handleOpenMemberFromPass = async (passRow: UserPassOverviewRowDto) => {
    if (!passRow?.user?.id) return;
    try {
      const data = await getCouponMemberDetails(passRow.user.id);
      setSelectedPassMember(data?.user || data || passRow.user);
    } catch {
      setSelectedPassMember(passRow.user);
    }
  };

  const handleOpenNewPlan = () => {
    setEditingPlan(null);
    setPlanForm(DEFAULT_PLAN_FORM);
    setShowPlanModal(true);
  };

  const handleOpenEditPlan = (plan: PassPlanDto) => {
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

  const handleSavePlan = async (e: FormEvent) => {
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
        checkout_value: planForm.checkout_value !== '' && planForm.checkout_value !== null ? Number(planForm.checkout_value) : null
      };

      if (editingPlan) {
        await updatePassPlan(editingPlan.id, payload);
        showToast('方案更新成功');
      } else {
        await createPassPlan(payload);
        showToast('方案建立成功');
      }
      setShowPlanModal(false);
      fetchData();
    } catch (err) {
      console.error('Failed to save pass plan:', err);
      showToast(extractCouponsApiError(err, '儲存卡券方案失敗'), 'error');
    }
  };

  const handleTogglePlanActive = async (plan: PassPlanDto) => {
    try {
      await updatePassPlan(plan.id, { is_active: !plan.is_active });
      showToast(`已${!plan.is_active ? '啟用' : '停用'}「${plan.name}」`);
      fetchData();
    } catch {
      showToast('切換方案狀態失敗', 'error');
    }
  };

  return {
    showPlanModal, setShowPlanModal, editingPlan, planForm, setPlanForm,
    handleOpenNewPlan, handleOpenEditPlan, handleSavePlan, handleTogglePlanActive,
    passOverviewList, passOverviewSummary, passOverviewLoading,
    passStatusFilter, setPassStatusFilter, passPlanFilter, setPassPlanFilter,
    passExpiringDays, setPassExpiringDays, passSearchQuery, setPassSearchQuery,
    passPage, setPassPage, passTotal, passTotalPages,
    selectedPassMember, setSelectedPassMember, passStatusTarget, setPassStatusTarget,
    passRefundTarget, setPassRefundTarget, fetchPassesOverview, handleOpenMemberFromPass
  };
}
