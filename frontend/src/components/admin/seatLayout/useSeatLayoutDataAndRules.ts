import { useState, useEffect, useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  createSeatLayoutDraft,
  getActiveSeatLayout,
  getSeatLayoutById,
  listSeatLayouts,
  previewSeatAllocation,
  updateSeatLayoutDraft,
  updateSeatLayoutRules
} from '../../../api/seatLayouts';
import type { AllocatePreviewResponseDto } from '../../../api/seatLayouts';
import {
  DEFAULT_RULES,
  computeLayoutDraftSignature,
  linkBidirectionalSeats,
  normalizeLayoutRules
} from './layoutGeometry';
import { extractSeatLayoutApiError } from './layoutCopyAndMarquee';
import type {
  EditorTab,
  LayoutRules,
  SeatLayoutData,
  SeatLayoutMessage,
  SeatLayoutZone,
  ZoneId
} from './seatLayoutTypes';
import { useSeatLayoutZonesAndPublish } from './useSeatLayoutZonesAndPublish';

interface UseSeatLayoutDataAndRulesParams {
  activeTab: EditorTab;
  layout: SeatLayoutData | null;
  setLayout: Dispatch<SetStateAction<SeatLayoutData | null>>;
  layoutRef: MutableRefObject<SeatLayoutData | null>;
  zoneOrderList: SeatLayoutZone[];
  setZoneOrderList: Dispatch<SetStateAction<SeatLayoutZone[]>>;
  zoneOrderListRef: MutableRefObject<SeatLayoutZone[]>;
  currentZoneId: ZoneId | null;
  setCurrentZoneId: Dispatch<SetStateAction<ZoneId | null>>;
  currentZoneIdRef: MutableRefObject<ZoneId | null>;
  lastSavedSignatureRef: MutableRefObject<string>;
  setHistory: Dispatch<SetStateAction<SeatLayoutData[]>>;
  setHistoryIndex: Dispatch<SetStateAction<number>>;
  commitLayoutChange: (newLayout?: SeatLayoutData) => void;
  setMessage: Dispatch<SetStateAction<SeatLayoutMessage | null>>;
}

export function useSeatLayoutDataAndRules({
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
}: UseSeatLayoutDataAndRulesParams) {
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [layoutRules, setLayoutRules] = useState<LayoutRules>(DEFAULT_RULES);
  const [showAdvancedWeights, setShowAdvancedWeights] = useState<boolean>(false);
  const [savingRules, setSavingRules] = useState<boolean>(false);
  const [showUnsavedDraftPrompt, setShowUnsavedDraftPrompt] = useState<boolean>(false);

  const [testPax, setTestPax] = useState<number>(2);
  const [testResult, setTestResult] = useState<AllocatePreviewResponseDto | null>(null);
  const [testing, setTesting] = useState<boolean>(false);

  const syncLayoutFromServer = useCallback((rawLayout: SeatLayoutData | null | undefined) => {
    if (!rawLayout) return null;
    const normalized: SeatLayoutData = { ...rawLayout };
    if (!normalized.elements_json && normalized.elements) {
      normalized.elements_json = normalized.elements;
    }
    if (!Array.isArray(normalized.elements_json)) {
      normalized.elements_json = [];
    }
    const sortedZones = Array.isArray(normalized.zones)
      ? [...normalized.zones].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      : [];

    const prevZones = zoneOrderListRef.current || [];
    const prevSelectedId = currentZoneIdRef.current;
    const prevIdx = prevZones.findIndex((z) => z.id === prevSelectedId);
    const prevSelected =
      prevIdx >= 0
        ? prevZones[prevIdx]
        : (layoutRef.current?.zones || []).find((z) => z.id === prevSelectedId);

    let nextZoneId: ZoneId | null = null;
    if (sortedZones.length > 0) {
      if (prevSelected) {
        const byName = sortedZones.find((z) => z.name === prevSelected.name);
        if (byName) {
          nextZoneId = byName.id;
        } else if (prevIdx >= 0 && sortedZones[prevIdx]) {
          nextZoneId = sortedZones[prevIdx].id;
        } else {
          nextZoneId = sortedZones[0].id;
        }
      } else {
        nextZoneId = sortedZones[0].id;
      }
    }

    layoutRef.current = normalized;
    zoneOrderListRef.current = sortedZones;
    currentZoneIdRef.current = nextZoneId;
    lastSavedSignatureRef.current = computeLayoutDraftSignature(normalized, sortedZones);

    setLayout(normalized);
    setZoneOrderList(sortedZones);
    setCurrentZoneId(nextZoneId);
    setShowUnsavedDraftPrompt(false);
    return { normalized, sortedZones, nextZoneId };
  }, [currentZoneIdRef, lastSavedSignatureRef, layoutRef, setCurrentZoneId, setLayout, setZoneOrderList, zoneOrderListRef]);

  const fetchLayout = useCallback(async () => {
    try {
      setLoading(true);
      const listData = await listSeatLayouts();
      const draft = listData?.layouts?.find((l) => l.status === 'draft');
      let loadedLayout: SeatLayoutData | null = null;
      if (draft) {
        const detail = await getSeatLayoutById(draft.id);
        loadedLayout = detail.layout || null;
      } else {
        const todayTaipei = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
        loadedLayout = await getActiveSeatLayout(todayTaipei);
      }

      if (loadedLayout) {
        const synced = syncLayoutFromServer(loadedLayout);
        const normalized = synced?.normalized || loadedLayout;
        setHistory([JSON.parse(JSON.stringify(normalized)) as SeatLayoutData]);
        setHistoryIndex(0);
        if (normalized.rules_json) {
          setLayoutRules(normalizeLayoutRules(normalized.rules_json));
        }
      }
    } catch (err) {
      console.error(err);
      setMessage({ type: 'error', text: '載入版面失敗' });
    } finally {
      setLoading(false);
    }
  }, [setHistory, setHistoryIndex, setMessage, syncLayoutFromServer]);

  useEffect(() => {
    fetchLayout();
  }, [fetchLayout]);

  const handleSaveDraft = async () => {
    const current = layoutRef.current || layout;
    if (!current) return;
    try {
      setSaving(true);
      linkBidirectionalSeats(current.seats || []);

      let targetId = current.id;
      if (current.status === 'published' || !targetId) {
        const draftRes = await createSeatLayoutDraft(targetId || undefined);
        targetId = draftRes.layout_id;
      }
      const zonesPayload = (
        zoneOrderListRef.current.length > 0 ? zoneOrderListRef.current : current.zones || []
      ).map((z, idx) => ({ ...z, key: z.key || String(z.id), sort_order: idx }));

      const payloadToSave: Record<string, unknown> = {
        ...current,
        zones: zonesPayload,
        tables: (current.tables || []).map((t) => ({
          ...t,
          zone_key: t.zone_id != null ? String(t.zone_id) : t.zone_key
        })),
        seats: (current.seats || []).map((s) => ({
          ...s,
          zone_key: s.zone_id != null ? String(s.zone_id) : s.zone_key
        }))
      };
      const res = await updateSeatLayoutDraft(targetId, payloadToSave);
      if (res.layout) {
        syncLayoutFromServer(res.layout);
      } else {
        setLayout((prev) => (prev ? { ...prev, id: targetId, status: 'draft' } : prev));
      }
      setMessage({ type: 'success', text: '草稿儲存成功！' });
    } catch (err) {
      setMessage({ type: 'error', text: extractSeatLayoutApiError(err, '儲存失敗') });
    } finally {
      setSaving(false);
    }
  };

  const handleTestAllocation = useCallback(
    async (
      paxToTest: number = testPax,
      rulesToTest: LayoutRules = layoutRules,
      zonesToTest: SeatLayoutZone[] = zoneOrderList
    ) => {
      const currentLayout = layoutRef.current || layout;
      if (!currentLayout) return undefined;
      try {
        setTesting(true);
        const resolvedZones = (zonesToTest || []).map((z, idx) => ({ ...z, sort_order: idx }));
        const previewLayout = { ...currentLayout, zones: resolvedZones };
        const data = await previewSeatAllocation({
          layout_id: currentLayout.id || 0,
          draft: previewLayout,
          rules: rulesToTest,
          pax: paxToTest,
          demo: true,
          date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })
        });
        setTestResult(data);
        return data;
      } catch (err) {
        console.error(err);
        setMessage({ type: 'error', text: '排位試算失敗' });
        return undefined;
      } finally {
        setTesting(false);
      }
    },
    [layout, layoutRef, layoutRules, setMessage, testPax, zoneOrderList]
  );

  useEffect(() => {
    if (activeTab === 'rules' && layout && !testResult && !testing) {
      handleTestAllocation(testPax, layoutRules, zoneOrderList);
    }
  }, [activeTab, layout, testResult, testing, testPax, layoutRules, zoneOrderList, handleTestAllocation]);

  useEffect(() => {
    if (
      showUnsavedDraftPrompt &&
      layout &&
      computeLayoutDraftSignature(layout, zoneOrderList) === lastSavedSignatureRef.current
    ) {
      setShowUnsavedDraftPrompt(false);
    }
  }, [showUnsavedDraftPrompt, layout, zoneOrderList, lastSavedSignatureRef]);

  const handleSaveRules = async () => {
    const currentLayout = layoutRef.current || layout;
    if (!currentLayout?.id) return;

    const currentZones =
      zoneOrderListRef.current.length > 0 ? zoneOrderListRef.current : currentLayout.zones || [];
    const currentSig = computeLayoutDraftSignature(currentLayout, currentZones);
    if (lastSavedSignatureRef.current && currentSig !== lastSavedSignatureRef.current) {
      setShowUnsavedDraftPrompt(true);
      setMessage({
        type: 'error',
        text: '版面有修改還沒儲存，請先按「儲存草稿」，再儲存排位規則。',
        showSaveDraft: true
      });
      return;
    }

    try {
      setSavingRules(true);
      const res = await updateSeatLayoutRules(currentLayout.id, {
        rules_json: layoutRules,
        zone_order: currentZones.map((z) => z.id)
      });

      const serverLayout = (res.layout as SeatLayoutData | undefined) || null;
      const serverZones = serverLayout?.zones || [];
      const serverSortMap = new Map(serverZones.map((z) => [String(z.id), z.sort_order ?? 0]));

      const latestLayout = layoutRef.current || currentLayout;
      const latestZones =
        zoneOrderListRef.current.length > 0 ? zoneOrderListRef.current : latestLayout.zones || [];

      let mergedZones = latestZones;
      if (serverSortMap.size > 0) {
        const savedInOrder = latestZones
          .filter((z) => serverSortMap.has(String(z.id)))
          .sort((a, b) => (serverSortMap.get(String(a.id)) ?? 0) - (serverSortMap.get(String(b.id)) ?? 0));
        let savedPtr = 0;
        mergedZones = latestZones.map((z, idx) => {
          if (serverSortMap.has(String(z.id))) {
            const nextSaved = savedInOrder[savedPtr++];
            return { ...nextSaved, sort_order: idx };
          }
          return { ...z, sort_order: idx };
        });
      }

      const nextRulesJson = serverLayout?.rules_json || layoutRules;
      const nextLayout: SeatLayoutData = {
        ...latestLayout,
        rules_json: nextRulesJson,
        zones: mergedZones
      };
      layoutRef.current = nextLayout;
      zoneOrderListRef.current = mergedZones;
      setZoneOrderList(mergedZones);
      setLayout(nextLayout);
      setShowUnsavedDraftPrompt(false);
      setMessage({ type: 'success', text: '排位規則已儲存並生效！' });
    } catch (err) {
      setMessage({ type: 'error', text: extractSeatLayoutApiError(err, '儲存排位規則失敗') });
    } finally {
      setSavingRules(false);
    }
  };

  const zonesAndPublish = useSeatLayoutZonesAndPublish({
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
    handleTestAllocation,
    lastSavedSignatureRef
  });

  return {
    loading,
    saving,
    layoutRules,
    setLayoutRules,
    showAdvancedWeights,
    setShowAdvancedWeights,
    savingRules,
    showUnsavedDraftPrompt,
    testPax,
    setTestPax,
    testResult,
    testing,
    handleSaveDraft,
    handleTestAllocation,
    handleSaveRules,
    ...zonesAndPublish
  };
}
