import { useState, useEffect, useRef, useMemo, useCallback, type ChangeEvent } from 'react';
import { resolveZoneSelectValue } from './layoutGeometry';
import {
  buildEnvElement,
  buildPresetTableAndSeats,
  computeAlignedObjects
} from './layoutPresetsAndAlign';
import { buildCopiedSelection, buildSingleTableCopy } from './layoutCopyAndMarquee';
import type {
  AlignMode,
  EditorTab,
  EditorTool,
  LayoutElement,
  PresetKind,
  SeatLayoutData,
  SeatLayoutMessage,
  SeatLayoutSeat,
  SeatLayoutZone,
  ZoneId
} from './seatLayoutTypes';
import { useSeatLayoutDataAndRules } from './useSeatLayoutDataAndRules';
import { useSeatCanvasPointer } from './useSeatCanvasPointer';

export function useSeatLayoutEditor() {
  const [activeTab, setActiveTab] = useState<EditorTab>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'mobile_list';
    }
    return 'editor';
  });
  const [layout, setLayout] = useState<SeatLayoutData | null>(null);
  const [message, setMessage] = useState<SeatLayoutMessage | null>(null);
  const [zoneOrderList, setZoneOrderList] = useState<SeatLayoutZone[]>([]);
  const [history, setHistory] = useState<SeatLayoutData[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [selectedSeatCode, setSelectedSeatCode] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [selectedTableIds, setSelectedTableIds] = useState<number[]>([]);
  const [selectedSeatCodes, setSelectedSeatCodes] = useState<string[]>([]);

  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [gridSnap, setGridSnap] = useState<boolean>(true);
  const [currentZoneId, setCurrentZoneId] = useState<ZoneId | null>(null);
  const [mobileEditingSeat, setMobileEditingSeat] = useState<SeatLayoutSeat | null>(null);
  const [showKioskPreview, setShowKioskPreview] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const layoutRef = useRef<SeatLayoutData | null>(layout);
  layoutRef.current = layout;
  const zoneOrderListRef = useRef<SeatLayoutZone[]>(zoneOrderList);
  zoneOrderListRef.current = zoneOrderList;
  const currentZoneIdRef = useRef<ZoneId | null>(currentZoneId);
  currentZoneIdRef.current = currentZoneId;
  const lastSavedSignatureRef = useRef<string>('');

  const commitLayoutChange = useCallback(
    (newLayout?: SeatLayoutData) => {
      const target = newLayout || layoutRef.current;
      if (!target) return;
      const cloned = JSON.parse(JSON.stringify(target)) as SeatLayoutData;

      if (history.length > 0 && historyIndex >= 0 && historyIndex < history.length) {
        const currentHead = history[historyIndex];
        if (
          JSON.stringify(currentHead.zones) === JSON.stringify(cloned.zones) &&
          JSON.stringify(currentHead.tables) === JSON.stringify(cloned.tables) &&
          JSON.stringify(currentHead.seats) === JSON.stringify(cloned.seats) &&
          JSON.stringify(currentHead.elements_json) === JSON.stringify(cloned.elements_json) &&
          JSON.stringify(currentHead.rules_json) === JSON.stringify(cloned.rules_json) &&
          currentHead.canvas_w === cloned.canvas_w &&
          currentHead.canvas_h === cloned.canvas_h &&
          currentHead.background_image === cloned.background_image &&
          currentHead.background_opacity === cloned.background_opacity
        ) {
          return;
        }
      }

      setHistory((prev) => {
        const next = prev.slice(0, historyIndex + 1);
        if (next.length >= 50) next.shift();
        next.push(cloned);
        return next;
      });
      setHistoryIndex((prev) => Math.min(prev + 1, 49));
      setLayout(cloned);
      if (Array.isArray(cloned.zones)) {
        setZoneOrderList([...cloned.zones].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)));
      }
    },
    [historyIndex, history]
  );

  const dataAndRules = useSeatLayoutDataAndRules({
    activeTab,
    layout,
    setLayout,
    layoutRef,
    zoneOrderList,
    setZoneOrderList,
    zoneOrderListRef,
    currentZoneId,
    setCurrentZoneId,
    currentZoneIdRef,
    lastSavedSignatureRef,
    setHistory,
    setHistoryIndex,
    commitLayoutChange,
    setMessage
  });

  const pointer = useSeatCanvasPointer({
    layout,
    setLayout,
    gridSnap,
    activeTool,
    setActiveTool,
    selectedTableIds,
    selectedSeatCodes,
    setSelectedTableId,
    setSelectedSeatCode,
    setSelectedElementId,
    setSelectedTableIds,
    setSelectedSeatCodes,
    commitLayoutChange,
    setMessage
  });

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const targetIndex = historyIndex - 1;
      const targetLayout = JSON.parse(JSON.stringify(history[targetIndex])) as SeatLayoutData;
      setHistoryIndex(targetIndex);
      setLayout(targetLayout);
      if (Array.isArray(targetLayout.zones)) {
        setZoneOrderList([...targetLayout.zones].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)));
      }
      setMessage({ type: 'info', text: '已復原' });
    }
  }, [historyIndex, history]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const targetIndex = historyIndex + 1;
      const targetLayout = JSON.parse(JSON.stringify(history[targetIndex])) as SeatLayoutData;
      setHistoryIndex(targetIndex);
      setLayout(targetLayout);
      if (Array.isArray(targetLayout.zones)) {
        setZoneOrderList([...targetLayout.zones].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)));
      }
      setMessage({ type: 'info', text: '已重做' });
    }
  }, [historyIndex, history]);

  const handleDeleteTable = useCallback(
    (tableId: number) => {
      const current = layoutRef.current;
      if (!current) return;
      commitLayoutChange({
        ...current,
        tables: (current.tables || []).filter((t) => t.id !== tableId),
        seats: (current.seats || []).filter((s) => s.table_id !== tableId)
      });
      setSelectedTableId(null);
      setSelectedTableIds((prev) => prev.filter((id) => id !== tableId));
      setSelectedSeatCode(null);
      setMessage({ type: 'success', text: '已刪除桌子' });
    },
    [commitLayoutChange]
  );

  const handleDeleteElement = useCallback(
    (elementId: string) => {
      const current = layoutRef.current;
      if (!current) return;
      commitLayoutChange({
        ...current,
        elements_json: (current.elements_json || []).filter((el) => el.id !== elementId)
      });
      setSelectedElementId(null);
      setMessage({ type: 'success', text: '已刪除環境物件' });
    },
    [commitLayoutChange]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const activeTag = document.activeElement?.tagName || '';
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) return;
        if (selectedTableId) {
          handleDeleteTable(selectedTableId);
        } else if (selectedElementId) {
          handleDeleteElement(selectedElementId);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, selectedTableId, selectedElementId, handleDeleteTable, handleDeleteElement]);

  const selectedTable = useMemo(
    () => (layout?.tables || []).find((t) => t.id === selectedTableId) || null,
    [layout?.tables, selectedTableId]
  );
  const selectedSeat = useMemo(
    () => (layout?.seats || []).find((s) => s.code === selectedSeatCode) || null,
    [layout?.seats, selectedSeatCode]
  );
  const selectedElement = useMemo(
    () => (layout?.elements_json || []).find((el) => el.id === selectedElementId) || null,
    [layout?.elements_json, selectedElementId]
  );

  const resolveZoneSelect = (rawVal: string | number) => {
    const allZones = zoneOrderList.length > 0 ? zoneOrderList : layout?.zones || [];
    return resolveZoneSelectValue(rawVal, allZones);
  };

  const handleAddPreset = (type: PresetKind) => {
    if (!layout) return;
    const built = buildPresetTableAndSeats(type, layout, currentZoneId);
    if (built.standaloneSeat) {
      const sCode = built.standaloneSeat.code;
      commitLayoutChange({ ...layout, seats: [...(layout.seats || []), built.standaloneSeat] });
      setSelectedSeatCode(sCode);
      setSelectedTableId(null);
      setSelectedTableIds([]);
      setSelectedSeatCodes([sCode]);
      setMessage({ type: 'success', text: `已新增單獨座位 ${sCode}` });
      return;
    }
    if (built.newTable) {
      commitLayoutChange({
        ...layout,
        tables: [...(layout.tables || []), built.newTable],
        seats: [...(layout.seats || []), ...built.newSeats]
      });
      setSelectedTableId(built.newTable.id);
      setSelectedSeatCode(null);
      setMessage({ type: 'success', text: `已新增 ${built.newTable.label}` });
    }
  };

  const handleAddEnvRect = (type: 'door' | 'counter' | 'pillar') => {
    if (!layout) return;
    const el = buildEnvElement(type);
    if (el) {
      commitLayoutChange({ ...layout, elements_json: [...(layout.elements_json || []), el] });
      setSelectedElementId(el.id);
      setMessage({ type: 'success', text: `已新增 ${el.label}` });
    }
  };

  const handleBgImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !layout) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result;
      if (typeof result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        const maxLen = 1600;
        if (w > maxLen || h > maxLen) {
          if (w > h) {
            h = Math.round((h * maxLen) / w);
            w = maxLen;
          } else {
            w = Math.round((w * maxLen) / h);
            h = maxLen;
          }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        commitLayoutChange({
          ...layout,
          background_image: dataUrl,
          background_opacity: layout.background_opacity || 40,
          background_rect: { x: 0, y: 0, w: layout.canvas_w || 1000, h: layout.canvas_h || 625 },
          background_locked: false
        });
        setMessage({ type: 'success', text: '底圖上傳並壓縮成功' });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleCopyTable = (tableId: number) => {
    if (!layout) return;
    const copied = buildSingleTableCopy(layout.tables || [], layout.seats || [], tableId);
    if (!copied) return;
    commitLayoutChange({
      ...layout,
      tables: [...(layout.tables || []), copied.newTable],
      seats: [...(layout.seats || []), ...copied.newSeats]
    });
    setSelectedTableId(copied.newTable.id);
    setSelectedTableIds([copied.newTable.id]);
    setMessage({ type: 'success', text: `已複製為 ${copied.newLabel}` });
  };

  const handleDeleteSeat = (seatCode: string) => {
    if (!layout) return;
    commitLayoutChange({
      ...layout,
      seats: (layout.seats || []).filter((s) => s.code !== seatCode)
    });
    setSelectedSeatCode(null);
    setSelectedSeatCodes((prev) => prev.filter((c) => c !== seatCode));
    setMessage({ type: 'success', text: '已刪除座位' });
  };

  const updateSelectedElement = (updater: Partial<LayoutElement> | ((prev: LayoutElement) => LayoutElement)) => {
    if (!selectedElementId || !layout) return;
    const nextElems = (layout.elements_json || []).map((el) => {
      if (el.id === selectedElementId) {
        return typeof updater === 'function' ? updater(el) : { ...el, ...updater };
      }
      return el;
    });
    commitLayoutChange({ ...layout, elements_json: nextElems });
  };

  const updateDoorEntrance = (isEntrance: boolean) => {
    if (!selectedElementId || !layout) return;
    const nextElems = (layout.elements_json || []).map((el) => {
      if ((el.type || el.kind) === 'door') {
        const k = el.kiosk ? { ...el.kiosk } : {};
        if (el.id === selectedElementId) k.entrance = isEntrance;
        else if (isEntrance) k.entrance = false;
        return { ...el, kiosk: k };
      }
      return el;
    });
    commitLayoutChange({ ...layout, elements_json: nextElems });
  };

  const handleCopySelection = () => {
    if (!layout) return;
    const copied = buildCopiedSelection(layout.tables || [], layout.seats || [], selectedTableIds, selectedSeatCodes);
    commitLayoutChange({
      ...layout,
      tables: [...(layout.tables || []), ...copied.newTables],
      seats: [...(layout.seats || []), ...copied.newAttachedSeats, ...copied.newStandaloneSeats]
    });
    setSelectedTableIds(copied.newTableIds);
    setSelectedSeatCodes(copied.newSeatCodes);
    setMessage({ type: 'success', text: `已複製 ${copied.newTables.length + copied.newStandaloneSeats.length} 個物件` });
  };

  const handleDeleteSelection = () => {
    if (!layout) return;
    const tableIdsToDelete = new Set(selectedTableIds);
    const seatCodesToDelete = new Set(selectedSeatCodes);
    commitLayoutChange({
      ...layout,
      tables: (layout.tables || []).filter((t) => !tableIdsToDelete.has(t.id)),
      seats: (layout.seats || []).filter((s) => {
        if (s.table_id != null && tableIdsToDelete.has(s.table_id)) return false;
        if (seatCodesToDelete.has(s.code)) return false;
        return true;
      })
    });
    setSelectedTableIds([]);
    setSelectedSeatCodes([]);
    setSelectedTableId(null);
    setSelectedSeatCode(null);
    setMessage({ type: 'success', text: '已刪除選取的物件' });
  };

  const handleToggleAdjacent = (targetCode: string) => {
    if (!selectedSeat || !layout) return;
    const currentAdj = selectedSeat.adjacent_codes || [];
    const willInclude = !currentAdj.includes(targetCode);
    const updatedSeats = (layout.seats || []).map((s) => {
      if (s.code === selectedSeat.code) {
        const next = willInclude
          ? currentAdj.includes(targetCode) ? currentAdj : [...currentAdj, targetCode]
          : currentAdj.filter((c) => c !== targetCode);
        return { ...s, adjacent_codes: next };
      }
      if (s.code === targetCode) {
        const tAdj = s.adjacent_codes || [];
        const next = willInclude
          ? tAdj.includes(selectedSeat.code) ? tAdj : [...tAdj, selectedSeat.code]
          : tAdj.filter((c) => c !== selectedSeat.code);
        return { ...s, adjacent_codes: next };
      }
      return s;
    });
    commitLayoutChange({ ...layout, seats: updatedSeats });
  };

  const handleToggleOpposite = (targetCode: string) => {
    if (!selectedSeat || !layout) return;
    const currentOpp = selectedSeat.opposite_codes || [];
    const willInclude = !currentOpp.includes(targetCode);
    const updatedSeats = (layout.seats || []).map((s) => {
      if (s.code === selectedSeat.code) {
        const next = willInclude
          ? currentOpp.includes(targetCode) ? currentOpp : [...currentOpp, targetCode]
          : currentOpp.filter((c) => c !== targetCode);
        return { ...s, opposite_codes: next };
      }
      if (s.code === targetCode) {
        const tOpp = s.opposite_codes || [];
        const next = willInclude
          ? tOpp.includes(selectedSeat.code) ? tOpp : [...tOpp, selectedSeat.code]
          : tOpp.filter((c) => c !== selectedSeat.code);
        return { ...s, opposite_codes: next };
      }
      return s;
    });
    commitLayoutChange({ ...layout, seats: updatedSeats });
  };

  const handleAlign = (type: AlignMode) => {
    if (!layout) return;
    const res = computeAlignedObjects(layout.tables || [], layout.seats || [], selectedTableIds, selectedSeatCodes, type);
    if (!res.changed) return;
    commitLayoutChange({ ...layout, tables: res.tables, seats: res.seats });
    setMessage({ type: 'success', text: '對齊完成' });
  };

  return {
    activeTab, setActiveTab,
    layout, setLayout,
    message, setMessage,
    zoneOrderList,
    history, historyIndex,
    selectedTableId, setSelectedTableId,
    selectedSeatCode, setSelectedSeatCode,
    selectedElementId, setSelectedElementId,
    selectedTableIds, setSelectedTableIds,
    selectedSeatCodes, setSelectedSeatCodes,
    activeTool, setActiveTool,
    gridSnap, setGridSnap,
    currentZoneId, setCurrentZoneId, currentZoneIdRef,
    mobileEditingSeat, setMobileEditingSeat,
    showKioskPreview, setShowKioskPreview,
    fileInputRef,
    selectedTable, selectedSeat, selectedElement,
    commitLayoutChange,
    handleUndo, handleRedo,
    resolveZoneSelectValue: resolveZoneSelect,
    handleAddPreset, handleAddEnvRect, handleBgImageUpload,
    handleCopyTable, handleDeleteTable, handleDeleteSeat, handleDeleteElement,
    updateSelectedElement, updateDoorEntrance,
    handleCopySelection, handleDeleteSelection,
    handleToggleAdjacent, handleToggleOpposite, handleAlign,
    ...dataAndRules,
    ...pointer
  };
}
