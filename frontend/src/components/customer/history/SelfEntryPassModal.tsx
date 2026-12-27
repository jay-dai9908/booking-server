import type { HistoryReservationDto } from '../../../api/history';
import BarcodeSheet from '../sheets/BarcodeSheet';
import CopyFallbackSheet from '../sheets/CopyFallbackSheet';
import EquipmentAddonSheet from '../sheets/EquipmentAddonSheet';
import type { ActiveBarcodeData, CopyFallbackState } from './historyFormatters';

export interface SelfEntryPassModalProps {
  activeBarcodeData: ActiveBarcodeData | null;
  onCloseBarcode: () => void;
  activeAddonRes: HistoryReservationDto | null;
  onCloseAddon: () => void;
  copyFallbackState: CopyFallbackState | null;
  onCloseCopyFallback: () => void;
  onAddonSuccess: () => void | Promise<void>;
  showBarcodeSheet?: boolean;
}

export default function SelfEntryPassModal({
  activeBarcodeData,
  onCloseBarcode,
  activeAddonRes,
  onCloseAddon,
  copyFallbackState,
  onCloseCopyFallback,
  onAddonSuccess,
  showBarcodeSheet = true
}: SelfEntryPassModalProps) {
  return (
    <>
      {showBarcodeSheet && (
        <BarcodeSheet
          isOpen={!!activeBarcodeData}
          onClose={onCloseBarcode}
          bookingRef={activeBarcodeData?.ref}
          summaryText={activeBarcodeData?.summary}
          isPass={activeBarcodeData?.isPass}
          passCode={activeBarcodeData?.passCode}
          passName={activeBarcodeData?.passName}
        />
      )}

      <EquipmentAddonSheet
        isOpen={!!activeAddonRes}
        onClose={onCloseAddon}
        reservation={activeAddonRes}
        onSuccess={onAddonSuccess}
      />

      <CopyFallbackSheet
        isOpen={!!copyFallbackState}
        onClose={onCloseCopyFallback}
        title={copyFallbackState?.title}
        text={copyFallbackState?.text || ''}
        lineShareText={copyFallbackState?.lineShareText || ''}
      />
    </>
  );
}
