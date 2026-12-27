import React from 'react';
import {
  Ticket,
  Plus,
  Check,
  ShoppingBag,
  AlertCircle,
  Gift,
  Layers
} from 'lucide-react';
import { useAdminPermissions, COUPON_WRITE } from '../../hooks/admin/useAdminPermissions';
import MemberDetailsModal from '../../components/MemberDetailsModal';
import { PassStatusReasonModal, PassRefundModal } from '../../components/admin/PassActionModals';
import { useCouponsPageState } from '../../components/admin/coupons/useCouponsPageState';
import CouponsTab from '../../components/admin/coupons/CouponsTab';
import AddonsTab from '../../components/admin/coupons/AddonsTab';
import PassPlansTab from '../../components/admin/coupons/PassPlansTab';
import AllPassesTab from '../../components/admin/coupons/AllPassesTab';
import PromoCodeModal from '../../components/admin/coupons/PromoCodeModal';
import AddonItemModal from '../../components/admin/coupons/AddonItemModal';
import PassPlanModal from '../../components/admin/coupons/PassPlanModal';
import DeleteConfirmModal from '../../components/admin/coupons/DeleteConfirmModal';

export default function CouponsPage() {
  const { can } = useAdminPermissions();
  const canCouponWrite = can(COUPON_WRITE);
  const s = useCouponsPageState(canCouponWrite);

  return (
    <div className="space-y-6 animate-fade-in">
      {s.toastMsg && (
        <div
          className={`fixed top-6 right-6 z-[200] px-4 py-3 rounded-2xl shadow-lg border text-sm font-bold flex items-center gap-2 animate-in slide-in-from-top-4 duration-200 ${
            s.toastMsg.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {s.toastMsg.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
          <span>{s.toastMsg.msg}</span>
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
        <div className="bg-white border border-[#E8DEC8] p-1 rounded-xl flex items-center gap-1 shadow-2xs max-w-full overflow-x-auto min-w-0">
          <button
            type="button"
            data-testid="coupons-tab-coupons"
            onClick={() => s.setActiveTab('coupons')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              s.activeTab === 'coupons'
                ? 'bg-[#8B5B43] text-white shadow-xs'
                : 'text-[#6D5D52] hover:text-[#3E332B] hover:bg-[#FAF7F2]'
            }`}
          >
            <Ticket className="w-3.5 h-3.5 shrink-0" />
            <span>折扣碼與通用優惠券 ({s.promoCodes.length})</span>
          </button>
          <button
            type="button"
            data-testid="coupons-tab-addons"
            onClick={() => s.setActiveTab('addons')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              s.activeTab === 'addons'
                ? 'bg-[#8B5B43] text-white shadow-xs'
                : 'text-[#6D5D52] hover:text-[#3E332B] hover:bg-[#FAF7F2]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>加購品項與周邊 ({s.addonItems.length})</span>
          </button>
          <button
            type="button"
            data-testid="coupons-tab-plans"
            onClick={() => s.setActiveTab('plans')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              s.activeTab === 'plans'
                ? 'bg-[#8B5B43] text-white shadow-xs'
                : 'text-[#6D5D52] hover:text-[#3E332B] hover:bg-[#FAF7F2]'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>會員卡券方案 ({s.passPlans.length})</span>
          </button>
          <button
            type="button"
            data-testid="coupons-tab-all-passes"
            onClick={() => s.setActiveTab('all_passes')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              s.activeTab === 'all_passes'
                ? 'bg-[#8B5B43] text-white shadow-xs'
                : 'text-[#6D5D52] hover:text-[#3E332B] hover:bg-[#FAF7F2]'
            }`}
          >
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span>卡券總表</span>
          </button>
        </div>

        {canCouponWrite && s.activeTab === 'coupons' && (
          <button
            type="button"
            data-testid="coupons-primary-add-btn"
            onClick={s.handleOpenNewPromo}
            className="self-start sm:self-auto px-4 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>新增優惠券</span>
          </button>
        )}
        {canCouponWrite && s.activeTab === 'addons' && (
          <button
            type="button"
            data-testid="coupons-primary-add-btn"
            onClick={s.handleOpenNewAddon}
            className="self-start sm:self-auto px-4 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>新增加購品項</span>
          </button>
        )}
        {canCouponWrite && s.activeTab === 'plans' && (
          <button
            type="button"
            data-testid="coupons-primary-add-btn"
            onClick={s.handleOpenNewPlan}
            className="self-start sm:self-auto px-4 py-2 bg-[#8B5B43] hover:bg-[#7A4F3A] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>新增卡券方案</span>
          </button>
        )}
      </div>

      {s.activeTab === 'coupons' && (
        <CouponsTab
          loading={s.loading}
          canCouponWrite={canCouponWrite}
          metrics={s.metrics}
          searchQuery={s.searchQuery}
          setSearchQuery={s.setSearchQuery}
          channelFilter={s.channelFilter}
          setChannelFilter={s.setChannelFilter}
          statusFilter={s.statusFilter}
          setStatusFilter={s.setStatusFilter}
          posOnlyFilter={s.posOnlyFilter}
          setPosOnlyFilter={s.setPosOnlyFilter}
          filteredPromos={s.filteredPromos}
          copiedPromoId={s.copiedPromoId}
          onCopyPromoCode={s.handleCopyPromoCode}
          onTogglePromoField={s.handleTogglePromoField}
          onEditPromo={s.handleOpenEditPromo}
          onDeletePromo={(promo) => s.setDeletingItem({ type: 'promo', item: promo })}
        />
      )}

      {s.activeTab === 'addons' && (
        <AddonsTab
          loading={s.loading}
          canCouponWrite={canCouponWrite}
          addonItems={s.addonItems}
          filteredAddonItems={s.filteredAddonItems}
          addonCategoryFilter={s.addonCategoryFilter}
          setAddonCategoryFilter={s.setAddonCategoryFilter}
          addonCategoryCounts={s.addonCategoryCounts}
          reorderingAddonId={s.reorderingAddonId}
          onMoveAddon={s.handleMoveAddon}
          onToggleAddonActive={s.handleToggleAddonActive}
          onEditAddon={s.handleOpenEditAddon}
          onDeleteAddon={(item) => s.setDeletingItem({ type: 'addon', item })}
        />
      )}

      {s.activeTab === 'plans' && (
        <PassPlansTab
          loading={s.loading}
          canCouponWrite={canCouponWrite}
          passPlans={s.passPlans}
          onTogglePlanActive={s.handleTogglePlanActive}
          onEditPlan={s.handleOpenEditPlan}
        />
      )}

      {s.activeTab === 'all_passes' && (
        <AllPassesTab
          passOverviewSummary={s.passOverviewSummary}
          passOverviewList={s.passOverviewList}
          passOverviewLoading={s.passOverviewLoading}
          passSearchQuery={s.passSearchQuery}
          setPassSearchQuery={s.setPassSearchQuery}
          passStatusFilter={s.passStatusFilter}
          setPassStatusFilter={s.setPassStatusFilter}
          passPlanFilter={s.passPlanFilter}
          setPassPlanFilter={s.setPassPlanFilter}
          passExpiringDays={s.passExpiringDays}
          setPassExpiringDays={s.setPassExpiringDays}
          passPlans={s.passPlans}
          passPage={s.passPage}
          setPassPage={s.setPassPage}
          passTotal={s.passTotal}
          passTotalPages={s.passTotalPages}
          onOpenMember={s.handleOpenMemberFromPass}
          onChangeStatusTarget={s.setPassStatusTarget}
          onOpenRefundTarget={s.setPassRefundTarget}
        />
      )}

      <PromoCodeModal
        isOpen={s.showPromoModal}
        editingPromo={s.editingPromo}
        promoForm={s.promoForm}
        setPromoForm={s.setPromoForm}
        onClose={() => s.setShowPromoModal(false)}
        onSubmit={s.handleSavePromo}
      />

      <AddonItemModal
        isOpen={s.showAddonModal}
        editingAddon={s.editingAddon}
        addonForm={s.addonForm}
        setAddonForm={s.setAddonForm}
        onClose={() => s.setShowAddonModal(false)}
        onSubmit={s.handleSaveAddon}
      />

      <PassPlanModal
        isOpen={s.showPlanModal}
        editingPlan={s.editingPlan}
        planForm={s.planForm}
        setPlanForm={s.setPlanForm}
        onClose={() => s.setShowPlanModal(false)}
        onSubmit={s.handleSavePlan}
      />

      <DeleteConfirmModal
        deletingItem={s.deletingItem}
        onClose={() => s.setDeletingItem(null)}
        onConfirmPromo={s.handleConfirmDeletePromo}
        onConfirmAddon={s.handleConfirmDeleteAddon}
      />

      {s.selectedPassMember && (
        <MemberDetailsModal
          member={s.selectedPassMember}
          onClose={() => s.setSelectedPassMember(null)}
          onMemberUpdated={() => {
            if (s.activeTab === 'all_passes') s.fetchPassesOverview();
          }}
        />
      )}

      <PassStatusReasonModal
        target={s.passStatusTarget}
        onClose={() => s.setPassStatusTarget(null)}
        onSuccess={() => {
          s.setPassStatusTarget(null);
          s.showToast('卡券狀態已更新');
          s.fetchPassesOverview();
        }}
        onError={(msg) => s.showToast(msg, 'error')}
      />

      <PassRefundModal
        pass={s.passRefundTarget}
        onClose={() => s.setPassRefundTarget(null)}
        onSuccess={() => {
          s.setPassRefundTarget(null);
          s.showToast('卡券退費完成並已作廢');
          s.fetchPassesOverview();
        }}
        onError={(msg) => s.showToast(msg, 'error')}
      />
    </div>
  );
}
