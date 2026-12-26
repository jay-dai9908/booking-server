import type { ComponentType } from 'react';

export interface AddonItemsManageModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  onUpdated?: () => void;
}

declare const AddonItemsManageModal: ComponentType<AddonItemsManageModalProps>;
export default AddonItemsManageModal;
