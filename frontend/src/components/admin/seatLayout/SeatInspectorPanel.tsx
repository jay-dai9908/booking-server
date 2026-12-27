import type { Dispatch, SetStateAction } from 'react';
import type {
  AlignMode,
  LayoutElement,
  SeatLayoutData,
  SeatLayoutMessage,
  SeatLayoutSeat,
  SeatLayoutTable,
  SeatLayoutZone,
  ZoneId
} from './seatLayoutTypes';
import SeatTableAndSeatInspector from './SeatTableAndSeatInspector';
import SeatElementInspector from './SeatElementInspector';

export interface SeatInspectorPanelProps {
  layout: SeatLayoutData;
  setLayout: Dispatch<SetStateAction<SeatLayoutData | null>>;
  zones: SeatLayoutZone[];
  selectedTableIds: number[];
  selectedSeatCodes: string[];
  selectedTable: SeatLayoutTable | null;
  selectedSeat: SeatLayoutSeat | null;
  selectedElement: LayoutElement | null;
  setSelectedSeatCode: Dispatch<SetStateAction<string | null>>;
  commitLayoutChange: (newLayout?: SeatLayoutData) => void;
  setMessage: Dispatch<SetStateAction<SeatLayoutMessage | null>>;
  resolveZoneSelectValue: (rawVal: string | number) => ZoneId;
  onCopyTable: (tableId: number) => void;
  onDeleteTable: (tableId: number) => void;
  onDeleteSeat: (seatCode: string) => void;
  onDeleteElement: (elementId: string) => void;
  onUpdateSelectedElement: (updater: Partial<LayoutElement> | ((prev: LayoutElement) => LayoutElement)) => void;
  onUpdateDoorEntrance: (isEntrance: boolean) => void;
  onCopySelection: () => void;
  onDeleteSelection: () => void;
  onAlign: (mode: AlignMode) => void;
  onToggleAdjacent: (targetCode: string) => void;
  onToggleOpposite: (targetCode: string) => void;
  onOpenKioskPreview: () => void;
}

export default function SeatInspectorPanel(props: SeatInspectorPanelProps) {
  return (
    <div className="lg:col-span-4 bg-white rounded-3xl border border-sg-line p-4 space-y-4 shadow-xs">
      <SeatTableAndSeatInspector
        layout={props.layout}
        setLayout={props.setLayout}
        zones={props.zones}
        selectedTableIds={props.selectedTableIds}
        selectedSeatCodes={props.selectedSeatCodes}
        selectedTable={props.selectedTable}
        selectedSeat={props.selectedSeat}
        setSelectedSeatCode={props.setSelectedSeatCode}
        commitLayoutChange={props.commitLayoutChange}
        setMessage={props.setMessage}
        resolveZoneSelectValue={props.resolveZoneSelectValue}
        onCopyTable={props.onCopyTable}
        onDeleteTable={props.onDeleteTable}
        onDeleteSeat={props.onDeleteSeat}
        onCopySelection={props.onCopySelection}
        onDeleteSelection={props.onDeleteSelection}
        onAlign={props.onAlign}
        onToggleAdjacent={props.onToggleAdjacent}
        onToggleOpposite={props.onToggleOpposite}
      />

      <SeatElementInspector
        layout={props.layout}
        setLayout={props.setLayout}
        selectedElement={props.selectedElement}
        commitLayoutChange={props.commitLayoutChange}
        onDeleteElement={props.onDeleteElement}
        onUpdateSelectedElement={props.onUpdateSelectedElement}
        onUpdateDoorEntrance={props.onUpdateDoorEntrance}
        onOpenKioskPreview={props.onOpenKioskPreview}
      />
    </div>
  );
}
