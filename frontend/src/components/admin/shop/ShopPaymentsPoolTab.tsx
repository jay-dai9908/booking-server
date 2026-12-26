import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Sparkles, Store } from 'lucide-react';
import type {
  AdminAccountPoolResponse,
  OneTimeAccountPoolItem,
  PaymentMethodConfigItem
} from '@shared/types/shop.js';
import {
  batchImportAccountPool,
  getAdminAccountPool,
  getAdminPaymentMethods,
  updateAdminPaymentMethod,
  updateAdminShopGlobalSettings
} from '../../../api/shop';
import type { BeadColorEntry } from '../../../utils/mardBeadColors';
import {
  DEFAULT_SHOP_SETTINGS,
  getShopErrorMessage,
  parseBankAccounts,
  type PaymentMethodEditDraft,
  type ShopSettingsForm,
  type ShowToastFn
} from './shopTypes';
import { ShopAccountPoolCard } from './ShopAccountPoolCard';

interface ShopPaymentsPoolTabProps {
  showToast: ShowToastFn;
  onBeadColorsLoaded?: (customColors: BeadColorEntry[]) => void;
}

export function ShopPaymentsPoolTab({ showToast, onBeadColorsLoaded }: ShopPaymentsPoolTabProps) {
  const [accountPool, setAccountPool] = useState<OneTimeAccountPoolItem[]>([]);
  const [poolSummary, setPoolSummary] = useState<AdminAccountPoolResponse['summary']>({
    total: 0,
    available: 0,
    assigned: 0,
    used: 0
  });
  const [batchImportText, setBatchImportText] = useState('');
  const [importingPool, setImportingPool] = useState(false);

  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfigItem[]>([]);
  const [shopSettings, setShopSettings] = useState<ShopSettingsForm>(DEFAULT_SHOP_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [editingPaymentMethods, setEditingPaymentMethods] = useState<Record<number, PaymentMethodEditDraft>>({});
  const [savingPaymentId, setSavingPaymentId] = useState<number | null>(null);

  const fetchAccountPool = useCallback(async () => {
    try {
      const data = await getAdminAccountPool();
      setAccountPool(data.pool || []);
      setPoolSummary(data.summary || {});
    } catch (err) {
      console.error('Failed to fetch account pool:', err);
    }
  }, []);

  const fetchPaymentSettings = useCallback(async () => {
    try {
      const data = await getAdminPaymentMethods();
      setPaymentMethods(data.payment_methods || []);
      const loadedSettings = (data.settings || {}) as Partial<ShopSettingsForm>;
      setShopSettings((prev) => ({
        ...prev,
        ...loadedSettings
      }));
      if (Array.isArray(loadedSettings.bead_colors_json)) {
        onBeadColorsLoaded?.(loadedSettings.bead_colors_json);
      }
    } catch (err) {
      console.error('Failed to fetch payment settings:', err);
    }
  }, [onBeadColorsLoaded]);

  useEffect(() => {
    void fetchAccountPool();
    void fetchPaymentSettings();
  }, [fetchAccountPool, fetchPaymentSettings]);

  const handleBatchImportPool = async () => {
    if (!batchImportText.trim()) return;
    setImportingPool(true);
    try {
      const res = await batchImportAccountPool({ text_lines: batchImportText });
      showToast(res.message || '匯入成功！', 'success');
      setBatchImportText('');
      await fetchAccountPool();
    } catch (err) {
      showToast('批次匯入失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setImportingPool(false);
    }
  };

  const handleSaveShopSettings = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateAdminShopGlobalSettings(shopSettings);
      showToast('預購商城設定已成功儲存！', 'success');
      await fetchPaymentSettings();
    } catch (err) {
      showToast('儲存設定失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTogglePaymentMethod = async (method: PaymentMethodConfigItem) => {
    try {
      await updateAdminPaymentMethod(method.id, { is_enabled: !method.is_enabled });
      await fetchPaymentSettings();
    } catch {
      showToast('切換付款方式失敗', 'error');
    }
  };

  const handleUpdatePaymentMethodField = <K extends keyof PaymentMethodEditDraft>(
    methodId: number,
    field: K,
    value: PaymentMethodEditDraft[K]
  ) => {
    setEditingPaymentMethods((prev) => ({
      ...prev,
      [methodId]: {
        ...(prev[methodId] || {}),
        [field]: value
      }
    }));
  };

  const handleSavePaymentMethodConfig = async (method: PaymentMethodConfigItem) => {
    const editData = editingPaymentMethods[method.id] || {};
    const displayInstructions =
      editData.display_instructions !== undefined ? editData.display_instructions : method.display_instructions;
    const enabledForShop =
      editData.enabled_for_shop !== undefined ? Boolean(editData.enabled_for_shop) : method.enabled_for_shop !== false;
    const enabledForSelfService =
      editData.enabled_for_self_service !== undefined
        ? Boolean(editData.enabled_for_self_service)
        : method.enabled_for_self_service !== false;

    const existingBanks = parseBankAccounts(method.bank_accounts_json);
    const firstBank = existingBanks[0] || {};
    let bankAccounts = method.bank_accounts_json;
    if (
      editData.bank_account_number !== undefined ||
      editData.bank_name !== undefined ||
      editData.bank_code !== undefined ||
      editData.bank_account_name !== undefined
    ) {
      bankAccounts = [
        {
          bank_name: editData.bank_name !== undefined ? editData.bank_name : firstBank.bank_name || '',
          bank_code: editData.bank_code !== undefined ? editData.bank_code : firstBank.bank_code || '',
          account: editData.bank_account_number !== undefined ? editData.bank_account_number : firstBank.account || '',
          account_name:
            editData.bank_account_name !== undefined ? editData.bank_account_name : firstBank.account_name || ''
        }
      ];
    }

    setSavingPaymentId(method.id);
    try {
      await updateAdminPaymentMethod(method.id, {
        display_instructions: displayInstructions,
        bank_accounts_json: bankAccounts,
        enabled_for_shop: enabledForShop,
        enabled_for_self_service: enabledForSelfService
      });
      showToast(`「${method.name}」設定已成功儲存！`, 'success');
      await fetchPaymentSettings();
    } catch (err) {
      showToast('儲存付款方式失敗：' + getShopErrorMessage(err), 'error');
    } finally {
      setSavingPaymentId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="px-4 py-2.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs text-[#6D5D52]">
        這裡是<strong className="text-[#3E332B]">顧客線上預購</strong>付訂金的方式（含帳號池、銀行帳號、說明文字）。櫃檯結帳的付款方式在『系統設定』。
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ShopAccountPoolCard
          accountPool={accountPool}
          poolSummary={poolSummary}
          batchImportText={batchImportText}
          onBatchImportTextChange={setBatchImportText}
          importingPool={importingPool}
          onBatchImportPool={() => void handleBatchImportPool()}
        />

        <div className="space-y-6">
          <div className="bg-white rounded-2xl p-6 border border-[#E8DEC8] shadow-xs space-y-4">
            <h3 className="text-base font-black text-[#3E332B] flex items-center gap-2">
              <Store className="w-4 h-4 text-[#8B5B43]" />
              <span>多元付款方式開關與前台說明文案</span>
            </h3>

            <div className="space-y-4">
              {paymentMethods.map((method) => {
                const editData = editingPaymentMethods[method.id] || {};
                const currentInstructions =
                  editData.display_instructions !== undefined
                    ? editData.display_instructions || ''
                    : method.display_instructions || '';

                const existingBanks = parseBankAccounts(method.bank_accounts_json);
                const firstBank = existingBanks[0] || {};
                const currentBankName = editData.bank_name !== undefined ? editData.bank_name : firstBank.bank_name || '';
                const currentBankCode = editData.bank_code !== undefined ? editData.bank_code : firstBank.bank_code || '';
                const currentAccountNumber =
                  editData.bank_account_number !== undefined ? editData.bank_account_number : firstBank.account || '';
                const currentAccountName =
                  editData.bank_account_name !== undefined ? editData.bank_account_name : firstBank.account_name || '';

                const isSelfCash = method.method_type === 'SELF_CASH' || method.code === 'self_cash';
                const isBankOrEwallet =
                  !isSelfCash &&
                  (method.code === 'bank_transfer' || method.code === 'jkopay' || existingBanks.length > 0);
                const enabledForShop =
                  editData.enabled_for_shop !== undefined
                    ? Boolean(editData.enabled_for_shop)
                    : method.enabled_for_shop !== false;
                const enabledForSelfService =
                  editData.enabled_for_self_service !== undefined
                    ? Boolean(editData.enabled_for_self_service)
                    : method.enabled_for_self_service !== false;
                const isSaving = savingPaymentId === method.id;

                return (
                  <div key={method.id} className="p-4 bg-[#FAF7F2] rounded-2xl border border-[#E8DEC8] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E8DEC8]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-sm text-[#3E332B]">{method.name}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-white border border-[#E8DEC8] text-[#8C8279] font-mono">
                          {method.code}
                        </span>
                        {enabledForShop && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-bold">
                            商城
                          </span>
                        )}
                        {enabledForSelfService && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold">
                            半自助
                          </span>
                        )}
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#6D5D52]">
                        <span>{method.is_enabled ? '已啟用' : '已停用'}</span>
                        <input
                          type="checkbox"
                          checked={method.is_enabled}
                          onChange={() => void handleTogglePaymentMethod(method)}
                          className="w-4 h-4 accent-[#8B5B43] cursor-pointer"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#57493E] bg-white px-3 py-2 rounded-xl border border-[#E8DEC8]">
                      <span className="font-bold text-[#6D5D52]">適用通路（按下方儲存按鈕生效）：</span>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          data-testid={`pm-scope-shop-${method.code}`}
                          checked={enabledForShop}
                          onChange={(e) => handleUpdatePaymentMethodField(method.id, 'enabled_for_shop', e.target.checked)}
                          className="w-4 h-4 accent-[#8B5B43] cursor-pointer"
                        />
                        <span>商城預購可用</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          data-testid={`pm-scope-self-${method.code}`}
                          checked={enabledForSelfService}
                          onChange={(e) =>
                            handleUpdatePaymentMethodField(method.id, 'enabled_for_self_service', e.target.checked)
                          }
                          className="w-4 h-4 accent-[#8B5B43] cursor-pointer"
                        />
                        <span>半自助日可用</span>
                      </label>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#6D5D52] mb-1">
                        前台下單頁面說明文字：
                      </label>
                      <textarea
                        rows={2}
                        value={currentInstructions}
                        onChange={(e) =>
                          handleUpdatePaymentMethodField(method.id, 'display_instructions', e.target.value)
                        }
                        placeholder="請輸入給顧客看的付款說明..."
                        className="w-full p-2.5 bg-white border border-[#E8DEC8] rounded-xl text-xs font-medium outline-none focus:border-[#8B5B43] text-[#3E332B]"
                      />
                    </div>

                    {isBankOrEwallet && (
                      <div className="space-y-2 pt-1 border-t border-[#E8DEC8]/60">
                        <span className="text-[11px] font-bold text-[#8B5B43] block">
                          收款銀行 / 電支帳號資訊（若多組前台將展示）：
                        </span>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-[10px] text-[#8C8279] block mb-0.5">銀行 / 機構名稱</span>
                            <input
                              type="text"
                              value={currentBankName}
                              onChange={(e) => handleUpdatePaymentMethodField(method.id, 'bank_name', e.target.value)}
                              placeholder="例如: 國泰世華銀行"
                              className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs outline-none"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-[#8C8279] block mb-0.5">總行代碼</span>
                            <input
                              type="text"
                              value={currentBankCode}
                              onChange={(e) => handleUpdatePaymentMethodField(method.id, 'bank_code', e.target.value)}
                              placeholder="例如: 013"
                              className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs outline-none font-mono"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-[#8C8279] block mb-0.5">銀行帳號</span>
                            <input
                              type="text"
                              value={currentAccountNumber}
                              onChange={(e) =>
                                handleUpdatePaymentMethodField(method.id, 'bank_account_number', e.target.value)
                              }
                              placeholder="例如: 013-123456789012"
                              className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs outline-none font-mono font-bold"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-[#8C8279] block mb-0.5">戶名</span>
                            <input
                              type="text"
                              value={currentAccountName}
                              onChange={(e) =>
                                handleUpdatePaymentMethodField(method.id, 'bank_account_name', e.target.value)
                              }
                              placeholder="例如: 拾光製所工作室"
                              className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        data-testid={`pm-save-btn-${method.code}`}
                        disabled={isSaving}
                        onClick={() => void handleSavePaymentMethodConfig(method)}
                        className="px-3.5 py-1.5 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold transition shadow-2xs flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isSaving ? '儲存中...' : `儲存「${method.name}」設定`}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleSaveShopSettings}
            className="bg-white rounded-2xl p-6 border border-[#E8DEC8] shadow-xs space-y-4"
          >
            <h3 className="text-base font-black text-[#3E332B] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8B5B43]" />
              <span>預購全域營運設定</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2 bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8DEC8] flex items-center justify-between">
                <div>
                  <span className="font-bold text-xs text-[#3E332B] block">
                    前台預約頁面頂部顯示「🛍️ 商品預購」按鈕
                  </span>
                  <span className="text-[11px] text-[#8C8279] block mt-0.5">
                    關閉時，顧客預約頁頂部將不顯示商品預購入口按鈕（節省手機版頂部空間，避免按鈕重疊擠壓）
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={shopSettings.show_shop_button !== false}
                    onChange={(e) => setShopSettings((prev) => ({ ...prev, show_shop_button: e.target.checked }))}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#8B5B43]"></div>
                </label>
              </div>

              <div>
                <label className="block font-bold text-[#6D5D52] mb-1">訂金付款期限（天數，預設 2 天）：</label>
                <input
                  type="number"
                  min="1"
                  max="14"
                  value={shopSettings.shop_deposit_deadline_days}
                  onChange={(e) =>
                    setShopSettings((prev) => ({ ...prev, shop_deposit_deadline_days: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-[#6D5D52] mb-1">官方對帳 LINE 連結：</label>
                <input
                  type="text"
                  value={shopSettings.official_line_url || ''}
                  onChange={(e) => setShopSettings((prev) => ({ ...prev, official_line_url: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-medium outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-[#6D5D52] mb-1">預設預計到貨說明文案：</label>
                <input
                  type="text"
                  value={shopSettings.shop_default_arrival_note || ''}
                  onChange={(e) =>
                    setShopSettings((prev) => ({ ...prev, shop_default_arrival_note: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-medium outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="px-6 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold transition shadow-xs"
              >
                {savingSettings ? '儲存中...' : '儲存全域設定'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
