import React, { useState, useEffect, useCallback } from 'react';
import {
  Flame,
  Archive,
  History,
  Settings,
  Trash2,
  ChevronDown,
  ChevronUp,
  Search,
  Plus,
  Check,
  AlertTriangle,
  X,
  Image as ImageIcon,
  Star,
  Upload
} from 'lucide-react';
import api from '../../api/axios';
import { useAdminPermissions } from '../../hooks/admin/useAdminPermissions';
import { toTaipeiDateString } from '../../../../shared/time.js';

/**
 * Compress ironing method sample photo on client via Canvas (max edge <= 1000px, JPEG 0.85).
 */
async function compressSampleImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式無法解析'));
      img.onload = () => {
        const maxEdge = 1000;
        let { width, height } = img;
        if (width > maxEdge || height > maxEdge) {
          if (width >= height) {
            height = Math.round((height * maxEdge) / width);
            width = maxEdge;
          } else {
            width = Math.round((width * maxEdge) / height);
            height = maxEdge;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

const STATUS_BADGE = {
  pending: { label: '待處理', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  done: { label: '已燙好', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  picked_up: { label: '已取回', cls: 'bg-gray-100 text-gray-600 border-gray-200' }
};

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function AdminWorkThumb({ work, onOpen }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (work.photo_purged || !work.photo_url) return undefined;
    let active = true;
    let objectUrl = null;
    api
      .get(work.photo_url.replace(/^\/api/, ''), { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setSrc(objectUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [work.photo_url, work.photo_purged]);

  if (work.photo_purged) {
    return (
      <div className="w-16 h-16 rounded-xl bg-gray-100 border border-gray-200 flex items-center justify-center text-[10px] text-gray-500 text-center px-1 shrink-0">
        圖片已清理
      </div>
    );
  }
  if (!work.photo_url) {
    return (
      <div className="w-16 h-16 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] flex items-center justify-center text-[#8C8279] shrink-0">
        <ImageIcon className="w-4 h-4" />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => src && onOpen(src, work)}
      className="w-16 h-16 rounded-xl overflow-hidden border border-[#E8DEC8] shrink-0 bg-[#FAF7F2]"
    >
      {src ? (
        <img src={src} alt="作品縮圖" className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full animate-pulse bg-gray-100" />
      )}
    </button>
  );
}

function CollapsibleSection({ id, title, badgeCount = null, isOpen, onToggle, testId, children }) {
  return (
    <section
      id={id}
      data-testid={testId}
      className="bg-white rounded-2xl border border-[#E8DEC8] overflow-hidden"
    >
      <button
        type="button"
        data-testid={`${testId}-toggle`}
        aria-expanded={isOpen}
        onClick={onToggle}
        className="w-full px-5 py-3.5 bg-[#FAF7F2] flex items-center justify-between gap-3 text-left hover:bg-[#F5EFE6] transition"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-sm text-[#3E332B] truncate">{title}</span>
          {badgeCount !== null && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#8B5B43] text-white leading-none shrink-0">
              {badgeCount}
            </span>
          )}
        </div>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 text-[#6D5D52] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#6D5D52] shrink-0" />
        )}
      </button>
      {isOpen && <div className="p-4 sm:p-5 border-t border-[#E8DEC8]">{children}</div>}
    </section>
  );
}

export default function SelfWorksPage() {
  const { can } = useAdminPermissions();
  const canAccess = can(['reservations', 'seating', 'settings']);
  const canSettings = can('settings');

  const todayStr = toTaipeiDateString(new Date());
  const thirtyDaysAgo = addDaysYmd(todayStr, -30);

  // 5 collapsible sections (only #1 open by default)
  const [openSections, setOpenSections] = useState({
    todayIron: true,
    storage: false,
    history: false,
    methods: false,
    retention: false
  });
  const toggleSection = (key) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const [todayWorks, setTodayWorks] = useState([]);
  const [storageWorks, setStorageWorks] = useState([]);
  const [storageSearch, setStorageSearch] = useState('');

  const [historyWorks, setHistoryWorks] = useState([]);
  const [histStart, setHistStart] = useState(addDaysYmd(todayStr, -7));
  const [histEnd, setHistEnd] = useState(todayStr);
  const [histType, setHistType] = useState('');
  const [histStatus, setHistStatus] = useState('');
  const [histSearch, setHistSearch] = useState('');

  const [methods, setMethods] = useState([]);
  const [newMethodName, setNewMethodName] = useState('');
  const [newMethodPrice, setNewMethodPrice] = useState('0');
  const [newMethodPopular, setNewMethodPopular] = useState(false);
  const [editingMethodId, setEditingMethodId] = useState(null);
  const [editMethodDraft, setEditMethodDraft] = useState(null);
  const [savingMethodEdit, setSavingMethodEdit] = useState(false);
  const [uploadingPhotoMethodId, setUploadingPhotoMethodId] = useState(null);

  const [mediaStats, setMediaStats] = useState({
    iron: { count: 0, total_mb: 0, retention_days: 14 },
    storage: { count: 0, total_mb: 0, retention_days: 30 }
  });
  const [noteSettings, setNoteSettings] = useState({
    show_iron_note: true,
    show_storage_note: true
  });
  const [savingNoteKey, setSavingNoteKey] = useState('');
  const [ironRetentionInput, setIronRetentionInput] = useState('14');
  const [storageRetentionInput, setStorageRetentionInput] = useState('30');
  const [busyPurge, setBusyPurge] = useState(false);

  const [feedback, setFeedback] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [staffNoteDraft, setStaffNoteDraft] = useState({});

  const loadTodayAndStorage = useCallback(async () => {
    if (!canAccess) return;
    try {
      const [todayRes, storageRes] = await Promise.all([
        api.get('/self-works/admin/list', {
          params: { start_date: todayStr, end_date: todayStr, work_type: 'iron' }
        }),
        api.get('/self-works/admin/list', {
          params: {
            start_date: thirtyDaysAgo,
            end_date: todayStr,
            work_type: 'storage',
            q: storageSearch.trim() || undefined
          }
        })
      ]);
      setTodayWorks(Array.isArray(todayRes.data?.works) ? todayRes.data.works : []);
      setStorageWorks(Array.isArray(storageRes.data?.works) ? storageRes.data.works : []);
    } catch (err) {
      console.error('Failed to load self works:', err);
    }
  }, [canAccess, todayStr, thirtyDaysAgo, storageSearch]);

  const loadHistory = useCallback(async () => {
    if (!canAccess) return;
    try {
      const res = await api.get('/self-works/admin/list', {
        params: {
          start_date: histStart || undefined,
          end_date: histEnd || undefined,
          work_type: histType || undefined,
          status: histStatus || undefined,
          q: histSearch.trim() || undefined
        }
      });
      setHistoryWorks(Array.isArray(res.data?.works) ? res.data.works : []);
    } catch (err) {
      console.error('Failed to load self work history:', err);
    }
  }, [canAccess, histStart, histEnd, histType, histStatus, histSearch]);

  const loadMethodsAndMedia = useCallback(async () => {
    if (!canAccess) return;
    try {
      const [mRes, sRes] = await Promise.all([
        api.get('/self-works/admin/iron-methods'),
        api.get('/self-works/admin/media-stats')
      ]);
      setMethods(Array.isArray(mRes.data?.methods) ? mRes.data.methods : []);
      if (sRes.data) {
        setMediaStats(sRes.data);
        setIronRetentionInput(String(sRes.data.iron?.retention_days ?? 14));
        setStorageRetentionInput(String(sRes.data.storage?.retention_days ?? 30));
        if (sRes.data.note_settings) {
          setNoteSettings({
            show_iron_note: sRes.data.note_settings.show_iron_note !== false,
            show_storage_note: sRes.data.note_settings.show_storage_note !== false
          });
        }
      }
    } catch (err) {
      console.error('Failed to load iron methods / media stats:', err);
    }
  }, [canAccess]);

  useEffect(() => {
    loadTodayAndStorage();
    loadMethodsAndMedia();
  }, [loadTodayAndStorage, loadMethodsAndMedia]);

  useEffect(() => {
    if (openSections.history) loadHistory();
  }, [openSections.history, loadHistory]);

  if (!canAccess) {
    return (
      <div className="bg-white rounded-2xl border border-[#E8DEC8] p-8 text-center text-sm text-[#6D5D52]">
        您目前沒有權限存取作品燙法與存版管理。
      </div>
    );
  }

  const handleUpdateStatus = async (work, status) => {
    setFeedback(null);
    try {
      await api.patch(`/self-works/admin/${work.id}/status`, {
        status,
        staff_note: staffNoteDraft[work.id] !== undefined ? staffNoteDraft[work.id] : work.staff_note || ''
      });
      await Promise.all([loadTodayAndStorage(), openSections.history ? loadHistory() : Promise.resolve()]);
      window.dispatchEvent(new Event('admin-data-updated'));
      setFeedback({ type: 'success', text: `已更新作品 #${work.id} 狀態` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '更新狀態失敗' });
    }
  };

  const handleCreateMethod = async (e) => {
    e.preventDefault();
    if (!canSettings) return;
    setFeedback(null);
    try {
      await api.post('/self-works/admin/iron-methods', {
        name: newMethodName.trim(),
        extra_price: Number(newMethodPrice) || 0,
        is_popular: newMethodPopular
      });
      setNewMethodName('');
      setNewMethodPrice('0');
      setNewMethodPopular(false);
      await loadMethodsAndMedia();
      setFeedback({ type: 'success', text: '已新增燙法選項' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '新增燙法失敗' });
    }
  };

  const handleStartEditMethod = (m) => {
    if (!canSettings) return;
    setFeedback(null);
    setEditingMethodId(m.id);
    setEditMethodDraft({
      name: m.name ?? '',
      extra_price: String(m.extra_price ?? 0),
      sort_order: String(m.sort_order ?? 0),
      is_popular: Boolean(m.is_popular)
    });
  };

  const handleCancelEditMethod = () => {
    setEditingMethodId(null);
    setEditMethodDraft(null);
  };

  const handleSaveEditMethod = async (e, methodId) => {
    e.preventDefault();
    if (!canSettings || !editMethodDraft || savingMethodEdit) return;
    const name = String(editMethodDraft.name || '').trim();
    if (!name || name.length > 20) {
      setFeedback({ type: 'error', text: '燙法名稱必須為 1 至 20 字' });
      return;
    }
    const priceRaw = String(editMethodDraft.extra_price ?? '').trim();
    const extraPrice = Number(priceRaw);
    if (priceRaw === '' || !Number.isInteger(extraPrice) || extraPrice < 0 || extraPrice > 500) {
      setFeedback({ type: 'error', text: '加價金額必須為 0 至 500 的整數' });
      return;
    }
    const sortRaw = String(editMethodDraft.sort_order ?? '').trim();
    const sortOrder = Number(sortRaw);
    if (sortRaw === '' || !Number.isInteger(sortOrder)) {
      setFeedback({ type: 'error', text: '排序必須為整數' });
      return;
    }
    setSavingMethodEdit(true);
    setFeedback(null);
    try {
      await api.put(`/self-works/admin/iron-methods/${methodId}`, {
        name,
        extra_price: extraPrice,
        sort_order: sortOrder,
        is_popular: Boolean(editMethodDraft.is_popular)
      });
      setEditingMethodId(null);
      setEditMethodDraft(null);
      await loadMethodsAndMedia();
      setFeedback({ type: 'success', text: `已更新燙法「${name}」` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '更新燙法失敗' });
    } finally {
      setSavingMethodEdit(false);
    }
  };

  const handleToggleMethodActive = async (m) => {
    if (!canSettings) return;
    try {
      await api.put(`/self-works/admin/iron-methods/${m.id}`, { is_active: !m.is_active });
      await loadMethodsAndMedia();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '更新燙法失敗' });
    }
  };

  const handleDeleteMethod = async (m) => {
    if (!canSettings) return;
    try {
      await api.delete(`/self-works/admin/iron-methods/${m.id}`);
      await loadMethodsAndMedia();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '刪除燙法失敗' });
    }
  };

  const handleUploadMethodPhoto = async (m, file) => {
    if (!canSettings || !file) return;
    setUploadingPhotoMethodId(m.id);
    setFeedback(null);
    try {
      const dataUrl = await compressSampleImageToDataUrl(file);
      await api.put(`/self-works/admin/iron-methods/${m.id}/photo`, { photo_data_url: dataUrl });
      await loadMethodsAndMedia();
      setFeedback({ type: 'success', text: `已更新「${m.name}」檯面樣本圖` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || err.message || '上傳樣本圖失敗' });
    } finally {
      setUploadingPhotoMethodId(null);
    }
  };

  const handleDeleteMethodPhoto = async (m) => {
    if (!canSettings) return;
    setUploadingPhotoMethodId(m.id);
    setFeedback(null);
    try {
      await api.delete(`/self-works/admin/iron-methods/${m.id}/photo`);
      await loadMethodsAndMedia();
      setFeedback({ type: 'success', text: `已移除「${m.name}」樣本圖` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '移除樣本圖失敗' });
    } finally {
      setUploadingPhotoMethodId(null);
    }
  };

  const handleToggleNoteSetting = async (fieldKey, nextVal) => {
    if (!canSettings || savingNoteKey) return;
    const stateKey = fieldKey === 'self_work_show_iron_note' ? 'show_iron_note' : 'show_storage_note';
    const prevVal = noteSettings[stateKey] !== false;
    const targetVal = Boolean(nextVal);
    setNoteSettings((prev) => ({ ...prev, [stateKey]: targetVal }));
    setSavingNoteKey(fieldKey);
    setFeedback(null);
    try {
      await api.put('/daily-settings/global', { [fieldKey]: targetVal });
      setFeedback({ type: 'success', text: '顧客上傳頁欄位顯示設定已儲存' });
    } catch (err) {
      setNoteSettings((prev) => ({ ...prev, [stateKey]: prevVal }));
      setFeedback({ type: 'error', text: err.response?.data?.error || '儲存欄位顯示設定失敗' });
    } finally {
      setSavingNoteKey('');
    }
  };

  const handleSaveRetention = async () => {
    if (!canSettings) return;
    setFeedback(null);
    const ironDays = Number(ironRetentionInput);
    const storageDays = Number(storageRetentionInput);
    if (
      !Number.isInteger(ironDays) || ironDays < 1 || ironDays > 365 ||
      !Number.isInteger(storageDays) || storageDays < 1 || storageDays > 365
    ) {
      setFeedback({ type: 'error', text: '保存天數必須為 1 至 365 的整數' });
      return;
    }
    try {
      await api.put('/daily-settings/global', {
        self_work_iron_retention_days: ironDays,
        self_work_storage_retention_days: storageDays
      });
      await loadMethodsAndMedia();
      setFeedback({ type: 'success', text: '圖片保存天數設定已儲存' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '儲存保存天數失敗' });
    }
  };

  const handlePurgePhotos = async () => {
    if (!canSettings) return;
    setBusyPurge(true);
    setFeedback(null);
    try {
      const res = await api.post('/self-works/admin/media/purge');
      const count = res.data?.purged_count || 0;
      await loadMethodsAndMedia();
      await loadTodayAndStorage();
      setFeedback({
        type: 'success',
        text: count > 0
          ? `已清理 ${count} 張逾期作品圖片，文字紀錄已完整保留。`
          : '目前沒有需要清理的逾期作品圖片。'
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || '清理圖片失敗' });
    } finally {
      setBusyPurge(false);
    }
  };

  const renderWorkCard = (w) => {
    const badge = STATUS_BADGE[w.status] || { label: w.status, cls: 'bg-gray-100 text-gray-700 border-gray-200' };
    return (
      <div
        key={w.id}
        data-testid={`admin-self-work-${w.id}`}
        className="flex flex-col sm:flex-row sm:items-start gap-3 p-3.5 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8]"
      >
        <AdminWorkThumb work={w} onOpen={(src, item) => setLightbox({ src, work: item })} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-[#3E332B]">{w.customer_name}</span>
            <span className="text-xs font-mono text-[#6D5D52]">{w.customer_phone}</span>
            {w.assigned_seats_snapshot?.length > 0 && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#E8DEC8] text-[#8B5B43] font-bold">
                {w.assigned_seats_snapshot.join('、')}
              </span>
            )}
            <span className={`text-[11px] px-2 py-0.5 rounded-full border font-bold ${badge.cls}`}>
              {badge.label}
            </span>
          </div>
          <div className="text-xs text-[#3E332B] flex items-center gap-1.5 flex-wrap">
            {w.work_type === 'iron' ? (
              <>
                <Flame className="w-3.5 h-3.5 text-[#8B5B43]" />
                <span className="font-bold">{w.iron_method_name_snapshot || '燙豆'}</span>
                {w.iron_extra_price_snapshot > 0 && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                    +NT${w.iron_extra_price_snapshot}
                  </span>
                )}
              </>
            ) : (
              <>
                <Archive className="w-3.5 h-3.5 text-[#085E2B]" />
                <span className="font-bold">未完成存版</span>
              </>
            )}
            <span className="text-[11px] text-gray-500">· {w.session_date}</span>
          </div>
          {w.note && <div className="text-xs text-[#6D5D52] break-words">顧客備註：{w.note}</div>}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
            <input
              type="text"
              placeholder="店員備註（選填）"
              value={staffNoteDraft[w.id] !== undefined ? staffNoteDraft[w.id] : w.staff_note || ''}
              onChange={(e) => setStaffNoteDraft((prev) => ({ ...prev, [w.id]: e.target.value }))}
              className="flex-1 min-w-0 px-2.5 py-1 bg-white border border-[#E8DEC8] rounded-lg text-xs"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              {w.status !== 'done' && (
                <button
                  type="button"
                  data-testid={`admin-work-mark-done-${w.id}`}
                  onClick={() => handleUpdateStatus(w, 'done')}
                  className="px-2.5 py-1 rounded-lg bg-[#085E2B] text-white text-xs font-bold"
                >
                  已燙好
                </button>
              )}
              {w.status !== 'picked_up' && (
                <button
                  type="button"
                  data-testid={`admin-work-mark-picked-${w.id}`}
                  onClick={() => handleUpdateStatus(w, 'picked_up')}
                  className="px-2.5 py-1 rounded-lg bg-[#8B5B43] text-white text-xs font-bold"
                >
                  已取回
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const pendingTodayCount = todayWorks.filter((w) => w.status === 'pending').length;
  const pendingStorageCount = storageWorks.filter((w) => w.status !== 'picked_up').length;

  return (
    <div className="max-w-6xl mx-auto space-y-4 min-w-0">
      <div>
        <h1 className="text-xl font-bold text-[#3E332B]">作品燙法與存版管理</h1>
        <p className="text-xs text-[#6D5D52] mt-0.5">
          集中處理「燙豆區」作品燙法、未完成作品存版、燙法選項與分開保存天數清理。
        </p>
      </div>

      {feedback && (
        <div
          data-testid="admin-self-works-feedback"
          className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {feedback.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : <Check className="w-4 h-4" />}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="關閉訊息">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ① Today Iron Works (default open) */}
      <CollapsibleSection
        id="sec-today-iron"
        title="① 今日作品・燙法清單"
        badgeCount={pendingTodayCount}
        isOpen={openSections.todayIron}
        onToggle={() => toggleSection('todayIron')}
        testId="sec-today-iron"
      >
        {todayWorks.length === 0 ? (
          <div className="text-xs text-gray-400 text-center py-6">今日尚無上傳的作品</div>
        ) : (
          <div className="space-y-3">{todayWorks.map(renderWorkCard)}</div>
        )}
      </CollapsibleSection>

      {/* ② Storage Works (default collapsed) */}
      <CollapsibleSection
        id="sec-storage"
        title="② 未完成作品・存版清單（近 30 天）"
        badgeCount={pendingStorageCount}
        isOpen={openSections.storage}
        onToggle={() => toggleSection('storage')}
        testId="sec-storage"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={storageSearch}
              onChange={(e) => setStorageSearch(e.target.value)}
              placeholder="搜尋姓名、手機或座位..."
              className="w-full sm:w-72 pl-8 pr-3 py-1.5 text-xs border border-[#E8DEC8] rounded-lg"
            />
          </div>
          {storageWorks.length === 0 ? (
            <div className="text-xs text-gray-400 text-center py-6">近 30 天尚無存版紀錄</div>
          ) : (
            <div className="space-y-3">{storageWorks.map(renderWorkCard)}</div>
          )}
        </div>
      </CollapsibleSection>

      {/* ③ History query (default collapsed) */}
      <CollapsibleSection
        id="sec-history"
        title="③ 歷史作品查詢"
        badgeCount={null}
        isOpen={openSections.history}
        onToggle={() => toggleSection('history')}
        testId="sec-history"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <input type="date" value={histStart} onChange={(e) => setHistStart(e.target.value)} className="px-2.5 py-1.5 text-xs border border-[#E8DEC8] rounded-lg" />
            <input type="date" value={histEnd} onChange={(e) => setHistEnd(e.target.value)} className="px-2.5 py-1.5 text-xs border border-[#E8DEC8] rounded-lg" />
            <select value={histType} onChange={(e) => setHistType(e.target.value)} className="px-2.5 py-1.5 text-xs border border-[#E8DEC8] rounded-lg">
              <option value="">全部類型</option>
              <option value="iron">完成燙豆</option>
              <option value="storage">未完成存版</option>
            </select>
            <select value={histStatus} onChange={(e) => setHistStatus(e.target.value)} className="px-2.5 py-1.5 text-xs border border-[#E8DEC8] rounded-lg">
              <option value="">全部狀態</option>
              <option value="pending">待處理</option>
              <option value="done">已燙好</option>
              <option value="picked_up">已取回</option>
            </select>
            <input type="text" value={histSearch} onChange={(e) => setHistSearch(e.target.value)} placeholder="姓名／手機／座位" className="col-span-2 md:col-span-1 px-2.5 py-1.5 text-xs border border-[#E8DEC8] rounded-lg" />
          </div>
          {historyWorks.length === 0 ? (
            <div className="text-xs text-gray-400 text-center py-6">找不到符合條件的歷史作品</div>
          ) : (
            <div className="space-y-3">{historyWorks.map(renderWorkCard)}</div>
          )}
        </div>
      </CollapsibleSection>

      {/* ④ Ironing methods management (default collapsed, settings only) */}
      <CollapsibleSection
        id="sec-methods"
        title="④ 燙法選項管理"
        badgeCount={methods.length}
        isOpen={openSections.methods}
        onToggle={() => toggleSection('methods')}
        testId="sec-methods"
      >
        <div className="space-y-4">
          <div className="bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-[#3E332B]">顧客上傳頁欄位顯示設定</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className={`flex items-center gap-2.5 text-xs text-[#3E332B] min-w-0 ${canSettings ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
                <input
                  type="checkbox"
                  data-testid="toggle-self-work-show-iron-note"
                  checked={noteSettings.show_iron_note !== false}
                  disabled={!canSettings || Boolean(savingNoteKey)}
                  onChange={(e) => handleToggleNoteSetting('self_work_show_iron_note', e.target.checked)}
                  className="rounded border-gray-300 shrink-0"
                />
                <span className="font-bold">「上傳作品・選燙法」顯示顧客備註欄</span>
              </label>
              <label className={`flex items-center gap-2.5 text-xs text-[#3E332B] min-w-0 ${canSettings ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
                <input
                  type="checkbox"
                  data-testid="toggle-self-work-show-storage-note"
                  checked={noteSettings.show_storage_note !== false}
                  disabled={!canSettings || Boolean(savingNoteKey)}
                  onChange={(e) => handleToggleNoteSetting('self_work_show_storage_note', e.target.checked)}
                  className="rounded border-gray-300 shrink-0"
                />
                <span className="font-bold">「未完成存版」顯示存版說明欄</span>
              </label>
            </div>
          </div>

          {!canSettings && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-bold">
              僅「系統全域設定」權限可新增、修改或刪除燙法選項。
            </div>
          )}
          <div className="divide-y divide-gray-100 border border-[#E8DEC8] rounded-xl overflow-hidden">
            {methods.map((m) => {
              const isEditing = canSettings && editingMethodId === m.id && editMethodDraft;
              if (isEditing) {
                return (
                  <div
                    key={m.id}
                    data-testid={`iron-method-row-${m.id}`}
                    className="px-3.5 py-3 bg-[#FAF7F2]"
                  >
                    <form onSubmit={(e) => handleSaveEditMethod(e, m.id)} className="space-y-2.5">
                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                        <div className="col-span-2 sm:col-span-5 min-w-0">
                          <label className="block text-[11px] font-bold text-[#6D5D52] mb-1">燙法名稱</label>
                          <input
                            type="text"
                            required
                            maxLength={20}
                            data-testid={`edit-iron-method-name-${m.id}`}
                            value={editMethodDraft.name}
                            onChange={(e) => setEditMethodDraft((prev) => ({ ...prev, name: e.target.value }))}
                            className="w-full min-w-0 px-2.5 py-1.5 text-xs bg-white border border-[#E8DEC8] rounded-lg"
                          />
                        </div>
                        <div className="col-span-1 sm:col-span-3 min-w-0">
                          <label className="block text-[11px] font-bold text-[#6D5D52] mb-1">加價（0 免費）</label>
                          <input
                            type="number"
                            required
                            min={0}
                            max={500}
                            step={1}
                            data-testid={`edit-iron-method-price-${m.id}`}
                            value={editMethodDraft.extra_price}
                            onChange={(e) => setEditMethodDraft((prev) => ({ ...prev, extra_price: e.target.value }))}
                            className="w-full min-w-0 px-2.5 py-1.5 text-xs bg-white border border-[#E8DEC8] rounded-lg font-mono"
                          />
                        </div>
                        <div className="col-span-1 sm:col-span-2 min-w-0">
                          <label className="block text-[11px] font-bold text-[#6D5D52] mb-1">排序</label>
                          <input
                            type="number"
                            required
                            step={1}
                            data-testid={`edit-iron-method-sort-${m.id}`}
                            value={editMethodDraft.sort_order}
                            onChange={(e) => setEditMethodDraft((prev) => ({ ...prev, sort_order: e.target.value }))}
                            className="w-full min-w-0 px-2.5 py-1.5 text-xs bg-white border border-[#E8DEC8] rounded-lg font-mono"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-2 flex items-center sm:pb-1.5">
                          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#3E332B] cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid={`edit-iron-method-popular-${m.id}`}
                              checked={Boolean(editMethodDraft.is_popular)}
                              onChange={(e) => setEditMethodDraft((prev) => ({ ...prev, is_popular: e.target.checked }))}
                            />
                            熱門
                          </label>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          data-testid={`cancel-iron-method-${m.id}`}
                          disabled={savingMethodEdit}
                          onClick={handleCancelEditMethod}
                          className="px-3 py-1.5 rounded-lg border border-[#E8DEC8] bg-white text-xs font-bold text-[#3E332B] disabled:opacity-50"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          data-testid={`save-iron-method-${m.id}`}
                          disabled={savingMethodEdit}
                          className="px-3 py-1.5 rounded-lg bg-[#8B5B43] text-white text-xs font-bold disabled:opacity-50"
                        >
                          {savingMethodEdit ? '儲存中...' : '儲存'}
                        </button>
                      </div>
                    </form>
                  </div>
                );
              }
              return (
                <div
                  key={m.id}
                  data-testid={`iron-method-row-${m.id}`}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-3.5 py-2.5 bg-white"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {m.sample_photo_url ? (
                      <button
                        type="button"
                        data-testid={`iron-method-thumb-${m.id}`}
                        onClick={() => setLightbox({ src: m.sample_photo_url, title: `${m.name} · 檯面樣本圖` })}
                        className="w-12 h-12 rounded-xl overflow-hidden border border-[#E8DEC8] bg-[#FAF7F2] shrink-0"
                        title="點圖放大預覽"
                      >
                        <img src={m.sample_photo_url} alt={`${m.name} 樣本圖`} className="w-full h-full object-cover" />
                      </button>
                    ) : (
                      <div
                        data-testid={`iron-method-thumb-empty-${m.id}`}
                        className="w-12 h-12 rounded-xl border border-[#E8DEC8] bg-[#FAF7F2] flex items-center justify-center text-[#8C8279] shrink-0"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <span className="text-xs font-bold text-[#3E332B]">{m.name}</span>
                      {m.extra_price > 0 ? (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                          +NT${m.extra_price}
                        </span>
                      ) : (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                          免費
                        </span>
                      )}
                      {m.is_popular && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                          <Star className="w-2.5 h-2.5" />
                          熱門
                        </span>
                      )}
                      {!m.is_active && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">已停用</span>
                      )}
                    </div>
                  </div>
                  {canSettings && (
                    <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                      <label className="px-2.5 py-1 rounded-lg border border-[#E8DEC8] bg-[#FAF7F2] hover:bg-[#F5EFE6] text-xs font-bold text-[#8B5B43] inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>
                          {uploadingPhotoMethodId === m.id
                            ? '處理中...'
                            : m.sample_photo_url
                              ? '換樣本圖'
                              : '上傳樣本圖'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          data-testid={`iron-method-photo-input-${m.id}`}
                          disabled={uploadingPhotoMethodId === m.id}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) handleUploadMethodPhoto(m, f);
                          }}
                          className="sr-only"
                        />
                      </label>
                      {m.sample_photo_url && (
                        <button
                          type="button"
                          data-testid={`delete-iron-method-photo-${m.id}`}
                          disabled={uploadingPhotoMethodId === m.id}
                          onClick={() => handleDeleteMethodPhoto(m)}
                          className="px-2 py-1 rounded-lg border border-red-200 text-red-700 text-xs font-bold disabled:opacity-50"
                        >
                          移除圖
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`edit-iron-method-${m.id}`}
                        onClick={() => handleStartEditMethod(m)}
                        className="px-2.5 py-1 rounded-lg border border-[#E8DEC8] bg-[#FAF7F2] text-xs font-bold text-[#3E332B] hover:bg-[#F5EFE6]"
                      >
                        編輯
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleMethodActive(m)}
                        className="px-2.5 py-1 rounded-lg border border-[#E8DEC8] text-xs font-bold text-[#3E332B]"
                      >
                        {m.is_active ? '停用' : '啟用'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMethod(m)}
                        className="px-2 py-1 rounded-lg border border-red-200 text-red-700 text-xs font-bold"
                      >
                        刪除
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {canSettings && (
            <form onSubmit={handleCreateMethod} className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                required
                data-testid="new-iron-method-name"
                value={newMethodName}
                onChange={(e) => setNewMethodName(e.target.value)}
                placeholder="新燙法名稱"
                className="flex-1 min-w-0 px-3 py-2 text-xs border border-[#E8DEC8] rounded-lg"
              />
              <input
                type="number"
                min={0}
                max={500}
                value={newMethodPrice}
                onChange={(e) => setNewMethodPrice(e.target.value)}
                placeholder="加價"
                className="w-24 px-3 py-2 text-xs border border-[#E8DEC8] rounded-lg font-mono"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-[#3E332B] px-2">
                <input
                  type="checkbox"
                  checked={newMethodPopular}
                  onChange={(e) => setNewMethodPopular(e.target.checked)}
                />
                熱門
              </label>
              <button
                type="submit"
                data-testid="add-iron-method-btn"
                className="px-4 py-2 rounded-lg bg-[#8B5B43] text-white text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                新增
              </button>
            </form>
          )}
        </div>
      </CollapsibleSection>

      {/* ⑤ Split photo retention days & manual purge (default collapsed, settings only) */}
      <CollapsibleSection
        id="sec-retention"
        title="⑤ 圖片保存天數與空間清理"
        badgeCount={null}
        isOpen={openSections.retention}
        onToggle={() => toggleSection('retention')}
        testId="sec-retention"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] space-y-2">
              <div className="text-xs font-bold text-[#3E332B]">已完成作品（燙豆區）</div>
              <div className="text-[11px] text-[#6D5D52]">
                目前 {mediaStats.iron?.count || 0} 張 · {mediaStats.iron?.total_mb || 0} MB
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-[#6D5D52]">保存天數</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  disabled={!canSettings}
                  data-testid="iron-retention-days-input"
                  value={ironRetentionInput}
                  onChange={(e) => setIronRetentionInput(e.target.value)}
                  className="w-20 px-2.5 py-1 bg-white border border-[#E8DEC8] rounded-lg text-xs font-mono font-bold"
                />
                <span className="text-xs text-[#6D5D52]">天</span>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] space-y-2">
              <div className="text-xs font-bold text-[#3E332B]">未完成作品・存版</div>
              <div className="text-[11px] text-[#6D5D52]">
                目前 {mediaStats.storage?.count || 0} 張 · {mediaStats.storage?.total_mb || 0} MB
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-[#6D5D52]">保存天數</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  disabled={!canSettings}
                  data-testid="storage-retention-days-input"
                  value={storageRetentionInput}
                  onChange={(e) => setStorageRetentionInput(e.target.value)}
                  className="w-20 px-2.5 py-1 bg-white border border-[#E8DEC8] rounded-lg text-xs font-mono font-bold"
                />
                <span className="text-xs text-[#6D5D52]">天</span>
              </div>
            </div>
          </div>

          {canSettings && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                data-testid="save-retention-btn"
                onClick={handleSaveRetention}
                className="px-4 py-2 rounded-xl bg-[#8B5B43] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Settings className="w-3.5 h-3.5" />
                儲存保存天數
              </button>
              <button
                type="button"
                data-testid="purge-work-photos-btn"
                disabled={busyPurge}
                onClick={handlePurgePhotos}
                className="px-4 py-2 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {busyPurge ? '清理中...' : '立即清理逾期圖片'}
              </button>
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full p-3 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#3E332B] px-1">
              <span>{lightbox.title || `${lightbox.work?.customer_name} · ${lightbox.work?.iron_method_name_snapshot || '存版'}`}</span>
              <button type="button" onClick={() => setLightbox(null)} aria-label="關閉預覽">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={lightbox.src} alt="作品原圖" className="w-full max-h-[75vh] object-contain rounded-xl bg-[#FAF7F2]" />
          </div>
        </div>
      )}
    </div>
  );
}
