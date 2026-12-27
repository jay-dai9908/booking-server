import { useCallback, useState, type ChangeEvent } from 'react';
import {
  deleteKioskFirmware,
  deleteKioskSlide,
  getKioskAlertRecipients,
  getKioskFirmwares,
  getKioskSlides,
  reorderKioskSlides,
  sendKioskTestAlert,
  setKioskFirmwareTarget,
  toggleKioskSlide,
  updateKioskAlertRecipients,
  uploadKioskFirmware,
  uploadKioskSlide,
  type KioskAlertCandidateDto,
  type KioskFirmwareDto,
  type KioskFirmwareTargetDto,
  type KioskSlideDto,
  type KioskTodayModeDto
} from '../../../api/kiosk';
import { rgbaToRgb565, SLIDE_HEIGHT, SLIDE_WIDTH } from '../../../utils/admin/rgb565';
import { getKioskErrorMessage } from './kioskFormatters';

function encodeRgb565ToBase64(bytes: Uint8Array): string {
  let binaryStr = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i += 8192) {
    const chunk = bytes.subarray(i, Math.min(i + 8192, len));
    binaryStr += String.fromCharCode(...chunk);
  }
  return btoa(binaryStr);
}

interface UseKioskSlidesAndOtaOptions {
  showNotice: (type: 'success' | 'error', text: string) => void;
  todayMode: KioskTodayModeDto | null | undefined;
}

export function useKioskSlidesAndOta({ showNotice, todayMode }: UseKioskSlidesAndOtaOptions) {
  const [slides, setSlides] = useState<KioskSlideDto[]>([]);
  const [loadingSlides, setLoadingSlides] = useState(false);
  const [slideTitle, setSlideTitle] = useState('');
  const [slideDuration, setSlideDuration] = useState<number | string>(8);
  const [slideCropMode, setSlideCropMode] = useState<'cover' | 'contain'>('cover');
  const [slidePreviewDataUrl, setSlidePreviewDataUrl] = useState('');
  const [slideImageData, setSlideImageData] = useState<ImageData | null>(null);
  const [uploadingSlide, setUploadingSlide] = useState(false);
  const [slideError, setSlideError] = useState('');

  const [firmwares, setFirmwares] = useState<KioskFirmwareDto[]>([]);
  const [loadingFirmwares, setLoadingFirmwares] = useState(false);
  const [fwTarget, setFwTarget] = useState<KioskFirmwareTargetDto>({ id: null, policy: 'none' });
  const [savingFwTarget, setSavingFwTarget] = useState(false);
  const [fwFileBuffer, setFwFileBuffer] = useState<Uint8Array | null>(null);
  const [fwFileVersion, setFwFileVersion] = useState('');
  const [fwFileNote, setFwFileNote] = useState('');
  const [uploadingFw, setUploadingFw] = useState(false);
  const [fwError, setFwError] = useState('');

  const [alertUserIds, setAlertUserIds] = useState<number[]>([]);
  const [alertCandidates, setAlertCandidates] = useState<KioskAlertCandidateDto[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [savingRecipients, setSavingRecipients] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [searchPhone, setSearchPhone] = useState('');

  const fetchSlides = useCallback(async () => {
    setLoadingSlides(true);
    try {
      const list = await getKioskSlides();
      setSlides(list);
    } catch (err) {
      console.warn('Failed to load slides:', err);
    } finally {
      setLoadingSlides(false);
    }
  }, []);

  const fetchFirmwares = useCallback(async () => {
    setLoadingFirmwares(true);
    try {
      const { firmwares: list, target } = await getKioskFirmwares();
      setFirmwares(list);
      if (target) setFwTarget(target);
    } catch (err) {
      console.warn('Failed to load firmware:', err);
    } finally {
      setLoadingFirmwares(false);
    }
  }, []);

  const fetchRecipients = useCallback(async () => {
    setLoadingRecipients(true);
    try {
      const data = await getKioskAlertRecipients();
      setAlertUserIds(data.alert_user_ids);
      setAlertCandidates(data.candidates);
    } catch (err) {
      console.warn('Failed to load alert recipients:', err);
    } finally {
      setLoadingRecipients(false);
    }
  }, []);

  const processImageFile = (file: File | undefined | null, mode: 'cover' | 'contain' = slideCropMode) => {
    if (!file) return;
    setSlideError('');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result;
      if (typeof result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = SLIDE_WIDTH;
        canvas.height = SLIDE_HEIGHT;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);
        const imgRatio = img.width / img.height;
        const targetRatio = SLIDE_WIDTH / SLIDE_HEIGHT;
        let drawW: number;
        let drawH: number;
        let drawX: number;
        let drawY: number;
        if (mode === 'cover' ? imgRatio > targetRatio : imgRatio <= targetRatio) {
          drawH = SLIDE_HEIGHT;
          drawW = SLIDE_HEIGHT * imgRatio;
          drawX = (SLIDE_WIDTH - drawW) / 2;
          drawY = 0;
        } else {
          drawW = SLIDE_WIDTH;
          drawH = SLIDE_WIDTH / imgRatio;
          drawX = 0;
          drawY = (SLIDE_HEIGHT - drawH) / 2;
        }
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        const imgData = ctx.getImageData(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);
        setSlideImageData(imgData);
        setSlidePreviewDataUrl(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSlide = async () => {
    if (!slideImageData) {
      setSlideError('請先選取圖片');
      return;
    }
    setUploadingSlide(true);
    setSlideError('');
    try {
      const b64 = encodeRgb565ToBase64(rgbaToRgb565(slideImageData, { dither: true }));
      await uploadKioskSlide({
        title: slideTitle || '輪播圖片',
        duration_sec: Number(slideDuration) || 8,
        raw_base64: b64,
        preview: slidePreviewDataUrl,
        enabled: true
      });
      showNotice('success', '待機輪播圖片上傳成功');
      setSlidePreviewDataUrl('');
      setSlideImageData(null);
      setSlideTitle('');
      await fetchSlides();
    } catch (err) {
      setSlideError(getKioskErrorMessage(err, '上傳輪播圖失敗'));
    } finally {
      setUploadingSlide(false);
    }
  };

  const handleGenerateTestPattern = async () => {
    setUploadingSlide(true);
    setSlideError('');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = SLIDE_WIDTH;
      canvas.height = SLIDE_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const colors = ['#FF0000', '#00FF00', '#0000FF', '#FFFFFF'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = colors[i];
        ctx.fillRect(i * 200, 0, 200, SLIDE_HEIGHT);
      }
      const imgData = ctx.getImageData(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);
      const previewUrl = canvas.toDataURL('image/jpeg', 0.8);
      const b64 = encodeRgb565ToBase64(rgbaToRgb565(imgData, { dither: false }));
      await uploadKioskSlide({
        title: '色彩校正測試圖',
        duration_sec: 8,
        raw_base64: b64,
        preview: previewUrl,
        enabled: true
      });
      showNotice('success', '已產生並上傳色彩校正測試圖');
      await fetchSlides();
    } catch (err) {
      setSlideError(getKioskErrorMessage(err, '產生測試圖失敗'));
    } finally {
      setUploadingSlide(false);
    }
  };

  const handleToggleSlide = async (slide: KioskSlideDto) => {
    try {
      await toggleKioskSlide(slide.id, !slide.enabled);
      await fetchSlides();
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '更新狀態失敗'));
    }
  };

  const handleMoveSlide = async (index: number, dir: number) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    const newSlides = [...slides];
    [newSlides[index], newSlides[targetIdx]] = [newSlides[targetIdx], newSlides[index]];
    try {
      await reorderKioskSlides(newSlides.map((s, idx) => ({ id: s.id, sort_order: idx })));
      await fetchSlides();
    } catch {
      showNotice('error', '重排順序失敗');
    }
  };

  const handleDeleteSlide = async (slideId: number) => {
    if (!window.confirm('確定要刪除這張待機輪播圖片嗎？')) return;
    try {
      await deleteKioskSlide(slideId);
      showNotice('success', '已刪除輪播圖');
      await fetchSlides();
    } catch {
      showNotice('error', '刪除失敗');
    }
  };

  const handleFwFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFwError('');
    setFwFileVersion('');
    setFwFileBuffer(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const raw = ev.target?.result;
      if (!(raw instanceof ArrayBuffer)) return;
      const buf = new Uint8Array(raw);
      if (buf.length <= 64 || buf.length > 4194304) return setFwError('韌體檔案大小必須在 64 bytes 至 4MB 之間');
      if (buf[0] !== 0xe9) return setFwError('非 ESP32 韌體格式（Magic byte 必須為 0xE9）');
      const verSub = buf.subarray(48, 80);
      let nullIdx = verSub.indexOf(0);
      if (nullIdx === -1) nullIdx = verSub.length;
      let verStr = '';
      for (let i = 0; i < nullIdx; i++) verStr += String.fromCharCode(verSub[i]);
      verStr = verStr.trim();
      if (!verStr) return setFwError('韌體標頭未找到有效版本字串');
      setFwFileVersion(verStr);
      setFwFileBuffer(buf);
    };
    reader.readAsArrayBuffer(file);
  };

  const handleUploadFirmware = async () => {
    if (!fwFileBuffer) return setFwError('請先選取有效的 ESP32 .bin 韌體檔案');
    setUploadingFw(true);
    setFwError('');
    try {
      const trimmedNote = fwFileNote.trim();
      const rawBytes = new Uint8Array(fwFileBuffer.byteLength);
      rawBytes.set(fwFileBuffer);
      const blob = new Blob([rawBytes.buffer], { type: 'application/octet-stream' });
      await uploadKioskFirmware(blob, { 'Content-Type': 'application/octet-stream' }, trimmedNote || undefined);
      showNotice('success', `韌體 ${fwFileVersion} 上傳成功`);
      setFwFileBuffer(null);
      setFwFileVersion('');
      setFwFileNote('');
      await fetchFirmwares();
    } catch (err) {
      setFwError(getKioskErrorMessage(err, '上傳韌體失敗'));
    } finally {
      setUploadingFw(false);
    }
  };

  const handleApplyFwPolicy = async (policy: string, targetVersion = '') => {
    if (policy !== 'none' && !fwTarget.id) return showNotice('error', '請先選擇要更新的目標韌體版本');
    const isSelfService = todayMode?.mode === 'self' || Boolean(todayMode?.is_self_service);
    if (policy === 'now') {
      const confirmText = isSelfService
        ? '現在是半自助時段，更新期間（約 1 到 2 分鐘）顧客無法報到。確定要立即更新嗎？'
        : '確定要立即更新報到機韌體嗎？（報到機將在閒置 1 分鐘後開始更新）';
      if (!window.confirm(confirmText)) return;
    } else if (policy === 'night') {
      if (!window.confirm(`確定排定在今晚 03:00 之後更新至 ${targetVersion || '新版本'} 嗎？`)) return;
    }
    setSavingFwTarget(true);
    try {
      await setKioskFirmwareTarget({ firmware_id: fwTarget.id ? Number(fwTarget.id) : null, policy });
      showNotice('success', policy === 'none' ? '已取消韌體更新' : '韌體更新策略已排定');
      await fetchFirmwares();
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '設定韌體更新策略失敗'));
    } finally {
      setSavingFwTarget(false);
    }
  };

  const handleDeleteFirmware = async (id: number) => {
    if (!window.confirm('確定要刪除此韌體版本嗎？')) return;
    try {
      await deleteKioskFirmware(id);
      showNotice('success', '已刪除韌體');
      await fetchFirmwares();
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '刪除韌體失敗'));
    }
  };

  const handleAddRecipientByPhone = () => {
    if (!searchPhone.trim()) return;
    const cleanPhone = searchPhone.trim();
    const candidate = alertCandidates.find(
      (c) => c.phone === cleanPhone || c.phone.replace(/[^0-9]/g, '') === cleanPhone.replace(/[^0-9]/g, '')
    );
    if (!candidate) return showNotice('error', '查無此電話或該會員尚未綁定 LINE');
    if (alertUserIds.includes(candidate.id)) return showNotice('error', '該會員已在通知名單中');
    if (alertUserIds.length >= 3) return showNotice('error', '最多只能設定 3 位通知對象');
    setAlertUserIds((prev) => [...prev, candidate.id]);
    setSearchPhone('');
  };

  const handleRemoveRecipient = (userId: number) => {
    setAlertUserIds((prev) => prev.filter((id) => id !== userId));
  };

  const handleSendTestAlert = async () => {
    setTestingAlert(true);
    try {
      await sendKioskTestAlert();
      showNotice('success', '測試通知已發送');
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '發送測試通知失敗'));
    } finally {
      setTestingAlert(false);
    }
  };

  const handleSaveRecipients = async () => {
    if (alertUserIds.length > 3) return showNotice('error', '通知對象最多只能設定 3 位');
    setSavingRecipients(true);
    try {
      await updateKioskAlertRecipients(alertUserIds);
      showNotice('success', '警報收件人已更新');
      await fetchRecipients();
    } catch {
      showNotice('error', '儲存警報收件人失敗');
    } finally {
      setSavingRecipients(false);
    }
  };

  return {
    slides, loadingSlides, slideTitle, setSlideTitle, slideDuration, setSlideDuration,
    slideCropMode, setSlideCropMode, slidePreviewDataUrl, slideImageData, uploadingSlide, slideError,
    fetchSlides, processImageFile, handleUploadSlide, handleGenerateTestPattern,
    handleToggleSlide, handleMoveSlide, handleDeleteSlide,
    firmwares, loadingFirmwares, fwTarget, setFwTarget, savingFwTarget,
    fwFileBuffer, fwFileVersion, fwFileNote, setFwFileNote, uploadingFw, fwError,
    fetchFirmwares, handleFwFileSelect, handleUploadFirmware, handleApplyFwPolicy, handleDeleteFirmware,
    alertUserIds, alertCandidates, loadingRecipients, savingRecipients, testingAlert,
    searchPhone, setSearchPhone, fetchRecipients,
    handleAddRecipientByPhone, handleRemoveRecipient, handleSendTestAlert, handleSaveRecipients
  };
}
