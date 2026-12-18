import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { 
  Cpu, 
  Settings, 
  Save, 
  AlertTriangle, 
  Check, 
  Plus, 
  Trash2, 
  Calendar, 
  Info, 
  Layers,
  Wrench,
  Eye,
  EyeOff,
  Gift,
  X
} from 'lucide-react';
import api from '../../api/axios';
import ConfirmPanel from '../../components/admin/ConfirmPanel';

export default function EquipmentPage() {
  const [configs, setConfigs] = useState([]);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null);
  const [globalSettings, setGlobalSettings] = useState({ 
    allow_equipment_exceed_pax: false,
    show_equipment_live_stock: true,
    equipment_discount_enabled: true,
    equipment_discount_buy_hours: 3,
    equipment_discount_free_hours: 1,
    equipment_discount_stackable: true,
    equipment_discount2_enabled: false,
    equipment_discount2_buy_hours: 8,
    equipment_discount2_free_hours: 4
  });
  const [discountDraft, setDiscountDraft] = useState({
    buy_hours: 3,
    free_hours: 1,
    tier2_enabled: false,
    tier2_buy_hours: 8,
    tier2_free_hours: 4
  });
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [selfDaysWithoutEquipment, setSelfDaysWithoutEquipment] = useState({ count: 0, dates: [] });
  const [enablingSelfDays, setEnablingSelfDays] = useState(false);
  const [conflictWarnings, setConflictWarnings] = useState(null);
  const [successToast, setSuccessToast] = useState('');

  // Real-time Occupancy section state
  const [occupancyDate, setOccupancyDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [occupancyData, setOccupancyData] = useState(null);
  const [loadingOccupancy, setLoadingOccupancy] = useState(false);

  // New Config Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const DEFAULT_NEW_CONFIG = {
    id: '',
    name: '',
    visibility_status: 'ACTIVE',
    status_note: '',
    total_stock: 5,
    hourly_rate: 100,
    daily_cap: 500,
    min_contiguous_hours: 2,
    sort_order: 10,
    weekday_enabled: true,
    holiday_enabled: true,
    self_enabled: false,
    weekday_hourly_rate: '',
    weekday_daily_cap: ''
  };
  const [newConfig, setNewConfig] = useState(DEFAULT_NEW_CONFIG);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/equipment/admin');
      setConfigs(res.data.configs || []);
      const selfDaysInfo = res.data?.self_days_without_equipment;
      setSelfDaysWithoutEquipment(
        selfDaysInfo && typeof selfDaysInfo === 'object'
          ? {
              count: Number(selfDaysInfo.count || 0),
              dates: Array.isArray(selfDaysInfo.dates) ? selfDaysInfo.dates : []
            }
          : { count: 0, dates: [] }
      );
      setGlobalSettings({
        allow_equipment_exceed_pax: !!res.data.allow_equipment_exceed_pax,
        show_equipment_live_stock: res.data.show_equipment_live_stock !== false,
        equipment_discount_enabled: res.data.equipment_discount_enabled !== false,
        equipment_discount_buy_hours: res.data.equipment_discount_buy_hours ?? 3,
        equipment_discount_free_hours: res.data.equipment_discount_free_hours ?? 1,
        equipment_discount_stackable: res.data.equipment_discount_stackable !== false,
        equipment_discount2_enabled: !!res.data.equipment_discount2_enabled,
        equipment_discount2_buy_hours: res.data.equipment_discount2_buy_hours ?? 8,
        equipment_discount2_free_hours: res.data.equipment_discount2_free_hours ?? 4
      });
      setDiscountDraft({
        buy_hours: res.data.equipment_discount_buy_hours ?? 3,
        free_hours: res.data.equipment_discount_free_hours ?? 1,
        tier2_enabled: !!res.data.equipment_discount2_enabled,
        tier2_buy_hours: res.data.equipment_discount2_buy_hours ?? 8,
        tier2_free_hours: res.data.equipment_discount2_free_hours ?? 4
      });
    } catch (err) {
      console.error('Failed to fetch equipment configs:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchOccupancy = async (dateStr) => {
    setLoadingOccupancy(true);
    try {
      const res = await api.get(`/equipment/admin/occupancy?date=${dateStr}`);
      setOccupancyData(res.data);
    } catch (err) {
      console.error('Failed to fetch occupancy:', err);
    } finally {
      setLoadingOccupancy(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (occupancyDate) {
      fetchOccupancy(occupancyDate);
    }
  }, [occupancyDate]);

  const showToast = (msg) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(''), 3000);
  };

  const handleEnableUpcomingSelfDays = async () => {
    setEnablingSelfDays(true);
    try {
      const res = await api.post('/equipment/admin/enable-upcoming-self-days');
      const count = Number(res.data?.updated_count ?? 0);
      await fetchData();
      showToast(
        count > 0
          ? `已為未來 ${count} 天半自助日開啟加租智能板`
          : '目前沒有需要開啟的未來半自助日'
      );
    } catch (err) {
      showToast(err.response?.data?.error || '開啟未來半自助日租板失敗');
    } finally {
      setEnablingSelfDays(false);
    }
  };

  const handleConfigChange = (id, field, value) => {
    setConfigs(prev => prev.map(c => {
      if (c.id === id) {
        return { ...c, [field]: value };
      }
      return c;
    }));
  };

  const handleSaveConfig = async (config) => {
    setSavingId(config.id);
    try {
      const payload = {
        name: config.name,
        visibility_status: config.visibility_status,
        status_note: config.status_note,
        total_stock: config.id === 'bring_own' ? null : parseInt(config.total_stock, 10),
        hourly_rate: parseInt(config.hourly_rate, 10),
        daily_cap: (config.daily_cap === null || config.daily_cap === '' || isNaN(parseInt(config.daily_cap, 10)) || parseInt(config.daily_cap, 10) <= 0) ? null : parseInt(config.daily_cap, 10),
        min_contiguous_hours: parseInt(config.min_contiguous_hours, 10),
        weekday_enabled: config.weekday_enabled !== false,
        holiday_enabled: config.holiday_enabled !== false,
        weekday_hourly_rate: (config.weekday_hourly_rate === '' || config.weekday_hourly_rate === null || config.weekday_hourly_rate === undefined) ? null : parseInt(config.weekday_hourly_rate, 10),
        weekday_daily_cap: (config.weekday_daily_cap === '' || config.weekday_daily_cap === null || config.weekday_daily_cap === undefined || parseInt(config.weekday_daily_cap, 10) <= 0) ? null : parseInt(config.weekday_daily_cap, 10),
        self_enabled: Boolean(config.self_enabled),
        self_hourly_rate: (config.self_hourly_rate === '' || config.self_hourly_rate === null || config.self_hourly_rate === undefined) ? null : parseInt(config.self_hourly_rate, 10),
        self_daily_cap: (config.self_daily_cap === '' || config.self_daily_cap === null || config.self_daily_cap === undefined || parseInt(config.self_daily_cap, 10) <= 0) ? null : parseInt(config.self_daily_cap, 10),
        self_stock: (config.self_stock === '' || config.self_stock === null || config.self_stock === undefined) ? null : parseInt(config.self_stock, 10)
      };

      const res = await api.put(`/equipment/admin/${config.id}`, payload);

      if (res.data.warnings && res.data.warnings.length > 0) {
        setConflictWarnings(res.data.warnings);
      } else {
        showToast(`已儲存「${config.name}」設定`);
      }
      fetchData();
      fetchOccupancy(occupancyDate);
    } catch (err) {
      console.error(err);
      showToast(err.response?.data?.error || '儲存設定失敗');
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleGlobalSetting = async (key, val) => {
    setSavingGlobal(true);
    try {
      await api.patch('/equipment/admin/settings', {
        [key]: val
      });
      setGlobalSettings(prev => ({ ...prev, [key]: val }));
      showToast('已更新全域設備設定');
    } catch (err) {
      console.error(err);
      showToast('更新設定失敗');
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleSaveDiscountSetting = async () => {
    setSavingGlobal(true);
    try {
      const buy = Math.max(1, parseInt(discountDraft.buy_hours, 10) || 3);
      const free = Math.max(1, parseInt(discountDraft.free_hours, 10) || 1);
      const t2_enabled = !!discountDraft.tier2_enabled;
      const t2_buy = Math.max(1, parseInt(discountDraft.tier2_buy_hours, 10) || 8);
      const t2_free = Math.max(1, parseInt(discountDraft.tier2_free_hours, 10) || 4);

      await api.patch('/equipment/admin/settings', {
        equipment_discount_enabled: globalSettings.equipment_discount_enabled,
        equipment_discount_buy_hours: buy,
        equipment_discount_free_hours: free,
        equipment_discount_stackable: globalSettings.equipment_discount_stackable,
        equipment_discount2_enabled: t2_enabled,
        equipment_discount2_buy_hours: t2_buy,
        equipment_discount2_free_hours: t2_free
      });
      setGlobalSettings(prev => ({
        ...prev,
        equipment_discount_buy_hours: buy,
        equipment_discount_free_hours: free,
        equipment_discount2_enabled: t2_enabled,
        equipment_discount2_buy_hours: t2_buy,
        equipment_discount2_free_hours: t2_free
      }));
      setDiscountDraft({
        buy_hours: buy,
        free_hours: free,
        tier2_enabled: t2_enabled,
        tier2_buy_hours: t2_buy,
        tier2_free_hours: t2_free
      });
      showToast('已更新智能板時數優惠方案');
    } catch (err) {
      console.error(err);
      showToast('更新優惠設定失敗');
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleCreateConfig = async (e) => {
    e.preventDefault();
    if (!newConfig.id || !newConfig.name) {
      showToast('請填寫規格ID與名稱');
      return;
    }
    try {
      await api.post('/equipment/admin', {
        ...newConfig,
        total_stock: parseInt(newConfig.total_stock, 10),
        hourly_rate: parseInt(newConfig.hourly_rate, 10),
        daily_cap: (newConfig.daily_cap === null || newConfig.daily_cap === '' || isNaN(parseInt(newConfig.daily_cap, 10)) || parseInt(newConfig.daily_cap, 10) <= 0) ? null : parseInt(newConfig.daily_cap, 10),
        min_contiguous_hours: parseInt(newConfig.min_contiguous_hours, 10),
        weekday_enabled: newConfig.weekday_enabled !== false,
        holiday_enabled: newConfig.holiday_enabled !== false,
        self_enabled: Boolean(newConfig.self_enabled),
        weekday_hourly_rate: (newConfig.weekday_hourly_rate === '' || newConfig.weekday_hourly_rate === null || newConfig.weekday_hourly_rate === undefined) ? null : parseInt(newConfig.weekday_hourly_rate, 10),
        weekday_daily_cap: (newConfig.weekday_daily_cap === '' || newConfig.weekday_daily_cap === null || newConfig.weekday_daily_cap === undefined || parseInt(newConfig.weekday_daily_cap, 10) <= 0) ? null : parseInt(newConfig.weekday_daily_cap, 10)
      });
      setShowAddModal(false);
      setNewConfig(DEFAULT_NEW_CONFIG);
      showToast(`已新增規格「${newConfig.name}」`);
      fetchData();
    } catch (err) {
      showToast(err.response?.data?.error || '新增規格失敗');
    }
  };

  const handleDeleteConfig = (id, name) => {
    if (['pegboard_s', 'pegboard_m', 'pegboard_l', 'bring_own'].includes(id)) {
      showToast('系統核心預設規格不可刪除，若不想開放請切換為「前台隱藏」');
      return;
    }
    setDeleteConfirmTarget({ id, name });
  };

  const handleConfirmDeleteConfig = async () => {
    if (!deleteConfirmTarget) return;
    const { id, name } = deleteConfirmTarget;
    setDeleteConfirmTarget(null);
    try {
      await api.delete(`/equipment/admin/${id}`);
      showToast(`已刪除規格「${name}」`);
      fetchData();
    } catch (err) {
      showToast(err.response?.data?.error || '刪除失敗');
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Toast Notification */}
      {successToast && (
        <div className="fixed top-6 right-6 z-50 bg-emerald-700 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-sm font-bold animate-in fade-in slide-in-from-top-4 duration-200">
          <Check className="w-4 h-4" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Page Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-4 pb-2">
        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-2 bg-[#8B5B43] hover:bg-[#724a35] text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-sm transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> 新增自訂規格
        </button>
      </div>

      {!loading &&
        configs.some((c) => Boolean(c.self_enabled) && c.visibility_status !== 'HIDDEN') &&
        selfDaysWithoutEquipment.count > 0 && (
          <div
            data-testid="equipment-self-days-disabled-banner"
            className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm space-y-0.5">
                <div className="font-bold">
                  目前有 {selfDaysWithoutEquipment.count} 個未來半自助日尚未打開「開放加租智能板」開關
                </div>
                <p className="text-amber-800 leading-relaxed">
                  日期：
                  {selfDaysWithoutEquipment.dates
                    .slice(0, 5)
                    .map((d) => d.slice(5).replace('-', '/'))
                    .join('、')}
                  {selfDaysWithoutEquipment.dates.length > 5
                    ? ` 等 ${selfDaysWithoutEquipment.count} 天`
                    : ''}
                  。顧客在這幾天仍無法租借已勾選的智能板。
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={enablingSelfDays}
                data-testid="enable-upcoming-self-equipment-btn"
                onClick={handleEnableUpcomingSelfDays}
                className="px-3.5 py-2 rounded-xl bg-[#8B5B43] hover:bg-[#724a35] text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                {enablingSelfDays ? '開啟中...' : '一鍵開啟未來所有半自助日租板'}
              </button>
              <Link
                to="/admin/sessions"
                className="px-3 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-100/60 text-amber-900 text-xs font-bold"
              >
                前往時段與排班逐日調整 →
              </Link>
            </div>
          </div>
        )}

      {/* Global Settings Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Setting 1: Pax Quota Rule */}
        <div className="bg-[#FAF7F2] border border-[#E8DEC8] rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="p-2 bg-white text-[#8B5B43] rounded-xl border border-[#E8DEC8] shrink-0 mt-0.5">
              <Settings className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-bold text-[#3E332B] text-sm">
                單單總設備上限規則
              </h3>
              <p className="text-xs text-[#7A7067] mt-0.5 leading-relaxed">
                {globalSettings.allow_equipment_exceed_pax
                  ? '允許超過預約人數（可任意自由加購）'
                  : '預約總台數不可超過訂單人數（防霸佔）'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-bold text-[#4A3F35]">
              {globalSettings.allow_equipment_exceed_pax ? '無人數限制' : '限制人數'}
            </span>
            <div 
              onClick={() => !savingGlobal && handleToggleGlobalSetting('allow_equipment_exceed_pax', !globalSettings.allow_equipment_exceed_pax)}
              className={`relative w-[44px] h-[24px] rounded-full transition-colors duration-300 cursor-pointer ${
                globalSettings.allow_equipment_exceed_pax ? 'bg-amber-600' : 'bg-[#8B5B43]'
              }`}
            >
              <div className={`absolute top-[2px] left-[2px] bg-white w-[20px] h-[20px] rounded-full shadow-sm transition-transform duration-300 ${
                globalSettings.allow_equipment_exceed_pax ? 'translate-x-[20px]' : 'translate-x-0'
              }`} />
            </div>
          </div>
        </div>

        {/* Setting 2: Customer Live Stock Visibility */}
        <div className="bg-[#FAF7F2] border border-[#E8DEC8] rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="p-2 bg-white text-[#8B5B43] rounded-xl border border-[#E8DEC8] shrink-0 mt-0.5">
              <Eye className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-bold text-[#3E332B] text-sm">
                顧客端即時庫存狀況卡片
              </h3>
              <p className="text-xs text-[#7A7067] mt-0.5 leading-relaxed">
                {globalSettings.show_equipment_live_stock !== false
                  ? '顧客預約頁顯示頂部「即時庫存狀況」'
                  : '已在顧客預約頁隱藏即時庫存狀況卡片'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-bold text-[#4A3F35]">
              {globalSettings.show_equipment_live_stock !== false ? '顯示庫存' : '隱藏卡片'}
            </span>
            <div 
              onClick={() => !savingGlobal && handleToggleGlobalSetting('show_equipment_live_stock', globalSettings.show_equipment_live_stock === false)}
              className={`relative w-[44px] h-[24px] rounded-full transition-colors duration-300 cursor-pointer ${
                globalSettings.show_equipment_live_stock !== false ? 'bg-[#8B5B43]' : 'bg-gray-300'
              }`}
            >
              <div className={`absolute top-[2px] left-[2px] bg-white w-[20px] h-[20px] rounded-full shadow-sm transition-transform duration-300 ${
                globalSettings.show_equipment_live_stock !== false ? 'translate-x-[20px]' : 'translate-x-0'
              }`} />
            </div>
          </div>
        </div>

        {/* Setting 3: Equipment Hours Promotion (Buy X Get Y) Multi-Tier */}
        <div className="bg-[#FAF7F2] border border-[#E8DEC8] rounded-2xl p-4 flex flex-col justify-between gap-3 md:col-span-2 lg:col-span-1">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="p-2 bg-white text-[#8B5B43] rounded-xl border border-[#E8DEC8] shrink-0 mt-0.5">
                <Gift className="w-4 h-4" />
              </span>
              <div>
                <h3 className="font-bold text-[#3E332B] text-sm">
                  智能板時數優惠方案
                </h3>
                <p className="text-xs text-[#7A7067] mt-0.5 leading-relaxed">
                  {globalSettings.equipment_discount_enabled
                    ? `啟用中：買 ${globalSettings.equipment_discount_buy_hours} 送 ${globalSettings.equipment_discount_free_hours}${globalSettings.equipment_discount2_enabled ? ` ｜ 買 ${globalSettings.equipment_discount2_buy_hours} 送 ${globalSettings.equipment_discount2_free_hours}（金額自動擇優）` : ''}`
                    : '時數優惠方案目前已停用'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-bold text-[#4A3F35]">
                {globalSettings.equipment_discount_enabled ? '已啟用' : '已停用'}
              </span>
              <div 
                onClick={() => !savingGlobal && handleToggleGlobalSetting('equipment_discount_enabled', !globalSettings.equipment_discount_enabled)}
                className={`relative w-[44px] h-[24px] rounded-full transition-colors duration-300 cursor-pointer ${
                  globalSettings.equipment_discount_enabled ? 'bg-[#8B5B43]' : 'bg-gray-300'
                }`}
              >
                <div className={`absolute top-[2px] left-[2px] bg-white w-[20px] h-[20px] rounded-full shadow-sm transition-transform duration-300 ${
                  globalSettings.equipment_discount_enabled ? 'translate-x-[20px]' : 'translate-x-0'
                }`} />
              </div>
            </div>
          </div>

          {globalSettings.equipment_discount_enabled && (
            <div className="space-y-3 pt-2 border-t border-[#E8DEC8]/60">
              {/* Tier 1 */}
              <div className="bg-white/80 p-2.5 rounded-xl border border-[#E8DEC8]">
                <div className="text-xs font-bold text-[#3E332B] mb-1.5 flex items-center justify-between">
                  <span>條件一（基礎優惠）</span>
                  <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-medium">已啟用</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#3E332B] font-bold flex-wrap">
                  <span>買</span>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={discountDraft.buy_hours}
                    onChange={(e) => setDiscountDraft(prev => ({ ...prev, buy_hours: e.target.value }))}
                    className="w-12 px-1.5 py-1 text-center bg-white border border-[#DED7CE] rounded-lg font-bold text-xs text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  />
                  <span>小時，送</span>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={discountDraft.free_hours}
                    onChange={(e) => setDiscountDraft(prev => ({ ...prev, free_hours: e.target.value }))}
                    className="w-12 px-1.5 py-1 text-center bg-white border border-[#DED7CE] rounded-lg font-bold text-xs text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                  />
                  <span>小時</span>
                </div>
              </div>

              {/* Tier 2 */}
              <div className="bg-white/80 p-2.5 rounded-xl border border-[#E8DEC8]">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="text-xs font-bold text-[#3E332B]">條件二（高階 / 長時數優惠）</div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-[#4A3F35]">
                      {discountDraft.tier2_enabled ? '已啟用' : '未啟用'}
                    </span>
                    <div 
                      onClick={() => setDiscountDraft(prev => ({ ...prev, tier2_enabled: !prev.tier2_enabled }))}
                      className={`relative w-[34px] h-[18px] rounded-full transition-colors duration-300 cursor-pointer ${
                        discountDraft.tier2_enabled ? 'bg-[#8B5B43]' : 'bg-gray-300'
                      }`}
                    >
                      <div className={`absolute top-[2px] left-[2px] bg-white w-[14px] h-[14px] rounded-full shadow-sm transition-transform duration-300 ${
                        discountDraft.tier2_enabled ? 'translate-x-[16px]' : 'translate-x-0'
                      }`} />
                    </div>
                  </div>
                </div>

                {discountDraft.tier2_enabled ? (
                  <div className="flex items-center gap-1.5 text-xs text-[#3E332B] font-bold flex-wrap">
                    <span>買</span>
                    <input
                      type="number"
                      min="1"
                      max="24"
                      value={discountDraft.tier2_buy_hours}
                      onChange={(e) => setDiscountDraft(prev => ({ ...prev, tier2_buy_hours: e.target.value }))}
                      className="w-12 px-1.5 py-1 text-center bg-white border border-[#DED7CE] rounded-lg font-bold text-xs text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                    />
                    <span>小時，送</span>
                    <input
                      type="number"
                      min="1"
                      max="24"
                      value={discountDraft.tier2_free_hours}
                      onChange={(e) => setDiscountDraft(prev => ({ ...prev, tier2_free_hours: e.target.value }))}
                      className="w-12 px-1.5 py-1 text-center bg-white border border-[#DED7CE] rounded-lg font-bold text-xs text-[#3E332B] focus:outline-none focus:border-[#8B5B43]"
                    />
                    <span>小時</span>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#A8A19A]">
                    可自訂第二組滿送門檻（例如買 8 送 4），系統將自動為顧客金額擇優。
                  </div>
                )}
              </div>

              {/* Save Button */}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleSaveDiscountSetting}
                  disabled={savingGlobal}
                  className="w-full sm:w-auto px-4 py-1.5 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-lg text-xs font-bold transition-colors shadow-2xs disabled:opacity-50"
                >
                  {savingGlobal ? '儲存中...' : '儲存時數優惠方案'}
                </button>
              </div>

              {/* Explanatory Note */}
              <div className="text-[11px] text-[#8B5B43] bg-white/80 border border-[#E8DEC8] px-2.5 py-2 rounded-xl font-medium leading-relaxed">
                <strong>金額自動擇優計價</strong>：系統動態規劃為顧客計算最低應付時數。例如設定「買 3 送 1」與「買 8 送 4」，租借 11 小時時，因買 8 送 4 方案只需付 8 小時（比 9 小時更划算），系統將自動擇優套用收取 8 小時（直接折抵 3 小時）！每台設備獨立計算。
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Equipment Config Cards Grid */}
      <div>
        <h2 className="text-lg font-bold text-[#2C241E] mb-4 flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#8B5B43]" /> 規格參數與前台狀態設定
        </h2>

        {loading ? (
          <div className="text-center py-16 text-gray-400">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#8B5B43] mx-auto mb-2"></div>
            載入規格設定中...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {configs.map(config => {
              const isBringOwn = config.id === 'bring_own';
              const isSaving = savingId === config.id;

              return (
                <div 
                  key={config.id}
                  className="bg-white rounded-2xl border border-gray-200/90 shadow-sm p-5 space-y-4 hover:shadow-md transition-shadow relative"
                >
                  {/* Card Header & 3-State Segmented Control */}
                  <div className="space-y-3 border-b border-gray-100 pb-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-lg text-gray-900">{config.name}</span>
                        <span className="text-xs font-mono text-gray-400 bg-gray-50 px-2 py-0.5 rounded border border-gray-200">
                          {config.id}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {isBringOwn ? '顧客自備充電服務費' : '店內實體租賃設備'}
                      </p>
                    </div>

                    {/* 3-State Segmented Control (Wrapped to full-width row) */}
                    <div className="flex items-center justify-between bg-gray-100 p-1 rounded-xl text-xs font-bold w-full gap-1">
                      <button
                        type="button"
                        onClick={() => handleConfigChange(config.id, 'visibility_status', 'ACTIVE')}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-center transition-all whitespace-nowrap ${
                          config.visibility_status === 'ACTIVE' 
                            ? 'bg-emerald-600 text-white shadow-sm' 
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                        title="前台正常顯示並開放預約"
                      >
                        開放
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfigChange(config.id, 'visibility_status', 'MAINTENANCE')}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-center transition-all whitespace-nowrap ${
                          config.visibility_status === 'MAINTENANCE' 
                            ? 'bg-amber-600 text-white shadow-sm' 
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                        title="前台顯示但反灰標記維護中"
                      >
                        維護
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfigChange(config.id, 'visibility_status', 'HIDDEN')}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-center transition-all whitespace-nowrap ${
                          config.visibility_status === 'HIDDEN' 
                            ? 'bg-gray-600 text-white shadow-sm' 
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                        title="前台完全隱藏不顯示"
                      >
                        隱藏
                      </button>
                    </div>
                  </div>

                  {/* Status Note input if MAINTENANCE */}
                  {config.visibility_status === 'MAINTENANCE' && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
                      <label className="text-xs font-bold text-amber-900 flex items-center gap-1">
                        <Wrench className="w-3.5 h-3.5 text-amber-700" /> 前台反灰維護提示字：
                      </label>
                      <input
                        type="text"
                        value={config.status_note || ''}
                        onChange={(e) => handleConfigChange(config.id, 'status_note', e.target.value)}
                        placeholder="例：設備維修保養中，暫停借用"
                        className="w-full text-xs px-3 py-1.5 border border-amber-300 rounded-lg bg-white text-gray-800 focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                  )}

                  {/* Numeric Inputs */}
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    {/* Stock */}
                    <div className="bg-gray-50/70 p-3 rounded-xl border border-gray-100">
                      <label className="text-gray-500 font-medium block mb-1">店內可用總庫存</label>
                      {isBringOwn ? (
                        <div className="font-bold text-gray-700 text-sm py-1">不限店內庫存</div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            value={config.total_stock ?? 0}
                            onChange={(e) => handleConfigChange(config.id, 'total_stock', e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-sm text-gray-800 bg-white"
                          />
                          <span className="text-gray-500 font-bold shrink-0">台</span>
                        </div>
                      )}
                    </div>

                    {/* Hourly Rate */}
                    <div className="bg-gray-50/70 p-3 rounded-xl border border-gray-100">
                      <label className="text-gray-500 font-medium block mb-1">每小時租金</label>
                      <div className="flex items-center gap-1">
                        <span className="text-gray-500 font-bold shrink-0">NT$</span>
                        <input
                          type="number"
                          min="0"
                          value={config.hourly_rate ?? 0}
                          onChange={(e) => handleConfigChange(config.id, 'hourly_rate', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-sm text-gray-800 bg-white"
                        />
                      </div>
                    </div>

                    {/* Daily Cap */}
                    <div className="bg-gray-50/70 p-3 rounded-xl border border-gray-100 flex flex-col justify-between">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-gray-600 font-medium text-xs">單台單日收費上限</label>
                        <button
                          type="button"
                          onClick={() => {
                            const isCurrentlyUnlimited = config.daily_cap === null || config.daily_cap === '' || parseInt(config.daily_cap, 10) <= 0;
                            handleConfigChange(config.id, 'daily_cap', isCurrentlyUnlimited ? 500 : null);
                          }}
                          className={`text-[11px] px-2 py-0.5 rounded-full font-bold transition-all flex items-center gap-1 cursor-pointer select-none whitespace-nowrap shrink-0 ${
                            config.daily_cap === null || config.daily_cap === '' || parseInt(config.daily_cap, 10) <= 0
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${config.daily_cap === null || config.daily_cap === '' || parseInt(config.daily_cap, 10) <= 0 ? 'bg-amber-600' : 'bg-gray-400'}`}></span>
                          {config.daily_cap === null || config.daily_cap === '' || parseInt(config.daily_cap, 10) <= 0 ? '無上限 (已隱藏)' : '設為無上限'}
                        </button>
                      </div>

                      {config.daily_cap === null || config.daily_cap === '' || parseInt(config.daily_cap, 10) <= 0 ? (
                        <div className="py-1 px-2.5 bg-amber-50/80 border border-amber-200 rounded-lg text-xs font-bold text-amber-800 flex items-center justify-between">
                          <span>無上限 (依時數計費)</span>
                          <span className="text-[10px] text-amber-600">顧客端隱藏上限</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-gray-500 font-bold shrink-0 text-xs">NT$</span>
                          <input
                            type="number"
                            min="1"
                            value={config.daily_cap ?? ''}
                            onChange={(e) => handleConfigChange(config.id, 'daily_cap', e.target.value)}
                            placeholder="請輸入上限金額"
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-sm text-gray-800 bg-white"
                          />
                        </div>
                      )}
                    </div>

                    {/* Min Hours */}
                    <div className="bg-gray-50/70 p-3 rounded-xl border border-gray-100">
                      <label className="text-gray-500 font-medium block mb-1">最低連續租借時數</label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="1"
                          max="8"
                          value={config.min_contiguous_hours ?? 2}
                          onChange={(e) => handleConfigChange(config.id, 'min_contiguous_hours', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-sm text-gray-800 bg-white"
                        />
                        <span className="text-gray-500 font-bold shrink-0">小時</span>
                      </div>
                    </div>
                  </div>

                  {/* Day Scope Multi-Select Section (applies to all configs including bring_own) */}
                  <div className="bg-gray-50/80 border border-gray-200/80 rounded-xl p-3 space-y-2 text-xs">
                    <div className="font-bold text-[#3E332B]">開放營業日別（可複選）</div>
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          data-testid={`equipment-weekday-enabled-${config.id}`}
                          checked={config.weekday_enabled !== false}
                          onChange={(e) => handleConfigChange(config.id, 'weekday_enabled', e.target.checked)}
                          className="w-4 h-4 accent-[#8B5B43]"
                        />
                        <span className="font-bold text-gray-800">一般平日</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          data-testid={`equipment-holiday-enabled-${config.id}`}
                          checked={config.holiday_enabled !== false}
                          onChange={(e) => handleConfigChange(config.id, 'holiday_enabled', e.target.checked)}
                          className="w-4 h-4 accent-[#8B5B43]"
                        />
                        <span className="font-bold text-gray-800">一般假日</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          data-testid={`equipment-self-enabled-${config.id}`}
                          checked={Boolean(config.self_enabled)}
                          onChange={(e) => handleConfigChange(config.id, 'self_enabled', e.target.checked)}
                          className="w-4 h-4 accent-[#8B5B43]"
                        />
                        <span className="font-bold text-[#8B5B43]">半自助日</span>
                      </label>
                    </div>
                    {config.weekday_enabled === false && config.holiday_enabled === false && !config.self_enabled && (
                      <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        目前未勾選任何開放日別，顧客將無法在線上看到此規格
                      </p>
                    )}
                  </div>

                  {/* Weekday Discount Pricing Section (applies to all configs including bring_own) */}
                  <div className="bg-amber-50/50 border border-amber-200/70 rounded-xl p-3 space-y-2 text-xs">
                    <div className="font-bold text-[#3E332B]">平日優惠價（選填）</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-gray-600 font-medium block mb-1">平日每小時租金</label>
                        <input
                          type="number"
                          min="0"
                          data-testid={`equipment-weekday-rate-${config.id}`}
                          value={config.weekday_hourly_rate ?? ''}
                          onChange={(e) => handleConfigChange(config.id, 'weekday_hourly_rate', e.target.value)}
                          placeholder={`留空沿用原價（NT$ ${config.hourly_rate ?? 0}）`}
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-xs text-gray-800 bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-gray-600 font-medium block mb-1">平日單日上限</label>
                        <input
                          type="number"
                          min="1"
                          data-testid={`equipment-weekday-cap-${config.id}`}
                          value={config.weekday_daily_cap ?? ''}
                          onChange={(e) => handleConfigChange(config.id, 'weekday_daily_cap', e.target.value)}
                          placeholder={config.daily_cap > 0 ? `留空沿用原價（NT$ ${config.daily_cap}）` : '留空沿用原價（無上限）'}
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-xs text-gray-800 bg-white"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-[#6D5D52]">
                      套用於價格比照＝平日（週一～五，連假手動改假日不適用）
                    </p>
                  </div>

                  {/* Self-Service Day Section */}
                  {!isBringOwn && (
                    <div
                      data-testid={`equipment-self-section-${config.id}`}
                      className="bg-[#FAF4EB]/70 border border-[#E8DEC8] rounded-xl p-3.5 space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#3E332B] text-sm">半自助日設定</span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          config.self_enabled
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-gray-100 text-gray-500'
                        }`}>
                          {config.self_enabled ? '已在上方勾選半自助開放' : '上方未勾選半自助日'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="text-gray-600 font-medium block mb-1">每小時價格</label>
                          <input
                            type="number"
                            min="0"
                            data-testid={`equipment-self-rate-${config.id}`}
                            value={config.self_hourly_rate ?? ''}
                            onChange={(e) => handleConfigChange(config.id, 'self_hourly_rate', e.target.value)}
                            placeholder={`留空沿用平常（NT$ ${config.hourly_rate ?? 0}）`}
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-xs text-gray-800 bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-gray-600 font-medium block mb-1">單日上限</label>
                          <input
                            type="number"
                            min="1"
                            data-testid={`equipment-self-cap-${config.id}`}
                            value={config.self_daily_cap ?? ''}
                            onChange={(e) => handleConfigChange(config.id, 'self_daily_cap', e.target.value)}
                            placeholder={config.daily_cap > 0 ? `留空沿用平常（NT$ ${config.daily_cap}）` : '留空沿用平常（無上限）'}
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-xs text-gray-800 bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-gray-600 font-medium block mb-1">可租數量</label>
                          <input
                            type="number"
                            min="0"
                            data-testid={`equipment-self-stock-${config.id}`}
                            value={config.self_stock ?? ''}
                            onChange={(e) => handleConfigChange(config.id, 'self_stock', e.target.value)}
                            placeholder={`和庫存相同（${config.total_stock ?? 0} 台）`}
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-bold text-xs text-gray-800 bg-white"
                          />
                          {config.self_stock !== null &&
                            config.self_stock !== '' &&
                            config.total_stock != null &&
                            Number(config.self_stock) > Number(config.total_stock) && (
                              <p className="mt-1 text-[11px] font-bold text-red-600">
                                不可超過店內可用總庫存（{config.total_stock} 台）
                              </p>
                            )}
                        </div>
                      </div>

                      <p className="text-[11px] text-[#6D5D52] leading-relaxed">
                        半自助日專屬價格優先於平日優惠價與原價；留空則沿用平常設定（含平日優惠價）。還要在「營業時段設定」把那一天的「開放加租智能板」打開。
                      </p>
                    </div>
                  )}

                  {/* Card Actions */}
                  <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                    {!['pegboard_s', 'pegboard_m', 'pegboard_l', 'bring_own'].includes(config.id) ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteConfig(config.id, config.name)}
                        className="text-xs text-red-600 hover:text-red-800 flex items-center gap-1 p-1 font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> 刪除規格
                      </button>
                    ) : (
                      <span className="text-[11px] text-gray-400">系統核心規格</span>
                    )}

                    <button
                      type="button"
                      data-testid={`equipment-save-btn-${config.id}`}
                      disabled={isSaving}
                      onClick={() => handleSaveConfig(config)}
                      className="px-4 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50 ml-auto"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {isSaving ? '儲存中...' : '儲存變更'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Real-time Occupancy Section */}
      <div className="bg-white rounded-2xl border border-gray-200/90 shadow-sm p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#2C241E] flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#8B5B43]" /> 各時段設備佔用狀況
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              檢視指定日期中，各營業時段的智能板租借比例與剩餘數量。
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500 font-bold">查詢日期：</span>
            <input
              type="date"
              value={occupancyDate}
              onChange={(e) => setOccupancyDate(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 rounded-xl text-xs font-bold text-gray-800 bg-[#FAF7F2]"
            />
          </div>
        </div>

        {loadingOccupancy ? (
          <div className="text-center py-10 text-gray-400 text-sm">載入即時佔用中...</div>
        ) : !occupancyData || !occupancyData.sessions || occupancyData.sessions.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-sm">此日期尚無營業時段資料</div>
        ) : (
          <div className="space-y-3">
            {occupancyData.sessions.map(s => {
              const sessionOcc = (occupancyData.occupancy && occupancyData.occupancy[s.id]) || {};

              return (
                <div 
                  key={s.id}
                  className="p-3.5 rounded-xl border border-gray-100 bg-[#FDFCFA] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-sm text-[#2C241E] bg-[#F4EFE6] px-2.5 py-1 rounded-lg">
                      {s.start_time} - {s.end_time}
                    </span>
                    <span className="text-xs text-gray-400 font-medium">
                      時段預約率：{s.booked_pax ?? (s.remaining_capacity !== undefined ? s.max_capacity - s.remaining_capacity : 0)} / {s.max_capacity} 人
                    </span>
                  </div>

                  {/* Equipment Badges */}
                  <div className="flex items-center flex-wrap gap-2 text-xs">
                    {(occupancyData.configs || []).filter(c => c.id !== 'bring_own').map(c => {
                      const booked = sessionOcc[c.id] || 0;
                      const total = c.total_stock || 0;
                      const isFull = total > 0 && booked >= total;

                      return (
                        <span 
                          key={c.id}
                          className={`px-2.5 py-1 rounded-lg font-bold border ${
                            isFull 
                              ? 'bg-red-50 text-red-700 border-red-200' 
                              : booked > 0 
                                ? 'bg-amber-50 text-amber-800 border-amber-200' 
                                : 'bg-gray-50 text-gray-600 border-gray-200'
                          }`}
                        >
                          {c.name}: {booked}/{total} {isFull ? '(滿)' : ''}
                        </span>
                      );
                    })}
                    {sessionOcc['bring_own'] > 0 && (
                      <span className="px-2.5 py-1 rounded-lg font-bold bg-sg-brown-soft text-sg-brown border border-sg-line">
                        自帶板: {sessionOcc['bring_own']} 台
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Stock Reduction / Hidden Conflict Warning Modal */}
      {conflictWarnings && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setConflictWarnings(null)} />
          <div className="bg-white rounded-[24px] shadow-2xl w-full max-w-2xl overflow-hidden relative z-10 flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200">
            <div className="px-6 py-5 border-b border-amber-200 bg-amber-50 flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-lg">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <span>庫存調降／隱藏衝突預警！</span>
              </div>
              <button onClick={() => setConflictWarnings(null)} className="p-1.5 text-gray-400 hover:text-gray-700 rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <p className="text-sm text-gray-700 leading-relaxed font-medium">
                您剛剛調降了庫存或變更了顯示狀態，系統掃描到未來已有以下訂單預約了該規格，且該時段的預約總數已超過您設定的新可用量：
              </p>

              <div className="border border-amber-200 rounded-xl overflow-hidden text-xs">
                <table className="w-full text-left">
                  <thead className="bg-amber-100/60 text-amber-900 font-bold border-b border-amber-200">
                    <tr>
                      <th className="p-3">預約日期 / 時段</th>
                      <th className="p-3">訂單編號</th>
                      <th className="p-3">顧客姓名</th>
                      <th className="p-3">電話</th>
                      <th className="p-3">已預約台數</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {conflictWarnings.map((w, idx) => (
                      <tr key={idx} className="hover:bg-amber-50/40">
                        <td className="p-3 font-medium">{w.date} {w.session}</td>
                        <td className="p-3 font-mono text-gray-600">{w.booking_ref.slice(0, 8)}...</td>
                        <td className="p-3 font-bold text-gray-900">{w.customer_name}</td>
                        <td className="p-3 text-gray-600">{w.customer_phone || '無電話'}</td>
                        <td className="p-3 font-bold text-red-600">{w.booked_qty} 台</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-200 text-xs text-amber-800 leading-relaxed">
                <strong>處理建議：</strong> 雖然系統已儲存您的設定，但既有已成立訂單的權益仍受保護。若實體設備確實不足，請主動致電上述受影響顧客協商調整。
              </div>
            </div>

            <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end">
              <button
                onClick={() => setConflictWarnings(null)}
                className="px-6 py-2.5 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-sm font-bold shadow-sm transition-colors"
              >
                我知道了，已記錄衝突名單
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Config Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowAddModal(false)} />
          <div className="bg-white rounded-[24px] shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto relative z-10 p-6 animate-in zoom-in-95 duration-200 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-lg text-gray-900">新增自訂智能板規格</h3>
              <button onClick={() => setShowAddModal(false)} className="p-1 text-gray-400 hover:text-gray-700 rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateConfig} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-600 font-bold mb-1">規格代碼 (ID, 英文小寫數字)</label>
                <input
                  type="text"
                  required
                  placeholder="例：pegboard_xl"
                  value={newConfig.id}
                  onChange={(e) => setNewConfig(prev => ({ ...prev, id: e.target.value.toLowerCase().trim() }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-gray-600 font-bold mb-1">規格名稱</label>
                <input
                  type="text"
                  required
                  placeholder="例：超特大板 (130×130)"
                  value={newConfig.name}
                  onChange={(e) => setNewConfig(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-600 font-bold mb-1">總庫存台數</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newConfig.total_stock}
                    onChange={(e) => setNewConfig(prev => ({ ...prev, total_stock: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-gray-600 font-bold mb-1">時租費率 (NT$)</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newConfig.hourly_rate}
                    onChange={(e) => setNewConfig(prev => ({ ...prev, hourly_rate: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-gray-600 font-bold text-sm">單台日上限 (NT$)</label>
                    <button
                      type="button"
                      onClick={() => setNewConfig(prev => ({ 
                        ...prev, 
                        daily_cap: prev.daily_cap === null ? 500 : null 
                      }))}
                      className={`text-xs px-2 py-0.5 rounded-full font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                        newConfig.daily_cap === null
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-gray-200 text-gray-600'
                      }`}
                    >
                      {newConfig.daily_cap === null ? '無上限 (已隱藏)' : '設為無上限'}
                    </button>
                  </div>
                  {newConfig.daily_cap === null ? (
                    <div className="py-2 px-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-bold text-amber-800">
                      無收費上限（依租借時數累計收費）
                    </div>
                  ) : (
                    <input
                      type="number"
                      min="1"
                      value={newConfig.daily_cap || ''}
                      onChange={(e) => setNewConfig(prev => ({ ...prev, daily_cap: e.target.value }))}
                      placeholder="請輸入上限金額 (NT$)"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-gray-600 font-bold mb-1">最低連續時數</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newConfig.min_contiguous_hours}
                    onChange={(e) => setNewConfig(prev => ({ ...prev, min_contiguous_hours: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
                <div className="font-bold text-gray-700">開放營業日別（可複選）</div>
                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newConfig.weekday_enabled !== false}
                      onChange={(e) => setNewConfig(prev => ({ ...prev, weekday_enabled: e.target.checked }))}
                      className="w-4 h-4 accent-[#8B5B43]"
                    />
                    <span className="font-bold text-gray-800">一般平日</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newConfig.holiday_enabled !== false}
                      onChange={(e) => setNewConfig(prev => ({ ...prev, holiday_enabled: e.target.checked }))}
                      className="w-4 h-4 accent-[#8B5B43]"
                    />
                    <span className="font-bold text-gray-800">一般假日</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(newConfig.self_enabled)}
                      onChange={(e) => setNewConfig(prev => ({ ...prev, self_enabled: e.target.checked }))}
                      className="w-4 h-4 accent-[#8B5B43]"
                    />
                    <span className="font-bold text-[#8B5B43]">半自助日</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-600 font-bold mb-1">平日優惠時租（選填）</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="留空沿用原價"
                    value={newConfig.weekday_hourly_rate}
                    onChange={(e) => setNewConfig(prev => ({ ...prev, weekday_hourly_rate: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-gray-600 font-bold mb-1">平日優惠日上限（選填）</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="留空沿用原價"
                    value={newConfig.weekday_daily_cap}
                    onChange={(e) => setNewConfig(prev => ({ ...prev, weekday_daily_cap: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-gray-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-gray-500 font-bold hover:bg-gray-100 rounded-xl"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white font-bold rounded-xl shadow-sm"
                >
                  確認建立
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmPanel
        isOpen={Boolean(deleteConfirmTarget)}
        onClose={() => setDeleteConfirmTarget(null)}
        onConfirm={handleConfirmDeleteConfig}
        title="刪除設備規格"
        message={`確定要刪除規格「${deleteConfirmTarget?.name}」嗎？此操作不可復原。`}
        confirmText="確認刪除"
        cancelText="取消"
        danger={true}
      />
    </div>
  );
}
