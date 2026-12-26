import type { ComponentType } from 'react';
import type { BillDraft, BillingDetailsResponse } from '@shared/types/billing.js';

export interface SharedItemsSplitPanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  draftState: BillDraft | null;
  billData: BillingDetailsResponse | null;
  onUpdateDraft: (updater: Partial<BillDraft> | ((prev: BillDraft) => BillDraft)) => void;
  initialAddonKey?: string | null;
}

declare const SharedItemsSplitPanel: ComponentType<SharedItemsSplitPanelProps>;
export default SharedItemsSplitPanel;
