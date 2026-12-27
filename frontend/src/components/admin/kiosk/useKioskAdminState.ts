import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  getKioskAccessLogs,
  getKioskBackupCode,
  getKioskOverview,
  updateKioskBackupCode,
  updateKioskSettings,
  updateKioskSetupPin,
  type KioskAccessLogDto,
  type KioskOverviewResponse
} from '../../../api/kiosk';
import { toTaipeiDateString } from '@shared/time.js';
import {
  getKioskErrorMessage,
  resolveKioskTab,
  type ContactFormState,
  type NoticeState,
  type RulesFormState
} from './kioskFormatters';
import { useKioskGuideState } from './useKioskGuideState';
import { useKioskSlidesAndOta } from './useKioskSlidesAndOta';

export function useKioskAdminState() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const tabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState(() => resolveKioskTab(tabParam) || 'overview');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<KioskOverviewResponse | null>(null);
  const [logDate, setLogDate] = useState(() => toTaipeiDateString(new Date()));
  const [logs, setLogs] = useState<KioskAccessLogDto[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const [rulesForm, setRulesForm] = useState<RulesFormState>({
    early_minutes: 30,
    after_close_minutes: 60,
    prepay_deadline_hour: 12,
    max_unpaid_self_bookings: 2
  });
  const [savingRules, setSavingRules] = useState(false);

  const [contactForm, setContactForm] = useState<ContactFormState>({ line_url: '', line_id: '' });
  const [savingContact, setSavingContact] = useState(false);

  const [newBackupCode, setNewBackupCode] = useState('');
  const [backupCodeErr, setBackupCodeErr] = useState('');
  const [savingBackupCode, setSavingBackupCode] = useState(false);
  const [revealedCode, setRevealedCode] = useState<string | null>(null);
  const [revealingCode, setRevealingCode] = useState(false);

  const [newSetupPin, setNewSetupPin] = useState('');
  const [setupPinErr, setSetupPinErr] = useState('');
  const [savingSetupPin, setSavingSetupPin] = useState(false);

  const [notice, setNotice] = useState<NoticeState | null>(null);
  const showNotice = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  }, []);

  const refreshOverviewRef = useCallback(async () => {
    const data = await getKioskOverview();
    setOverview(data);
  }, []);

  const guide = useKioskGuideState({
    showNotice,
    setOverview,
    refreshOverview: refreshOverviewRef
  });

  const { syncGuideFromSettings, fetchGuideAssets } = guide;

  const fetchOverview = useCallback(async () => {
    try {
      const data = await getKioskOverview();
      setOverview(data);
      if (data?.settings) {
        setRulesForm({
          early_minutes: data.settings.early_minutes ?? 30,
          after_close_minutes: data.settings.after_close_minutes ?? 60,
          prepay_deadline_hour: data.settings.prepay_deadline_hour ?? 12,
          max_unpaid_self_bookings: data.settings.max_unpaid_self_bookings ?? 2
        });
        setContactForm({
          line_url: data.settings.line_url || '',
          line_id: data.settings.line_id || ''
        });
        syncGuideFromSettings(data.settings.guide_config || null);
      }
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '載入報到機總覽失敗'));
    } finally {
      setLoading(false);
    }
  }, [showNotice, syncGuideFromSettings]);

  const slidesOta = useKioskSlidesAndOta({
    showNotice,
    todayMode: overview?.today_mode
  });
  const { fetchSlides, fetchFirmwares, fetchRecipients } = slidesOta;

  const fetchLogs = useCallback(
    async (dateStr: string) => {
      setLogsLoading(true);
      try {
        const list = await getKioskAccessLogs(dateStr);
        setLogs(list);
      } catch (err) {
        showNotice('error', getKioskErrorMessage(err, '載入進出紀錄失敗'));
      } finally {
        setLogsLoading(false);
      }
    },
    [showNotice]
  );

  useEffect(() => {
    void fetchOverview();
    void fetchSlides();
    void fetchFirmwares();
    void fetchRecipients();
    void fetchGuideAssets();
  }, [fetchOverview, fetchSlides, fetchFirmwares, fetchRecipients, fetchGuideAssets]);

  useEffect(() => {
    void fetchLogs(logDate);
  }, [logDate, fetchLogs]);

  useEffect(() => {
    const resolved = resolveKioskTab(tabParam);
    if (resolved) setActiveTab(resolved);
  }, [tabParam]);

  useEffect(() => {
    if (loading || activeTab !== 'guide' || location.hash !== '#sec-self-rule-copy') return;
    const rafId = window.requestAnimationFrame(() => {
      const el = document.getElementById('sec-self-rule-copy');
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [loading, activeTab, location.hash]);

  const handleSaveRules = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSavingRules(true);
    try {
      await updateKioskSettings({
        early_minutes: Number(rulesForm.early_minutes),
        after_close_minutes: Number(rulesForm.after_close_minutes),
        prepay_deadline_hour: Number(rulesForm.prepay_deadline_hour),
        max_unpaid_self_bookings: Number(rulesForm.max_unpaid_self_bookings)
      });
      showNotice('success', '進場規則已儲存，報到機會在 3 分鐘內同步');
      await fetchOverview();
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '儲存進場規則失敗'));
    } finally {
      setSavingRules(false);
    }
  };

  const handleSaveContact = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSavingContact(true);
    try {
      await updateKioskSettings({
        line_url: contactForm.line_url,
        line_id: contactForm.line_id
      });
      showNotice('success', '客服資訊已儲存，報到機會在 3 分鐘內同步');
      await fetchOverview();
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '儲存客服資訊失敗'));
    } finally {
      setSavingContact(false);
    }
  };

  const handleToggleRevealCode = async () => {
    if (revealedCode !== null) {
      setRevealedCode(null);
      return;
    }
    setRevealingCode(true);
    try {
      const data = await getKioskBackupCode();
      setRevealedCode(data?.code || '（尚未設定）');
    } catch (err) {
      showNotice('error', getKioskErrorMessage(err, '讀取備用密碼失敗'));
    } finally {
      setRevealingCode(false);
    }
  };

  const handleChangeBackupCode = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = newBackupCode.trim();
    if (!/^\d{10}$/.test(clean)) return setBackupCodeErr('必須為 10 碼純數字');
    if (clean.startsWith('09')) return setBackupCodeErr('不能以 09 開頭，以免與電話號碼混淆');
    setBackupCodeErr('');
    setSavingBackupCode(true);
    try {
      await updateKioskBackupCode(clean);
      setNewBackupCode('');
      setRevealedCode(null);
      showNotice('success', '新備用密碼已儲存，等待報到機同步');
      await fetchOverview();
    } catch (err) {
      setBackupCodeErr(getKioskErrorMessage(err, '更換備用密碼失敗'));
    } finally {
      setSavingBackupCode(false);
    }
  };

  const handleChangeSetupPin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = newSetupPin.trim();
    if (!/^\d{6}$/.test(clean)) return setSetupPinErr('設定模式密碼必須為 6 碼數字');
    setSetupPinErr('');
    setSavingSetupPin(true);
    try {
      await updateKioskSetupPin(clean);
      setNewSetupPin('');
      showNotice('success', '設定模式密碼已儲存');
      await fetchOverview();
    } catch (err) {
      setSetupPinErr(getKioskErrorMessage(err, '儲存設定模式密碼失敗'));
    } finally {
      setSavingSetupPin(false);
    }
  };

  return {
    activeTab, setActiveTab, loading, overview,
    logDate, setLogDate, logs, logsLoading, notice,
    rulesForm, setRulesForm, savingRules, handleSaveRules,
    contactForm, setContactForm, savingContact, handleSaveContact,
    newBackupCode, setNewBackupCode, backupCodeErr, setBackupCodeErr,
    savingBackupCode, revealedCode, revealingCode,
    handleToggleRevealCode, handleChangeBackupCode,
    newSetupPin, setNewSetupPin, setupPinErr, setSetupPinErr,
    savingSetupPin, handleChangeSetupPin,
    fetchOverview, fetchLogs,
    ...guide,
    ...slidesOta
  };
}
