import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Tag, Plus, Pencil, Trash2, StopCircle, Copy, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, X } from 'lucide-react';
import api from '../../api/axios';
import ConfirmPanel from './ConfirmPanel';

const SCOPE_LABELS = {
  all: '全部營業日',
  weekday: '僅一般平日',
  holiday: '僅一般假日',
  self: '僅半自助日'
};

const STATUS_BADGE = {
  active: { label: '進行中', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  upcoming: { label: '即將開始', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  ended: { label: '已結束', cls: 'bg-gray-100 text-gray-600 border-gray-200' },
  inactive: { label: '已停用', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
};

const WEEKDAY_ITEMS = [
  { dow: 0, label: '日' },
  { dow: 1, label: '一' },
  { dow: 2, label: '二' },
  { dow: 3, label: '三' },
  { dow: 4, label: '四' },
  { dow: 5, label: '五' },
  { dow: 6, label: '六' }
];

function taipeiTodayYmd() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function emptyForm() {
  const today = taipeiTodayYmd();
  return {
    name: '',
    start_date: today,
    end_date: today,
    day_scope: 'all',
    days_of_week: [],
    hourly_price: '',
    unlimited_price: '',
    allow_unlimited: '',
    priority: '0',
    show_in_price_info: false
  };
}

function formatWeekdays(days = []) {
  if (!Array.isArray(days) || days.length === 0) return '全週適用';
  const labels = WEEKDAY_ITEMS.filter((w) => days.includes(w.dow)).map((w) => w.label);
  return labels.length > 0 ? `限週${labels.join('、')}` : '全週適用';
}

export default function PricePeriodsPanel({ onToast, onPeriodsChanged }) {
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState('current'); // 'current' | 'ended' | 'all'

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [impact, setImpact] = useState(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [syncUnpaid, setSyncUnpaid] = useState(false);
  const [showEligibleList, setShowEligibleList] = useState(false);
  const previewSeqRef = useRef(0);

  const [confirmAction, setConfirmAction] = useState(null); // { type: 'end-early' | 'delete', period }
  const [actionBusy, setActionBusy] = useState(false);

  const fetchPeriods = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/daily-settings/price-periods');
      setPeriods(Array.isArray(res.data?.periods) ? res.data.periods : []);
    } catch (err) {
      console.error('Error fetching price periods:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPeriods();
  }, [fetchPeriods]);

  const buildPayloadFromForm = (f) => {
    const parseOptPrice = (v) => {
      if (v === '' || v === null || v === undefined) return null;
      return Number(v);
    };
    let allowUnlimitedVal = null;
    if (f.allow_unlimited === 'true') allowUnlimitedVal = true;
    else if (f.allow_unlimited === 'false') allowUnlimitedVal = false;

    return {
      name: String(f.name || '').trim(),
      start_date: f.start_date,
      end_date: f.end_date,
      day_scope: f.day_scope || 'all',
      days_of_week: Array.isArray(f.days_of_week) ? f.days_of_week : [],
      hourly_price: parseOptPrice(f.hourly_price),
      unlimited_price: parseOptPrice(f.unlimited_price),
      allow_unlimited: allowUnlimitedVal,
      priority: f.priority === '' || f.priority === null ? 0 : Number(f.priority),
      show_in_price_info: Boolean(f.show_in_price_info)
    };
  };

  useEffect(() => {
    if (!modalOpen) return;
    const payload = buildPayloadFromForm(form);
    const hasPriceOrLimit =
      payload.hourly_price !== null ||
      payload.unlimited_price !== null ||
      payload.allow_unlimited !== null;
    if (
      !payload.name ||
      !payload.start_date ||
      !payload.end_date ||
      payload.end_date < payload.start_date ||
      !hasPriceOrLimit
    ) {
      setImpact(null);
      setSyncUnpaid(false);
      return;
    }

    const seq = ++previewSeqRef.current;
    const timer = setTimeout(async () => {
      setImpactLoading(true);
      try {
        const res = await api.post('/daily-settings/price-periods/preview-impact', {
          ...payload,
          ...(editingPeriod ? { exclude_id: editingPeriod.id } : {})
        });
        if (previewSeqRef.current !== seq) return;
        const data = res.data || null;
        setImpact(data);
        if (!data?.eligible_bookings?.length) {
          setSyncUnpaid(false);
        }
      } catch (err) {
        if (previewSeqRef.current !== seq) return;
        setImpact(null);
        setSyncUnpaid(false);
      } finally {
        if (previewSeqRef.current === seq) {
          setImpactLoading(false);
        }
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [modalOpen, form, editingPeriod]);

  const openCreateModal = () => {
    setEditingPeriod(null);
    setForm(emptyForm());
    setFormError('');
    setImpact(null);
    setSyncUnpaid(false);
    setShowEligibleList(false);
    setModalOpen(true);
  };

  const openEditModal = (period) => {
    setEditingPeriod(period);
    setForm({
      name: period.name || '',
      start_date: period.start_date,
      end_date: period.end_date,
      day_scope: period.day_scope || 'all',
      days_of_week: Array.isArray(period.days_of_week) ? [...period.days_of_week] : [],
      hourly_price: period.hourly_price !== null && period.hourly_price !== undefined ? String(period.hourly_price) : '',
      unlimited_price: period.unlimited_price !== null && period.unlimited_price !== undefined ? String(period.unlimited_price) : '',
      allow_unlimited: period.allow_unlimited === true ? 'true' : period.allow_unlimited === false ? 'false' : '',
      priority: String(period.priority ?? 0),
      show_in_price_info: period.show_in_price_info === true
    });
    setFormError('');
    setImpact(null);
    setSyncUnpaid(false);
    setShowEligibleList(false);
    setModalOpen(true);
  };

  const openCloneModal = (period) => {
    const today = taipeiTodayYmd();
    const clonedName = `${period.name}（複製）`.slice(0, 30);
    setEditingPeriod(null);
    setForm({
      name: clonedName,
      start_date: period.start_date >= today ? period.start_date : today,
      end_date: period.end_date >= today ? period.end_date : today,
      day_scope: period.day_scope || 'all',
      days_of_week: Array.isArray(period.days_of_week) ? [...period.days_of_week] : [],
      hourly_price: period.hourly_price !== null && period.hourly_price !== undefined ? String(period.hourly_price) : '',
      unlimited_price: period.unlimited_price !== null && period.unlimited_price !== undefined ? String(period.unlimited_price) : '',
      allow_unlimited: period.allow_unlimited === true ? 'true' : period.allow_unlimited === false ? 'false' : '',
      priority: String(period.priority ?? 0),
      show_in_price_info: false
    });
    setFormError('');
    setImpact(null);
    setSyncUnpaid(false);
    setShowEligibleList(false);
    setModalOpen(true);
  };

  const toggleDow = (dow) => {
    setForm((prev) => {
      const exists = prev.days_of_week.includes(dow);
      const next = exists
        ? prev.days_of_week.filter((d) => d !== dow)
        : [...prev.days_of_week, dow].sort((a, b) => a - b);
      return { ...prev, days_of_week: next };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const payload = buildPayloadFromForm(form);
    if (!payload.name || payload.name.length > 30) {
      setFormError('請填寫 1–30 字的檔期名稱');
      return;
    }
    if (
      payload.hourly_price === null &&
      payload.unlimited_price === null &&
      payload.allow_unlimited === null
    ) {
      setFormError('每小時價格、不限時價格與是否開放不限時至少須設定一項');
      return;
    }

    setSubmitting(true);
    try {
      const requestBody = {
        ...payload,
        sync_unpaid_lower_bookings: Boolean(syncUnpaid && impact?.eligible_bookings?.length > 0)
      };
      let res;
      if (editingPeriod) {
        res = await api.put(`/daily-settings/price-periods/${editingPeriod.id}`, requestBody);
      } else {
        res = await api.post('/daily-settings/price-periods', requestBody);
      }
      const syncedCount = res.data?.synced_count || 0;
      const baseMsg = editingPeriod ? `已更新促銷檔期「${payload.name}」` : `已新增促銷檔期「${payload.name}」`;
      onToast?.(syncedCount > 0 ? `${baseMsg}，並同步調降 ${syncedCount} 筆一般日未付款預約` : baseMsg);
      setModalOpen(false);
      await fetchPeriods();
      onPeriodsChanged?.();
    } catch (err) {
      setFormError(err.response?.data?.error || '儲存促銷檔期失敗');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    try {
      const { type, period } = confirmAction;
      if (type === 'end-early') {
        await api.post(`/daily-settings/price-periods/${period.id}/end-early`);
        onToast?.(`已提前結束「${period.name}」`);
      } else if (type === 'delete') {
        await api.delete(`/daily-settings/price-periods/${period.id}`);
        onToast?.(`已刪除「${period.name}」`);
      }
      setConfirmAction(null);
      await fetchPeriods();
      onPeriodsChanged?.();
    } catch (err) {
      onToast?.(err.response?.data?.error || '操作失敗');
    } finally {
      setActionBusy(false);
    }
  };

  const filteredPeriods = periods.filter((p) => {
    if (filterTab === 'current') return p.status === 'active' || p.status === 'upcoming';
    if (filterTab === 'ended') return p.status === 'ended' || p.status === 'inactive';
    return true;
  });

  const isEditingActive = editingPeriod?.status === 'active';

  return (
    <div
      data-testid="price-periods-panel"
      className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 space-y-5 mt-8"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-100">
        <div>
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Tag className="w-5 h-5 text-violet-700" />
            期間特價／促銷檔期
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            設定聖誕、連假或指定星期促銷價，顧客端會直接顯示檔期名稱。費率優先序：單日覆蓋 &gt; 促銷檔期 &gt; 全店預設。
          </p>
        </div>

        <button
          type="button"
          data-testid="price-periods-add-btn"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-sg-brown hover:bg-sg-brown-hover text-white text-sm font-bold shadow-sm transition-all shrink-0"
        >
          <Plus className="w-4 h-4" />
          新增促銷檔期
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-2 flex-wrap">
        {[
          { id: 'current', label: '進行中與即將開始' },
          { id: 'ended', label: '已結束／已停用' },
          { id: 'all', label: '全部' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`price-periods-tab-${tab.id}`}
            onClick={() => setFilterTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              filterTab === tab.id
                ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                : 'bg-[#FAF7F2] text-gray-700 border-[#E8DEC8] hover:bg-[#F2ECE4]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div className="py-8 text-center text-sm text-gray-400">載入促銷檔期中...</div>
      ) : filteredPeriods.length === 0 ? (
        <div
          data-testid="price-periods-empty"
          className="rounded-xl border border-dashed border-gray-200 bg-gray-50/70 py-8 px-4 text-center text-sm text-gray-500"
        >
          目前沒有符合條件的促銷檔期，可點擊右上角「新增促銷檔期」建立。
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredPeriods.map((p) => {
            const badge = STATUS_BADGE[p.status] || STATUS_BADGE.active;
            const canEdit = p.status === 'active' || p.status === 'upcoming';
            const canEndEarly = p.status === 'active' || p.status === 'upcoming';
            const canDelete = p.status === 'upcoming' || p.status === 'inactive';

            return (
              <div
                key={p.id}
                data-testid={`price-period-card-${p.id}`}
                className="rounded-2xl border border-gray-200 bg-[#FAF7F2]/50 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {p.show_in_price_info === true && (
                        <span
                          data-testid={`pp-public-badge-${p.id}`}
                          className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-violet-100 text-violet-800 border border-violet-200"
                        >
                          價格說明已公開
                        </span>
                      )}
                      <h3 className="text-base font-bold text-gray-900">{p.name}</h3>
                    </div>
                    <span className="text-[11px] font-bold text-violet-800 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded-full shrink-0">
                      優先序 {p.priority}
                    </span>
                  </div>

                  <div className="text-xs text-gray-700 font-medium flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono font-bold text-gray-900">
                      {p.start_date} ～ {p.end_date}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-gray-200 text-gray-700">
                      {SCOPE_LABELS[p.day_scope] || p.day_scope}
                    </span>
                    <span>{formatWeekdays(p.days_of_week)}</span>
                    {typeof p.applied_days_count === 'number' && (
                      <span className="text-gray-500">約 {p.applied_days_count} 天</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    {p.hourly_price !== null && p.hourly_price !== undefined && (
                      <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E8DEC8] font-bold text-[#3E332B]">
                        每小時 NT$ {p.hourly_price}
                      </span>
                    )}
                    {p.unlimited_price !== null && p.unlimited_price !== undefined && (
                      <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E8DEC8] font-bold text-[#3E332B]">
                        不限時 NT$ {p.unlimited_price}
                      </span>
                    )}
                    {p.allow_unlimited !== null && p.allow_unlimited !== undefined && (
                      <span
                        className={`px-2.5 py-1 rounded-lg border font-bold ${
                          p.allow_unlimited
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        {p.allow_unlimited ? '開放不限時' : '不開放不限時'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-200/70 flex-wrap">
                  {canEdit && (
                    <button
                      type="button"
                      data-testid={`pp-edit-btn-${p.id}`}
                      onClick={() => openEditModal(p)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      編輯
                    </button>
                  )}
                  {canEndEarly && (
                    <button
                      type="button"
                      data-testid={`pp-end-early-btn-${p.id}`}
                      onClick={() => setConfirmAction({ type: 'end-early', period: p })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 text-xs font-bold text-amber-900"
                    >
                      <StopCircle className="w-3.5 h-3.5" />
                      立即結束
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      data-testid={`pp-delete-btn-${p.id}`}
                      onClick={() => setConfirmAction({ type: 'delete', period: p })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-xs font-bold text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      刪除
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={`pp-clone-btn-${p.id}`}
                    onClick={() => openCloneModal(p)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-700"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    複製為新檔期
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          data-testid="price-period-modal"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 shadow-2xl border border-gray-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">
                {editingPeriod ? `編輯促銷檔期：${editingPeriod.name}` : '新增促銷檔期'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                aria-label="關閉"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {formError && (
                <div
                  data-testid="pp-form-error"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    檔期名稱（顧客端顯示，1–30 字）
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    data-testid="pp-input-name"
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="例如：聖誕特價、週五夜優惠"
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    優先序（重疊時較高者生效）
                  </label>
                  <input
                    type="number"
                    data-testid="pp-input-priority"
                    value={form.priority}
                    onChange={(e) => setForm((prev) => ({ ...prev, priority: e.target.value }))}
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    開始日期 {isEditingActive ? '（進行中已鎖定）' : ''}
                  </label>
                  <input
                    type="date"
                    required
                    disabled={isEditingActive}
                    data-testid="pp-input-start-date"
                    value={form.start_date}
                    onChange={(e) => {
                      const v = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        start_date: v,
                        end_date: prev.end_date < v ? v : prev.end_date
                      }));
                    }}
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">結束日期</label>
                  <input
                    type="date"
                    required
                    min={form.start_date}
                    data-testid="pp-input-end-date"
                    value={form.end_date}
                    onChange={(e) => setForm((prev) => ({ ...prev, end_date: e.target.value }))}
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">適用日型</label>
                  <select
                    data-testid="pp-select-day-scope"
                    value={form.day_scope}
                    onChange={(e) => setForm((prev) => ({ ...prev, day_scope: e.target.value }))}
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
                  >
                    <option value="all">全部營業日（含一般平日／假日／半自助日）</option>
                    <option value="weekday">僅一般平日</option>
                    <option value="holiday">僅一般假日</option>
                    <option value="self">僅半自助日</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    限定星期幾（未選代表全週適用）
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {WEEKDAY_ITEMS.map((item) => {
                      const active = form.days_of_week.includes(item.dow);
                      return (
                        <button
                          key={item.dow}
                          type="button"
                          data-testid={`pp-dow-btn-${item.dow}`}
                          onClick={() => toggleDow(item.dow)}
                          className={`w-8 h-8 rounded-lg border text-xs font-bold transition ${
                            active
                              ? 'bg-[#8B5B43] text-white border-[#8B5B43]'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">每小時特價（留空不覆蓋）</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    data-testid="pp-input-hourly-price"
                    value={form.hourly_price}
                    onChange={(e) => setForm((prev) => ({ ...prev, hourly_price: e.target.value }))}
                    placeholder="留空沿用原本預設"
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">不限時特價（留空不覆蓋）</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    data-testid="pp-input-unlimited-price"
                    value={form.unlimited_price}
                    onChange={(e) => setForm((prev) => ({ ...prev, unlimited_price: e.target.value }))}
                    placeholder="留空沿用原本預設"
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">是否開放不限時</label>
                  <select
                    data-testid="pp-select-allow-unlimited"
                    value={form.allow_unlimited}
                    onChange={(e) => setForm((prev) => ({ ...prev, allow_unlimited: e.target.value }))}
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm"
                  >
                    <option value="">不覆蓋（維持原本）</option>
                    <option value="true">開放不限時</option>
                    <option value="false">不開放不限時</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 bg-gray-50/80 px-3.5 py-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="pp-input-show-in-price-info"
                    checked={Boolean(form.show_in_price_info)}
                    onChange={(e) => setForm((prev) => ({ ...prev, show_in_price_info: e.target.checked }))}
                    className="mt-0.5 w-4 h-4 accent-[#8B5B43]"
                  />
                  <span className="grid gap-0.5">
                    <span className="text-xs font-bold text-gray-900">
                      在顧客「價格說明」下方公開顯示此特價檔期
                    </span>
                    <span className="text-[11px] text-gray-500">
                      未勾選時，進行中的檔期價格仍會自動同步至上方價目表，僅隱藏下方獨立的「近期特價檔期」清單。
                    </span>
                  </span>
                </label>
              </div>

              {/* Impact & overlap preview */}
              <div
                data-testid="pp-impact-box"
                className="rounded-xl border border-[#E8DEC8] bg-[#FAF7F2] p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#3E332B] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#8B5B43]" />
                    預設不影響已預約訂單
                  </span>
                  {impactLoading && <span className="text-gray-500">正在試算影響筆數...</span>}
                </div>

                {impact?.overlapping_periods?.length > 0 && (
                  <div
                    data-testid="pp-overlap-warning"
                    className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-amber-900 space-y-1"
                  >
                    <div className="font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      區間內有以下重疊促銷檔期：
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {impact.overlapping_periods.map((op) => (
                        <li key={op.id}>
                          「{op.name}」（{op.start_date}～{op.end_date}，優先序 {op.priority}）：
                          {op.winner === 'draft' ? '本檔期優先覆蓋' : '該既有檔期優先序較高，將蓋過本檔期'}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {impact?.eligible_bookings?.length > 0 && (
                  <div className="rounded-lg bg-white border border-[#E8DEC8] p-2.5 space-y-2">
                    <label className="flex items-start gap-2 cursor-pointer font-bold text-gray-900">
                      <input
                        type="checkbox"
                        data-testid="pp-sync-unpaid-checkbox"
                        checked={syncUnpaid}
                        onChange={(e) => setSyncUnpaid(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#8B5B43]"
                      />
                      <span>
                        同時將 {impact.eligible_bookings.length} 筆一般日未付款預約調降為促銷價（已付款與半自助預付單保持不變）
                      </span>
                    </label>

                    <div>
                      <button
                        type="button"
                        data-testid="pp-toggle-eligible-list"
                        onClick={() => setShowEligibleList((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8B5B43] hover:underline"
                      >
                        {showEligibleList ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        {showEligibleList ? '收合可降價訂單清單' : `檢視可降價訂單清單（${impact.eligible_bookings.length} 筆，僅顯示編號與金額）`}
                      </button>

                      {showEligibleList && (
                        <div className="mt-2 max-h-40 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                          {impact.eligible_bookings.map((b) => (
                            <div key={b.booking_ref} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-mono text-gray-800">
                                {b.booking_ref.slice(0, 8).toUpperCase()} · {b.date} · {b.pax} 位
                              </span>
                              <span className="font-bold text-emerald-700">
                                NT$ {b.old_total} → NT$ {b.new_total}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {impact?.skipped_protected_count > 0 && (
                  <div className="text-[11px] text-gray-600">
                    另有 {impact.skipped_protected_count} 筆已付款或半自助預約維持原價不動
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="pp-submit-btn"
                  className="px-5 py-2 rounded-xl bg-sg-brown hover:bg-sg-brown-hover text-white text-sm font-bold disabled:opacity-50"
                >
                  {submitting ? '儲存中...' : editingPeriod ? '儲存檔期' : '建立檔期'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* End Early / Delete Confirm Modal */}
      <ConfirmPanel
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirmAction}
        loading={actionBusy}
        danger={confirmAction?.type === 'delete'}
        title={confirmAction?.type === 'end-early' ? '確定立即結束促銷檔期？' : '確定刪除此促銷檔期？'}
        message={
          confirmAction?.type === 'end-early'
            ? `「${confirmAction?.period?.name}」將自今日起停止生效（已有之過去營業軌跡將保留）。既有已成立預約價格不變。`
            : `確定刪除尚未生效或已停用的「${confirmAction?.period?.name}」嗎？此操作無法復原。`
        }
        confirmText={confirmAction?.type === 'end-early' ? '確認立即結束' : '確認刪除'}
      />
    </div>
  );
}
