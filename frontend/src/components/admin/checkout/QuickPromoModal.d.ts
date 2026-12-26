import type { ComponentType } from 'react';

export interface QuickPromoModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  onSuccess?: (promo: { name?: string; code?: string }) => void;
}

declare const QuickPromoModal: ComponentType<QuickPromoModalProps>;
export default QuickPromoModal;
