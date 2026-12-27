import { useCallback, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import {
  deleteKioskGuideAsset,
  getKioskGuideAssets,
  updateKioskSettings,
  uploadKioskGuideAsset,
  type KioskGuideSlotDto,
  type KioskOverviewResponse
} from '../../../api/kiosk';
import { DEFAULT_SELF_RULE_CONFIG, extractSelfRuleConfig } from '@shared/selfService.js';
import {
  DEFAULT_DEPARTURE_CHECKLIST,
  DEFAULT_GUIDE_CONFIG,
  invalidatePublicSelfGuideCache
} from '../../../utils/customer/selfGuideDefaults';
import { getKioskErrorMessage, type GuideFormState } from './kioskFormatters';

interface UseKioskGuideStateOptions {
  showNotice: (type: 'success' | 'error', text: string) => void;
  setOverview: Dispatch<SetStateAction<KioskOverviewResponse | null>>;
  refreshOverview: () => Promise<void>;
}

export function useKioskGuideState({
  showNotice,
  setOverview,
  refreshOverview
}: UseKioskGuideStateOptions) {
  const [guideForm, setGuideForm] = useState<GuideFormState>(() => ({
    ...DEFAULT_GUIDE_CONFIG,
    hidden_slots: [...DEFAULT_GUIDE_CONFIG.hidden_slots],
    departure_checklist: [...DEFAULT_GUIDE_CONFIG.departure_checklist]
  }));
  const [savingGuideConfig, setSavingGuideConfig] = useState(false);
  const [ruleCopyForm, setRuleCopyForm] = useState<Record<string, string>>(() => ({
    ...DEFAULT_SELF_RULE_CONFIG
  }));
  const [savingRuleCopy, setSavingRuleCopy] = useState(false);
  const [guideSlots, setGuideSlots] = useState<KioskGuideSlotDto[]>([]);
  const [loadingGuideAssets, setLoadingGuideAssets] = useState(false);
  const [uploadingGuideSlot, setUploadingGuideSlot] = useState('');
  const [deletingGuideSlot, setDeletingGuideSlot] = useState('');
  const [togglingGuideSlot, setTogglingGuideSlot] = useState('');

  const syncGuideFromSettings = useCallback((rawGuide: Record<string, unknown> | null | undefined) => {
    const rawChecklist = rawGuide && Array.isArray(rawGuide.departure_checklist)
      ? (rawGuide.departure_checklist as string[])
      : null;
    setGuideForm({
      ...DEFAULT_GUIDE_CONFIG,
      ...(rawGuide && typeof rawGuide === 'object' ? rawGuide : {}),
      hidden_slots:
        rawGuide && Array.isArray(rawGuide.hidden_slots)
          ? (rawGuide.hidden_slots as string[])
          : [...DEFAULT_GUIDE_CONFIG.hidden_slots],
      departure_checklist:
        rawChecklist && rawChecklist.length > 0 ? [...rawChecklist] : [...DEFAULT_DEPARTURE_CHECKLIST]
    });
    setRuleCopyForm(extractSelfRuleConfig(rawGuide ?? null));
  }, []);

  const fetchGuideAssets = useCallback(async () => {
    setLoadingGuideAssets(true);
    try {
      const slots = await getKioskGuideAssets();
      setGuideSlots(slots);
    } catch (err) {
      console.warn('Failed to load guide assets:', err);
    } finally {
      setLoadingGuideAssets(false);
    }
  }, []);

  const handleSaveGuideConfig = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rawChecklist = Array.isArray(guideForm.departure_checklist)
      ? guideForm.departure_checklist
      : [...DEFAULT_DEPARTURE_CHECKLIST];
    const cleanedChecklist = rawChecklist.map((item) => String(item ?? '').trim());
    if (cleanedChecklist.length < 1 || cleanedChecklist.length > 8) {
      showNotice('error', '離場前確認清單需為 1 至 8 條項目');
      return;
    }
    if (cleanedChecklist.some((item) => !item || item.length > 120)) {
      showNotice('error', '離場前確認清單每條內容不可空白且不可超過 120 字');
      return;
    }
    setSavingGuideConfig(true);
    try {
      await updateKioskSettings({
        guide_config_json: {
          wifi_ssid: String(guideForm.wifi_ssid || '').trim(),
          wifi_password: String(guideForm.wifi_password || '').trim(),
          iron_pickup_note: String(guideForm.iron_pickup_note || '').trim(),
          food_rule: String(guideForm.food_rule || '').trim(),
          smart_board_guide_enabled: Boolean(guideForm.smart_board_guide_enabled),
          external_5f_guide_enabled: Boolean(guideForm.external_5f_guide_enabled),
          hidden_slots: Array.isArray(guideForm.hidden_slots) ? guideForm.hidden_slots : [],
          departure_checklist: cleanedChecklist
        }
      });
      invalidatePublicSelfGuideCache();
      showNotice('success', '半自助進店引導設定已儲存');
      await refreshOverview();
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '儲存進店引導設定失敗'));
    } finally {
      setSavingGuideConfig(false);
    }
  };

  const handleSaveRuleCopy = async () => {
    setSavingRuleCopy(true);
    try {
      const payload = extractSelfRuleConfig(ruleCopyForm);
      const res = await updateKioskSettings({ guide_config_json: payload });
      const updatedGuide = res.setting?.guide_config;
      if (updatedGuide && typeof updatedGuide === 'object') {
        setRuleCopyForm(extractSelfRuleConfig(updatedGuide));
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                settings: {
                  ...prev.settings,
                  guide_config: updatedGuide
                }
              }
            : prev
        );
      }
      invalidatePublicSelfGuideCache();
      showNotice('success', '半自助日說明卡文案已儲存');
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '儲存說明卡文案失敗'));
    } finally {
      setSavingRuleCopy(false);
    }
  };

  const handleResetRuleCopy = () => {
    setRuleCopyForm({ ...DEFAULT_SELF_RULE_CONFIG });
  };

  const handleUploadGuideAsset = async (slotKey: string, file: File) => {
    if (!file) return;
    setUploadingGuideSlot(slotKey);
    try {
      const bitmapUrl = URL.createObjectURL(file);
      let compressedBuf: ArrayBuffer;
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = bitmapUrl;
        });
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || 1) * scale));
        const targetH = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('畫布初始化失敗');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('圖片壓縮失敗'))), 'image/jpeg', 0.85);
        });
        compressedBuf = await blob.arrayBuffer();
      } finally {
        URL.revokeObjectURL(bitmapUrl);
      }

      await uploadKioskGuideAsset(slotKey, compressedBuf, { 'Content-Type': 'image/jpeg' });
      invalidatePublicSelfGuideCache();
      showNotice('success', `已上傳 ${slotKey} 實景圖片`);
      await fetchGuideAssets();
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, `上傳 ${slotKey} 失敗`));
    } finally {
      setUploadingGuideSlot('');
    }
  };

  const handleDeleteGuideAsset = async (slotKey: string) => {
    setDeletingGuideSlot(slotKey);
    try {
      await deleteKioskGuideAsset(slotKey);
      invalidatePublicSelfGuideCache();
      showNotice('success', `已移除 ${slotKey} 自訂圖片並恢復預設`);
      await fetchGuideAssets();
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, `移除 ${slotKey} 失敗`));
    } finally {
      setDeletingGuideSlot('');
    }
  };

  const handleToggleGuideSlotVisibility = async (slotKey: string) => {
    const currentHidden = Array.isArray(guideForm.hidden_slots) ? guideForm.hidden_slots : [];
    const isCurrentlyHidden = currentHidden.includes(slotKey);
    const nextHidden = isCurrentlyHidden
      ? currentHidden.filter((k) => k !== slotKey)
      : [...currentHidden, slotKey];
    setTogglingGuideSlot(slotKey);
    try {
      const res = await updateKioskSettings({ guide_config_json: { hidden_slots: nextHidden } });
      const updatedGuide = res.setting?.guide_config;
      const resolvedHidden = Array.isArray(updatedGuide?.hidden_slots)
        ? (updatedGuide.hidden_slots as string[])
        : nextHidden;
      setGuideForm((prev) => ({
        ...prev,
        ...(updatedGuide && typeof updatedGuide === 'object' ? updatedGuide : {}),
        hidden_slots: resolvedHidden
      }));
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              settings: {
                ...prev.settings,
                guide_config: updatedGuide || {
                  ...(prev.settings?.guide_config || {}),
                  hidden_slots: resolvedHidden
                }
              }
            }
          : prev
      );
      invalidatePublicSelfGuideCache();
      showNotice('success', isCurrentlyHidden ? `已於前台顯示 ${slotKey}` : `已於前台隱藏 ${slotKey}`);
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, `切換 ${slotKey} 顯示狀態失敗`));
    } finally {
      setTogglingGuideSlot('');
    }
  };

  return {
    guideForm,
    setGuideForm,
    savingGuideConfig,
    ruleCopyForm,
    setRuleCopyForm,
    savingRuleCopy,
    guideSlots,
    loadingGuideAssets,
    uploadingGuideSlot,
    deletingGuideSlot,
    togglingGuideSlot,
    syncGuideFromSettings,
    fetchGuideAssets,
    handleSaveGuideConfig,
    handleSaveRuleCopy,
    handleResetRuleCopy,
    handleUploadGuideAsset,
    handleDeleteGuideAsset,
    handleToggleGuideSlotVisibility
  };
}
