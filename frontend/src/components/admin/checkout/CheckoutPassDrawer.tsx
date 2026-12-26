import React from 'react';
import PassTenderSheet from './PassTenderSheet';
import type { ComputedPersonBill } from '@shared/types/billing.js';
import type { PassTenderSelection } from './checkoutTypes';

export interface CheckoutPassDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  bookingRef: string;
  persons: ComputedPersonBill[];
  unpaidPersons: ComputedPersonBill[];
  pendingPassTenders: PassTenderSelection[];
  onSetPendingPassTenders: React.Dispatch<React.SetStateAction<PassTenderSelection[]>>;
  onShowToast: (msg: string) => void;
  onOpenSplitCollect: () => void;
}

export function CheckoutPassDrawer({
  isOpen,
  onClose,
  bookingRef,
  persons,
  unpaidPersons,
  pendingPassTenders,
  onSetPendingPassTenders,
  onShowToast,
  onOpenSplitCollect
}: CheckoutPassDrawerProps) {
  if (!isOpen) return null;

  return (
    <PassTenderSheet
      isOpen={isOpen}
      onClose={onClose}
      bookingRef={bookingRef}
      personNo={unpaidPersons[0]?.person_no || persons[0]?.person_no || 1}
      existingTenders={pendingPassTenders}
      onSelectPass={(pt: PassTenderSelection) => {
        if (!unpaidPersons.length) {
          onClose();
          onShowToast('本筆訂單目前無待收款對象可套用卡券');
          return;
        }
        onSetPendingPassTenders((prev) => {
          const filtered = prev.filter((item) => item.user_pass_id !== pt.user_pass_id);
          return [...filtered, pt];
        });
        onClose();
        onShowToast('已套用卡券折抵，進入收款確認');
        onOpenSplitCollect();
      }}
    />
  );
}
