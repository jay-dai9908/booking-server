import { useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { previewPublishSeatLayout, publishSeatLayout } from '../../../api/seatLayouts';
import type { SeatLayoutPreviewPublishResponseDto } from '../../../api/seatLayouts';
import { getNextDefaultZoneName } from './layoutGeometry';
import { extractSeatLayoutApiError } from './layoutCopyAndMarquee';
import type {
  LayoutRules,
  SeatLayoutData,
  SeatLayoutMessage,
  SeatLayoutZone,
  ZoneId
} from './seatLayoutTypes';

interface UseSeatLayoutZonesAndPublishParams {
  layout: SeatLayoutData | null;
  setLayout: Dispatch<SetStateAction<SeatLayoutData | null>>;
  zoneOrderList: SeatLayoutZone[];
  setZoneOrderList: Dispatch<SetStateAction<SeatLayoutZone[]>>;
  currentZoneId: ZoneId | null;
  setCurrentZoneId: Dispatch<SetStateAction<ZoneId | null>>;
  commitLayoutChange: (newLayout?: SeatLayoutData) => void;
  syncLayoutFromServer: (rawLayout: SeatLayoutData | null | undefined) => unknown;
  setMessage: Dispatch<SetStateAction<SeatLayoutMessage | null>>;
  setSaving: Dispatch<SetStateAction<boolean>>;
  testPax: number;
  layoutRules: LayoutRules;
  handleTestAllocation: (
    paxToTest?: number,
    rulesToTest?: LayoutRules,
    zonesToTest?: SeatLayoutZone[]
  ) => Promise<unknown>;
  lastSavedSignatureRef: MutableRefObject<string>;
}

export function useSeatLayoutZonesAndPublish({
  layout,
  setLayout,
  zoneOrderList,
  setZoneOrderList,
  currentZoneId,
  setCurrentZoneId,
  commitLayoutChange,
  syncLayoutFromServer,
  setMessage,
  setSaving,
  testPax,
  layoutRules,
  handleTestAllocation
}: UseSeatLayoutZonesAndPublishParams) {
  const [draggedZoneIdx, setDraggedZoneIdx] = useState<number | null>(null);
  const [isAddingZone, setIsAddingZone] = useState<boolean>(false);
  const [newZoneName, setNewZoneName] = useState<string>('');
  const [editingZoneId, setEditingZoneId] = useState<ZoneId | null>(null);
  const [editingZoneName, setEditingZoneName] = useState<string>('');
  const [zoneError, setZoneError] = useState<string>('');

  const [previewPublishData, setPreviewPublishData] = useState<SeatLayoutPreviewPublishResponseDto | null>(null);
  const [showPublishConfirm, setShowPublishConfirm] = useState<boolean>(false);
  const [publishDate, setPublishDate] = useState<string>(() =>
    new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })
  );
  const [manualOverrides, setManualOverrides] = useState<Record<string, string[]>>({});
  const [editingOverrideRef, setEditingOverrideRef] = useState<string | null>(null);

  const getZoneTableSummary = (zoneId: ZoneId) => {
    const zTables = (layout?.tables || []).filter((t) => t.zone_id === zoneId);
    if (zTables.length === 0) return '0 張桌子';
    const capCounts: Record<number, number> = {};
    for (const t of zTables) {
      const tSeats = (layout?.seats || []).filter((s) => s.table_id === t.id);
      const cap = tSeats.length || t.seat_count || 4;
      capCounts[cap] = (capCounts[cap] || 0) + 1;
    }
    return Object.entries(capCounts)
      .map(([cap, count]) => `${count} 張 ${cap} 人桌`)
      .join('、');
  };

  const handleStartAddZone = () => {
    setZoneError('');
    setEditingZoneId(null);
    setNewZoneName(getNextDefaultZoneName(zoneOrderList));
    setIsAddingZone(true);
  };

  const handleConfirmAddZone = () => {
    if (!layout) return;
    const trimmed = newZoneName.trim();
    if (trimmed.length < 1 || trimmed.length > 10) {
      setZoneError('區域名稱需為 1～10 個字');
      return;
    }
    if (zoneOrderList.some((z) => (z.name || '').trim() === trimmed)) {
      setZoneError('區域名稱不能重複');
      return;
    }
    let tmpIdx = 1;
    while (zoneOrderList.some((z) => String(z.id) === `tmp-${tmpIdx}` || String(z.key) === `tmp-${tmpIdx}`)) {
      tmpIdx++;
    }
    const tempId = `tmp-${tmpIdx}`;
    const nextZone: SeatLayoutZone = {
      id: tempId,
      key: tempId,
      name: trimmed,
      sort_order: zoneOrderList.length,
      note: null,
      polygon: null
    };
    const nextList = [...zoneOrderList, nextZone].map((z, idx) => ({ ...z, sort_order: idx }));
    setZoneOrderList(nextList);
    commitLayoutChange({ ...layout, zones: nextList });
    setIsAddingZone(false);
    setNewZoneName('');
    setZoneError('');
  };

  const handleStartRenameZone = (zone: SeatLayoutZone) => {
    setZoneError('');
    setIsAddingZone(false);
    setEditingZoneId(zone.id);
    setEditingZoneName(zone.name || '');
  };

  const handleConfirmRenameZone = (zoneId: ZoneId) => {
    if (!layout) return;
    const trimmed = editingZoneName.trim();
    if (trimmed.length < 1 || trimmed.length > 10) {
      setZoneError('區域名稱需為 1～10 個字');
      return;
    }
    if (zoneOrderList.some((z) => z.id !== zoneId && (z.name || '').trim() === trimmed)) {
      setZoneError('區域名稱不能重複');
      return;
    }
    const nextList = zoneOrderList.map((z, idx) =>
      z.id === zoneId ? { ...z, name: trimmed, sort_order: idx } : { ...z, sort_order: idx }
    );
    setZoneOrderList(nextList);
    commitLayoutChange({ ...layout, zones: nextList });
    setEditingZoneId(null);
    setEditingZoneName('');
    setZoneError('');
  };

  const handleDeleteZone = (zoneId: ZoneId) => {
    if (!layout || zoneOrderList.length <= 1) return;
    const hasItems =
      (layout.tables || []).some((t) => t.zone_id === zoneId) ||
      (layout.seats || []).some((s) => s.zone_id === zoneId);
    if (hasItems) return;

    const nextList = zoneOrderList
      .filter((z) => z.id !== zoneId)
      .map((z, idx) => ({ ...z, sort_order: idx }));
    setZoneOrderList(nextList);
    if (currentZoneId === zoneId && nextList.length > 0) {
      setCurrentZoneId(nextList[0].id);
    }
    commitLayoutChange({ ...layout, zones: nextList });
    setZoneError('');
  };

  const moveZone = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= zoneOrderList.length) return;
    const nextList = [...zoneOrderList];
    const [removed] = nextList.splice(fromIdx, 1);
    nextList.splice(toIdx, 0, removed);
    const ordered = nextList.map((z, idx) => ({ ...z, sort_order: idx }));
    setZoneOrderList(ordered);
    setLayout((prev) => (prev ? { ...prev, zones: ordered } : prev));
    handleTestAllocation(testPax, layoutRules, ordered);
  };

  const handlePreviewPublish = async () => {
    if (!layout || !layout.id) return;
    try {
      setSaving(true);
      const data = await previewPublishSeatLayout(layout.id, { effective_from: publishDate });
      setPreviewPublishData(data);
      setShowPublishConfirm(true);
    } catch (err) {
      setMessage({ type: 'error', text: extractSeatLayoutApiError(err, '影響評估失敗') });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPublish = async () => {
    if (!layout || !layout.id) return;
    try {
      setSaving(true);
      const data = await publishSeatLayout(layout.id, {
        effective_from: publishDate,
        confirm: true,
        manual_overrides: manualOverrides
      });
      setShowPublishConfirm(false);
      const catC = data.category_c?.length ? data.category_c : data.in_store_reseat;
      if (catC && catC.length > 0) {
        const existingHints = JSON.parse(sessionStorage.getItem('sg_reseated_c_hints') || '{}') as Record<
          string,
          { from: string; to: string }
        >;
        for (const c of catC) {
          const fromStr = (c.from || []).join('、');
          const toStr = (manualOverrides[c.booking_ref] || c.to || []).join('、');
          existingHints[c.booking_ref] = { from: fromStr, to: toStr };
        }
        sessionStorage.setItem('sg_reseated_c_hints', JSON.stringify(existingHints));
      }
      if (data.layout) {
        syncLayoutFromServer(data.layout);
      } else {
        setLayout((prev) => (prev ? { ...prev, status: 'published', effective_from: publishDate } : prev));
      }
      setMessage({ type: 'success', text: '版面發布成功！' });
    } catch (err) {
      setMessage({ type: 'error', text: extractSeatLayoutApiError(err, '發布失敗') });
    } finally {
      setSaving(false);
    }
  };

  return {
    draggedZoneIdx,
    setDraggedZoneIdx,
    isAddingZone,
    setIsAddingZone,
    newZoneName,
    setNewZoneName,
    editingZoneId,
    setEditingZoneId,
    editingZoneName,
    setEditingZoneName,
    zoneError,
    setZoneError,
    previewPublishData,
    showPublishConfirm,
    setShowPublishConfirm,
    publishDate,
    setPublishDate,
    manualOverrides,
    setManualOverrides,
    editingOverrideRef,
    setEditingOverrideRef,
    getZoneTableSummary,
    handleStartAddZone,
    handleConfirmAddZone,
    handleStartRenameZone,
    handleConfirmRenameZone,
    handleDeleteZone,
    moveZone,
    handlePreviewPublish,
    handleConfirmPublish
  };
}
