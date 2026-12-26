import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingBag,
  Package,
  CreditCard,
  Search,
  RefreshCw,
  Clock,
  Send,
  Plus,
  Edit2,
  Trash2,
  Sparkles,
  Store,
  Check,
  X,
  Palette,
  Image as ImageIcon,
  Upload,
  AlertCircle,
  ClipboardList,
  Landmark,
  BarChart3,
  Bell,
  MessageSquare,
  Calendar,
  Pencil
} from 'lucide-react';
import api from '../../api/axios';
import { format } from 'date-fns';
import {
  MARD_SERIES_INFO,
  getMergedBeadColors,
  getContrastTextColor,
  getBeadSwatchStyle
} from '../../utils/mardBeadColors';
import ConfirmPanel from '../../components/admin/ConfirmPanel';

export default function ShopAdminPage() {
  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'payments' | 'products' | 'bead_colors'

  // Toast & Confirm State
  const [toast, setToast] = useState(null); // { message, type }
  const toastTimerRef = useRef(null);
  const showToast = (message, type = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  };
  const [confirmDialog, setConfirmDialog] = useState(null); // { title, message, confirmText, danger, onConfirm }

  // Tab 1: Orders
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderPaymentStatusFilter, setOrderPaymentStatusFilter] = useState('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderOverdueOnly, setOrderOverdueOnly] = useState(false);
  const [orderPage, setOrderPage] = useState(1);
  const [orderTotalCount, setOrderTotalCount] = useState(0);
  const [orderTotalPages, setOrderTotalPages] = useState(1);
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);

  // Modals
  const [verifyModalOrder, setVerifyModalOrder] = useState(null);
  const [verifyPaidAmount, setVerifyPaidAmount] = useState('');
  const [verifyMethod, setVerifyMethod] = useState('transfer');
  const [verifyCashReceived, setVerifyCashReceived] = useState('');
  const [verifyIsFullPayment, setVerifyIsFullPayment] = useState(false);
  const [verifySendLine, setVerifySendLine] = useState(true);
  const [verifyNotFoundConfirm, setVerifyNotFoundConfirm] = useState(false);
  const [verifyNotFoundNote, setVerifyNotFoundNote] = useState('');
  const [verifyNotFoundSubmitting, setVerifyNotFoundSubmitting] = useState(false);
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const verifyBatchIdRef = useRef(null);

  const [collectModalOrder, setCollectModalOrder] = useState(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState('cash');
  const [collectCashReceived, setCollectCashReceived] = useState('');
  const [collectSubmitting, setCollectSubmitting] = useState(false);
  const collectBatchIdRef = useRef(null);
  const [storePaymentMethods, setStorePaymentMethods] = useState([
    { key: 'cash', label: '現金' },
    { key: 'linepay', label: 'LINE Pay' },
    { key: 'transfer', label: '銀行轉帳' },
    { key: 'card', label: '信用卡' }
  ]);

  const [wishReplyOrder, setWishReplyOrder] = useState(null);
  const [wishReplyText, setWishReplyText] = useState('');

  const [releasePoolOrder, setReleasePoolOrder] = useState(null);
  const [releasePoolNote, setReleasePoolNote] = useState('');
  const [releasingPool, setReleasingPool] = useState(false);

  const [cancelModalOrder, setCancelModalOrder] = useState(null);
  const [cancelRefundAmount, setCancelRefundAmount] = useState('0');
  const [cancelRefundMethod, setCancelRefundMethod] = useState('cash');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  const [arrivalDateOrder, setArrivalDateOrder] = useState(null);
  const [arrivalDateText, setArrivalDateText] = useState('');
  const [showPickingModal, setShowPickingModal] = useState(false);

  // Tab 2: Payments & Account Pool
  const [accountPool, setAccountPool] = useState([]);
  const [poolSummary, setPoolSummary] = useState({ total: 0, available: 0, assigned: 0, used: 0 });
  const [batchImportText, setBatchImportText] = useState('');
  const [importingPool, setImportingPool] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [shopSettings, setShopSettings] = useState({
    show_shop_button: true,
    shop_deposit_deadline_days: 2,
    shop_default_arrival_note: '',
    shop_enable_shipping: false,
    shop_shipping_fee: 60,
    official_line_url: 'https://lin.ee/vsZhRW5',
    bead_colors_json: []
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Tab 3: Products
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [editProductModal, setEditProductModal] = useState(null); // null or product object
  const [newImageUrlInput, setNewImageUrlInput] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  // Tab 4: Bead Colors Management (291 -> 302+ colors)
  const [adminColorSeriesFilter, setAdminColorSeriesFilter] = useState('ALL');
  const [adminColorSearch, setAdminColorSearch] = useState('');
  const [editingColorModal, setEditingColorModal] = useState(null); // { code, series, hex, name, effect, is_available, isNew }
  const [savingColor, setSavingColor] = useState(false);

  useEffect(() => {
    if (activeTab === 'orders') {
      fetchAdminOrders();
      fetchStorePaymentMethods();
      fetchPaymentSettings();
    }
    if (activeTab === 'payments') {
      fetchAccountPool();
      fetchPaymentSettings();
    }
    if (activeTab === 'products') fetchAdminProducts();
    if (activeTab === 'bead_colors') {
      fetchPaymentSettings();
      fetchAdminProducts();
    }
  }, [activeTab]);

  useEffect(() => {
    if (showPickingModal) {
      fetchPaymentSettings();
    }
  }, [showPickingModal]);

  useEffect(() => {
    const handleAdminDataUpdated = () => {
      if (activeTab === 'orders') fetchAdminOrders();
    };
    window.addEventListener('admin-data-updated', handleAdminDataUpdated);
    return () => window.removeEventListener('admin-data-updated', handleAdminDataUpdated);
  }, [activeTab, orderSearch, orderPaymentStatusFilter, orderStatusFilter, orderOverdueOnly, orderPage]);

  // Orders handlers
  const fetchAdminOrders = async (overrides = {}) => {
    try {
      setLoadingOrders(true);
      const nextSearch = overrides.search !== undefined ? overrides.search : orderSearch;
      const nextPayStatus = overrides.payment_status !== undefined ? overrides.payment_status : orderPaymentStatusFilter;
      const nextOrdStatus = overrides.order_status !== undefined ? overrides.order_status : orderStatusFilter;
      const nextOverdue = overrides.overdue !== undefined ? overrides.overdue : orderOverdueOnly;
      const nextPage = overrides.page !== undefined ? overrides.page : orderPage;

      const res = await api.get('/shop/admin/orders', {
        params: {
          search: nextSearch,
          payment_status: nextPayStatus,
          order_status: nextOrdStatus,
          overdue: nextOverdue ? '1' : undefined,
          page: nextPage,
          limit: 30
        }
      });
      setOrders(res.data.orders || []);
      setOrderTotalCount(res.data.totalCount ?? (res.data.orders || []).length);
      setOrderPage(res.data.page ?? nextPage);
      setOrderTotalPages(res.data.totalPages ?? 1);
      setSelectedOrderIds([]);
    } catch (err) {
      console.error('Failed to fetch admin orders:', err);
    } finally {
      setLoadingOrders(false);
    }
  };

  const fetchStorePaymentMethods = async () => {
    try {
      const res = await api.get('/global-settings');
      const raw = res.data?.payment_methods_json;
      if (Array.isArray(raw) && raw.length > 0) {
        const list = raw
          .filter(m => String(m.key || m.code || '').toLowerCase() !== 'pass')
          .filter(m => {
            const k = String(m.key || m.code || '').toLowerCase();
            return k === 'cash' ? true : Boolean(m.enabled);
          })
          .map(m => ({ key: m.key || m.code, label: m.label || m.name || m.key || m.code }));
        if (list.length > 0) setStorePaymentMethods(list);
      }
    } catch (err) {
      console.error('Failed to fetch global payment methods:', err);
    }
  };

  const genShopBatchId = (prefix) => (
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const handleVerifyPaymentSubmit = async () => {
    if (!verifyModalOrder || verifySubmitting || verifyNotFoundSubmitting) return;
    setVerifySubmitting(true);
    try {
      if (!verifyBatchIdRef.current) {
        verifyBatchIdRef.current = genShopBatchId('sv');
      }
      const amtNum = parseInt(verifyPaidAmount, 10);
      const balance = Math.max(0, verifyModalOrder.balance_amount ?? (verifyModalOrder.total_amount - (verifyModalOrder.paid_amount || 0)));
      const finalAmt = verifyIsFullPayment ? balance : (Number.isInteger(amtNum) && amtNum > 0 ? amtNum : Math.min(balance, verifyModalOrder.deposit_required));
      await api.patch(`/shop/admin/orders/${verifyModalOrder.id}/verify-payment`, {
        amount: finalAmt,
        method: verifyMethod || 'transfer',
        cash_received: verifyMethod === 'cash' && verifyCashReceived !== '' ? parseInt(verifyCashReceived, 10) : undefined,
        client_batch_id: verifyBatchIdRef.current,
        is_full_payment: verifyIsFullPayment,
        send_line_notification: verifySendLine
      });
      verifyBatchIdRef.current = null;
      setVerifyModalOrder(null);
      setVerifyNotFoundConfirm(false);
      setVerifyNotFoundNote('');
      fetchAdminOrders();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
    } catch (err) {
      showToast('對帳確認失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setVerifySubmitting(false);
    }
  };

  const handleVerifyNotFoundSubmit = async (e) => {
    e.preventDefault();
    if (!verifyModalOrder || !verifyNotFoundNote.trim() || verifySubmitting || verifyNotFoundSubmitting) return;
    setVerifyNotFoundSubmitting(true);
    try {
      const res = await api.patch(`/shop/admin/orders/${verifyModalOrder.id}/verify-payment`, {
        no_payment_found: true,
        note: verifyNotFoundNote.trim()
      });
      showToast(res.data?.message || '已標記為「已對帳・查無入帳」', 'info');
      verifyBatchIdRef.current = null;
      setVerifyModalOrder(null);
      setVerifyNotFoundConfirm(false);
      setVerifyNotFoundNote('');
      fetchAdminOrders();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
    } catch (err) {
      showToast('標記查無入帳失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setVerifyNotFoundSubmitting(false);
    }
  };

  const handleCollectBalanceSubmit = async () => {
    if (!collectModalOrder || collectSubmitting) return;
    try {
      setCollectSubmitting(true);
      if (!collectBatchIdRef.current) {
        collectBatchIdRef.current = genShopBatchId('sc');
      }
      const amtNum = parseInt(collectAmount, 10);
      await api.post(`/shop/admin/orders/${collectModalOrder.id}/collect`, {
        amount: amtNum,
        method: collectMethod || 'cash',
        cash_received: collectMethod === 'cash' && collectCashReceived !== '' ? parseInt(collectCashReceived, 10) : undefined,
        client_batch_id: collectBatchIdRef.current
      });
      collectBatchIdRef.current = null;
      setCollectModalOrder(null);
      fetchAdminOrders();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
      showToast('尾款收款完成！');
    } catch (err) {
      showToast('收尾款失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setCollectSubmitting(false);
    }
  };

  const handleWishReplySubmit = async () => {
    if (!wishReplyOrder) return;
    try {
      await api.patch(`/shop/admin/orders/${wishReplyOrder.id}`, {
        wish_reply: wishReplyText.trim() || null
      });
      setWishReplyOrder(null);
      fetchAdminOrders();
    } catch (err) {
      showToast('儲存許願回覆失敗：' + (err.response?.data?.error || err.message), 'error');
    }
  };

  const handleArrivalDateSubmit = async () => {
    if (!arrivalDateOrder) return;
    try {
      await api.patch(`/shop/admin/orders/${arrivalDateOrder.id}`, {
        estimated_arrival: arrivalDateText.trim() || null
      });
      setArrivalDateOrder(null);
      fetchAdminOrders();
    } catch (err) {
      showToast('更新預計到貨日失敗：' + (err.response?.data?.error || err.message), 'error');
    }
  };

  const handleNotifyArrival = (orderIds) => {
    if (!orderIds || orderIds.length === 0) return;
    setConfirmDialog({
      title: '發送到貨通知',
      message: `確定要向選取的 ${orderIds.length} 筆訂單發送「商品到貨 LINE 取件通知」嗎？`,
      confirmText: '發送通知',
      danger: false,
      onConfirm: async () => {
        try {
          const res = await api.post('/shop/admin/orders/notify-arrival', { order_ids: orderIds });
          showToast(res.data?.message || '到貨通知已成功推播！', 'success');
          fetchAdminOrders();
          window.dispatchEvent(new CustomEvent('admin-data-updated'));
        } catch (err) {
          showToast('發送到貨通知失敗：' + (err.response?.data?.error || err.message), 'error');
        }
      }
    });
  };

  const handleMarkPickedUp = (orderId) => {
    setConfirmDialog({
      title: '確認現場取貨',
      message: '確定顧客已完成現場取貨嗎？取貨完成後若含有贈品卡將自動發放至會員帳號！',
      confirmText: '確認取貨',
      danger: false,
      onConfirm: async () => {
        try {
          await api.patch(`/shop/admin/orders/${orderId}`, {
            order_status: 'picked_up'
          });
          fetchAdminOrders();
          window.dispatchEvent(new CustomEvent('admin-data-updated'));
        } catch (err) {
          showToast('更新取貨狀態失敗：' + (err.response?.data?.error || err.message), 'error');
        }
      }
    });
  };

  const handleCancelOrder = (order) => {
    const paidAmt = order.paid_amount || 0;
    const defaultMethod = storePaymentMethods[0]?.key || 'cash';
    setCancelModalOrder(order);
    setCancelRefundAmount(String(paidAmt));
    setCancelRefundMethod(defaultMethod);
    setCancelReason('');
  };

  const handleConfirmCancelOrder = async (e) => {
    e.preventDefault();
    if (!cancelModalOrder) return;
    const paidAmt = cancelModalOrder.paid_amount || 0;
    const body = { reason: cancelReason.trim() };
    if (paidAmt > 0) {
      const parsed = Number(cancelRefundAmount);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > paidAmt) {
        showToast(`退款金額須為 0 到 ${paidAmt} 之間的整數`, 'error');
        return;
      }
      if (parsed < paidAmt && !cancelReason.trim()) {
        showToast('部分退款或不退款請填寫原因', 'error');
        return;
      }
      body.refund_amount = parsed;
      if (parsed > 0) {
        body.refund_method = cancelRefundMethod || 'cash';
      }
    }

    setCancelSubmitting(true);
    try {
      const res = await api.post(`/shop/admin/orders/${cancelModalOrder.id}/cancel`, body);
      showToast(res.data?.message || '訂單已取消', 'success');
      setCancelModalOrder(null);
      fetchAdminOrders();
      fetchAccountPool();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
    } catch (err) {
      showToast('取消訂單失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleConfirmReleasePool = async (e) => {
    e.preventDefault();
    if (!releasePoolOrder || !releasePoolNote.trim()) return;
    setReleasingPool(true);
    try {
      const res = await api.post(`/shop/admin/orders/${releasePoolOrder.id}/release-account`, {
        note: releasePoolNote.trim()
      });
      showToast(res.data?.message || '已釋放收款帳號回帳號池', 'success');
      setReleasePoolOrder(null);
      setReleasePoolNote('');
      fetchAdminOrders();
      fetchAccountPool();
      window.dispatchEvent(new CustomEvent('admin-data-updated'));
    } catch (err) {
      showToast('釋放收款帳號失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setReleasingPool(false);
    }
  };

  // Payments & Account Pool handlers
  const fetchAccountPool = async () => {
    try {
      const res = await api.get('/shop/admin/account-pool');
      setAccountPool(res.data.pool || []);
      setPoolSummary(res.data.summary || {});
    } catch (err) {
      console.error('Failed to fetch account pool:', err);
    }
  };

  const fetchPaymentSettings = async () => {
    try {
      const res = await api.get('/shop/admin/payment-methods');
      setPaymentMethods(res.data.payment_methods || []);
      setShopSettings(prev => ({
        ...prev,
        ...(res.data.settings || {})
      }));
    } catch (err) {
      console.error('Failed to fetch payment settings:', err);
    }
  };

  const handleBatchImportPool = async () => {
    if (!batchImportText.trim()) return;
    setImportingPool(true);
    try {
      const res = await api.post('/shop/admin/account-pool/batch', {
        text_lines: batchImportText
      });
      showToast(res.data?.message || '匯入成功！', 'success');
      setBatchImportText('');
      fetchAccountPool();
    } catch (err) {
      showToast('批次匯入失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setImportingPool(false);
    }
  };

  const handleSaveShopSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.post('/shop/admin/settings', shopSettings);
      showToast('預購商城設定已成功儲存！', 'success');
      fetchPaymentSettings();
    } catch (err) {
      showToast('儲存設定失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTogglePaymentMethod = async (method) => {
    try {
      await api.put(`/shop/admin/payment-methods/${method.id}`, {
        is_enabled: !method.is_enabled
      });
      fetchPaymentSettings();
    } catch (err) {
      showToast('切換付款方式失敗', 'error');
    }
  };

  const [editingPaymentMethods, setEditingPaymentMethods] = useState({});
  const [savingPaymentId, setSavingPaymentId] = useState(null);

  const handleUpdatePaymentMethodField = (methodId, field, value) => {
    setEditingPaymentMethods(prev => ({
      ...prev,
      [methodId]: {
        ...(prev[methodId] || {}),
        [field]: value
      }
    }));
  };

  const handleSavePaymentMethodConfig = async (method) => {
    const editData = editingPaymentMethods[method.id] || {};
    const displayInstructions =
      editData.display_instructions !== undefined
        ? editData.display_instructions
        : method.display_instructions;
    const enabledForShop =
      editData.enabled_for_shop !== undefined
        ? Boolean(editData.enabled_for_shop)
        : method.enabled_for_shop !== false;
    const enabledForSelfService =
      editData.enabled_for_self_service !== undefined
        ? Boolean(editData.enabled_for_self_service)
        : method.enabled_for_self_service !== false;

    let bankAccounts = method.bank_accounts_json;
    if (
      editData.bank_account_number !== undefined ||
      editData.bank_name !== undefined ||
      editData.bank_code !== undefined ||
      editData.bank_account_name !== undefined
    ) {
      bankAccounts = [
        {
          bank_name:
            editData.bank_name !== undefined
              ? editData.bank_name
              : method.bank_accounts_json?.[0]?.bank_name || '',
          bank_code:
            editData.bank_code !== undefined
              ? editData.bank_code
              : method.bank_accounts_json?.[0]?.bank_code || '',
          account:
            editData.bank_account_number !== undefined
              ? editData.bank_account_number
              : method.bank_accounts_json?.[0]?.account || '',
          account_name:
            editData.bank_account_name !== undefined
              ? editData.bank_account_name
              : method.bank_accounts_json?.[0]?.account_name || ''
        }
      ];
    }

    setSavingPaymentId(method.id);
    try {
      await api.put(`/shop/admin/payment-methods/${method.id}`, {
        display_instructions: displayInstructions,
        bank_accounts_json: bankAccounts,
        enabled_for_shop: enabledForShop,
        enabled_for_self_service: enabledForSelfService
      });
      showToast(`「${method.name}」設定已成功儲存！`, 'success');
      fetchPaymentSettings();
    } catch (err) {
      showToast('儲存付款方式失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setSavingPaymentId(null);
    }
  };

  // Products handlers
  const fetchAdminProducts = async () => {
    try {
      setLoadingProducts(true);
      const res = await api.get('/shop/admin/products');
      setProducts(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to fetch admin products:', err);
    } finally {
      setLoadingProducts(false);
    }
  };

  // Compress uploaded image client-side to WebP/JPEG DataURL (max 1000px)
  const compressImageFile = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const MAX_DIM = 1000;
          let width = img.width;
          let height = img.height;
          if (width > MAX_DIM || height > MAX_DIM) {
            if (width > height) {
              height = Math.round((height * MAX_DIM) / width);
              width = MAX_DIM;
            } else {
              width = Math.round((width * MAX_DIM) / height);
              height = MAX_DIM;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/webp', 0.82);
          resolve(dataUrl);
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleProductFileSelect = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingImage(true);
    try {
      const compressedList = [];
      for (const file of files) {
        const dataUrl = await compressImageFile(file);
        compressedList.push(dataUrl);
      }
      setEditProductModal(prev => {
        const existingImgs = Array.isArray(prev.images_json)
          ? [...prev.images_json]
          : prev.image_url
            ? [prev.image_url]
            : [];
        const merged = [...existingImgs, ...compressedList];
        return {
          ...prev,
          images_json: merged,
          image_url: merged[0] || ''
        };
      });
    } catch (err) {
      showToast('處理圖片失敗，請重試', 'error');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleAddExternalImageUrl = () => {
    const clean = newImageUrlInput.trim();
    if (!clean) return;
    setEditProductModal(prev => {
      const existingImgs = Array.isArray(prev.images_json)
        ? [...prev.images_json]
        : prev.image_url
          ? [prev.image_url]
          : [];
      const merged = existingImgs.includes(clean) ? existingImgs : [...existingImgs, clean];
      return {
        ...prev,
        images_json: merged,
        image_url: merged[0] || ''
      };
    });
    setNewImageUrlInput('');
  };

  const handleRemoveProductImage = (idxToRemove) => {
    setEditProductModal(prev => {
      const existingImgs = Array.isArray(prev.images_json)
        ? [...prev.images_json]
        : prev.image_url
          ? [prev.image_url]
          : [];
      const nextImgs = existingImgs.filter((_, i) => i !== idxToRemove);
      return {
        ...prev,
        images_json: nextImgs,
        image_url: nextImgs[0] || null
      };
    });
  };

  const handleSetPrimaryProductImage = (idx) => {
    setEditProductModal(prev => {
      const existingImgs = Array.isArray(prev.images_json)
        ? [...prev.images_json]
        : prev.image_url
          ? [prev.image_url]
          : [];
      if (!existingImgs[idx]) return prev;
      const target = existingImgs[idx];
      const rest = existingImgs.filter((_, i) => i !== idx);
      const nextImgs = [target, ...rest];
      return {
        ...prev,
        images_json: nextImgs,
        image_url: nextImgs[0]
      };
    });
  };

  const handleSaveProduct = async (productData) => {
    try {
      if (productData.id) {
        await api.put(`/shop/admin/products/${productData.id}`, productData);
      } else {
        await api.post('/shop/admin/products', productData);
      }
      setEditProductModal(null);
      fetchAdminProducts();
    } catch (err) {
      showToast('儲存商品失敗：' + (err.response?.data?.error || err.message), 'error');
    }
  };

  const handleQuickUpdateBeadsDiscountMode = async (mode) => {
    const beadsProd = products.find(p => p.category === 'beads');
    if (!beadsProd) return;
    try {
      await api.put(`/shop/admin/products/${beadsProd.id}`, {
        tier_discount_mode: mode
      });
      fetchAdminProducts();
    } catch (err) {
      showToast('切換階梯優惠計算模式失敗', 'error');
    }
  };

  // Bead Colors Management Logic
  const allMergedBeadColors = useMemo(() => {
    return getMergedBeadColors(shopSettings.bead_colors_json || []);
  }, [shopSettings.bead_colors_json]);

  const adminSeriesTabs = useMemo(() => {
    const existingKeys = new Set(MARD_SERIES_INFO.map(s => s.key));
    const extraSeries = [];
    for (const c of allMergedBeadColors) {
      if (c.series && !existingKeys.has(c.series)) {
        existingKeys.add(c.series);
        extraSeries.push({
          id: c.series,
          key: c.series,
          shortLabel: `${c.series}系`,
          label: `${c.series}系列 (擴充)`
        });
      }
    }
    return [...MARD_SERIES_INFO, ...extraSeries];
  }, [allMergedBeadColors]);

  const filteredAdminBeadColors = useMemo(() => {
    const q = adminColorSearch.trim().toUpperCase();
    return allMergedBeadColors.filter(c => {
      if (q) {
        return (
          c.code.toUpperCase().includes(q) ||
          (c.name && c.name.toUpperCase().includes(q)) ||
          (c.effect && c.effect.toUpperCase().includes(q)) ||
          (c.series && c.series.toUpperCase().includes(q))
        );
      }
      if (adminColorSeriesFilter === 'ALL') return true;
      if (adminColorSeriesFilter === 'SPECIAL') {
        return !['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'M'].includes(c.series);
      }
      return c.series === adminColorSeriesFilter;
    });
  }, [allMergedBeadColors, adminColorSeriesFilter, adminColorSearch]);

  const saveCustomBeadColorsArray = async (nextCustomArray) => {
    setSavingColor(true);
    try {
      const updatedSettings = {
        ...shopSettings,
        bead_colors_json: nextCustomArray
      };
      await api.post('/shop/admin/settings', updatedSettings);
      setShopSettings(updatedSettings);
    } catch (err) {
      showToast('儲存色號設定失敗：' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setSavingColor(false);
    }
  };

  const handleToggleColorAvailability = async (color) => {
    const currentCustom = Array.isArray(shopSettings.bead_colors_json)
      ? [...shopSettings.bead_colors_json]
      : [];
    const code = color.code.toUpperCase();
    const nextAvailable = color.is_available === false;
    const idx = currentCustom.findIndex(c => String(c.code).toUpperCase() === code);

    if (idx >= 0) {
      currentCustom[idx] = { ...currentCustom[idx], is_available: nextAvailable };
    } else {
      currentCustom.push({
        code,
        series: color.series,
        hex: color.hex,
        name: color.name,
        effect: color.effect,
        is_available: nextAvailable
      });
    }
    await saveCustomBeadColorsArray(currentCustom);
  };

  const handleBatchToggleFilteredColors = (makeAvailable) => {
    if (filteredAdminBeadColors.length === 0) return;
    const actionLabel = makeAvailable ? '🟢 供貨中' : '🔴 補貨中';
    setConfirmDialog({
      title: '批次變更供貨狀態',
      message: `確定要將目前篩選出的 ${filteredAdminBeadColors.length} 個色號全部設為「${actionLabel}」嗎？`,
      confirmText: '確定變更',
      danger: !makeAvailable,
      onConfirm: async () => {
        const currentCustom = Array.isArray(shopSettings.bead_colors_json)
          ? [...shopSettings.bead_colors_json]
          : [];
        const customMap = new Map(currentCustom.map(c => [String(c.code).toUpperCase(), { ...c }]));

        for (const color of filteredAdminBeadColors) {
          const code = color.code.toUpperCase();
          const existing = customMap.get(code);
          if (existing) {
            existing.is_available = makeAvailable;
          } else {
            customMap.set(code, {
              code,
              series: color.series,
              hex: color.hex,
              name: color.name,
              effect: color.effect,
              is_available: makeAvailable
            });
          }
        }

        await saveCustomBeadColorsArray(Array.from(customMap.values()));
        showToast(`已將 ${filteredAdminBeadColors.length} 個色號批次設為「${actionLabel}」`, 'success');
      }
    });
  };

  // Picking / Packing Summary Computation across selected orders (or active unpicked orders)
  const pickingSummary = useMemo(() => {
    if (!showPickingModal) {
      return {
        targetOrders: [],
        products: [],
        beadColors: [],
        totalBeadBags: 0,
        unparsedNotes: []
      };
    }
    const targetOrders =
      selectedOrderIds.length > 0
        ? orders.filter(o => selectedOrderIds.includes(o.id))
        : orders.filter(o => o.order_status !== 'cancelled' && o.order_status !== 'picked_up');

    const productTotals = new Map();
    const beadColorTotals = new Map();
    const unparsedNotes = [];

    for (const order of targetOrders) {
      for (const item of order.items || []) {
        const key = item.product_code_snapshot || item.product_name_snapshot;
        const prevProd = productTotals.get(key) || {
          code: item.product_code_snapshot,
          name: item.product_name_snapshot,
          qty: 0,
          ordersCount: 0
        };
        prevProd.qty += item.quantity || 0;
        prevProd.ordersCount += 1;
        productTotals.set(key, prevProd);

        if (item.customization_note) {
          const noteStr = String(item.customization_note);
          const regex = /([A-Za-z]+\d+)\s*[×xX*]\s*(\d+)/g;
          let match;
          let foundAny = false;
          while ((match = regex.exec(noteStr)) !== null) {
            foundAny = true;
            const rawCode = match[1].toUpperCase().replace(/^ZG(\d+)$/, 'Z$1');
            const bagCount = parseInt(match[2], 10) || 0;
            if (bagCount > 0) {
              beadColorTotals.set(rawCode, (beadColorTotals.get(rawCode) || 0) + bagCount);
            }
          }
          if (!foundAny) {
            unparsedNotes.push({
              order_ref: order.order_ref,
              customer: order.user?.name || '顧客',
              qty: item.quantity,
              note: noteStr
            });
          }
        }
      }
    }

    const sortedBeadColors = Array.from(beadColorTotals.entries()).sort(([a], [b]) =>
      a.localeCompare(b, undefined, { numeric: true })
    );

    return {
      targetOrders,
      products: Array.from(productTotals.values()),
      beadColors: sortedBeadColors,
      totalBeadBags: sortedBeadColors.reduce((sum, [, q]) => sum + q, 0),
      unparsedNotes
    };
  }, [showPickingModal, orders, selectedOrderIds]);

  const handleSaveEditingColor = async (e) => {
    e.preventDefault();
    if (!editingColorModal?.code?.trim()) {
      showToast('請輸入色號代碼（例如：Z9、H24）', 'error');
      return;
    }
    const cleanCode = editingColorModal.code.trim().toUpperCase().replace(/^ZG(\d+)$/, 'Z$1');
    const cleanSeries =
      editingColorModal.series?.trim().toUpperCase() ||
      cleanCode.replace(/[0-9]/g, '') ||
      'Z';
    const cleanHex = editingColorModal.hex?.startsWith('#')
      ? editingColorModal.hex.toUpperCase()
      : `#${editingColorModal.hex || 'CCCCCC'}`.toUpperCase();
    const cleanSubHex = editingColorModal.subHex
      ? editingColorModal.subHex.startsWith('#')
        ? editingColorModal.subHex.toUpperCase()
        : `#${editingColorModal.subHex}`.toUpperCase()
      : undefined;

    const effectVal = editingColorModal.effect || '標準色';
    let resolvedGradient = editingColorModal.gradient || undefined;
    if (effectVal === '光變' || cleanSeries === 'Z') {
      resolvedGradient = `linear-gradient(135deg, #FFFFFF 0%, ${cleanSubHex || '#F3E8D4'} 48%, ${cleanHex} 100%)`;
    } else if (effectVal === '溫變' || cleanSeries === 'Q') {
      resolvedGradient = `linear-gradient(135deg, ${cleanHex} 0%, ${cleanSubHex || '#FFFDF2'} 100%)`;
    } else {
      resolvedGradient = undefined;
    }

    const currentCustom = Array.isArray(shopSettings.bead_colors_json)
      ? [...shopSettings.bead_colors_json]
      : [];
    const idx = currentCustom.findIndex(c => String(c.code).toUpperCase() === cleanCode);
    const entry = {
      code: cleanCode,
      series: cleanSeries,
      hex: cleanHex,
      ...(cleanSubHex ? { subHex: cleanSubHex } : {}),
      ...(resolvedGradient ? { gradient: resolvedGradient } : {}),
      name: editingColorModal.name?.trim() || cleanCode,
      effect: effectVal,
      is_available: editingColorModal.is_available !== false
    };

    if (idx >= 0) {
      currentCustom[idx] = entry;
    } else {
      currentCustom.push(entry);
    }

    await saveCustomBeadColorsArray(currentCustom);
    setEditingColorModal(null);
  };

  const beadsProduct = products.find(p => p.category === 'beads');

  return (
    <div className="space-y-6">
      {/* Top Banner & Tab Navigation */}
      <div className="bg-white rounded-2xl p-5 border border-[#E8DEC8] shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-[#3E332B] flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#8B5B43]" />
            <span>商品預購、金流對帳與商城管理</span>
          </h2>
          <p className="text-xs text-[#8C8279] mt-0.5">
            管理商品套裝預購單、中信社群收款一次性帳號池、商品圖片與 {allMergedBeadColors.length} 色拼豆色號表
          </p>
        </div>

        {/* Tab Pills */}
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full bg-[#F5F0EB] p-1 rounded-xl text-xs font-bold text-[#6D5D52] self-stretch lg:self-auto gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`shrink-0 px-3.5 py-2 rounded-lg transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'orders' ? 'bg-[#8B5B43] text-white shadow-xs' : 'hover:text-[#3E332B]'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>預購訂單與對帳</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`shrink-0 px-3.5 py-2 rounded-lg transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'payments' ? 'bg-[#8B5B43] text-white shadow-xs' : 'hover:text-[#3E332B]'
            }`}
          >
            <Landmark className="w-4 h-4" />
            <span>中信帳號池與金流</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`shrink-0 px-3.5 py-2 rounded-lg transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'products' ? 'bg-[#8B5B43] text-white shadow-xs' : 'hover:text-[#3E332B]'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>商品與圖片設定</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bead_colors')}
            className={`shrink-0 px-3.5 py-2 rounded-lg transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'bead_colors' ? 'bg-[#8B5B43] text-white shadow-xs' : 'hover:text-[#3E332B]'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>拼豆色號管理 ({allMergedBeadColors.length}色)</span>
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SUB-TAB 1: PREORDER ORDERS */}
      {/* ========================================================= */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="px-4 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs text-[#6D5D52]">
            逾期規則：<strong className="text-[#3E332B]">所有付款方式（含到店付款）</strong>皆套用付款期限（目前設定下單後 {shopSettings.shop_deposit_deadline_days || 2} 天），逾時未付款（待繳訂金）將自動取消；已回報末五碼者不會自動取消，請於對帳後處理。
          </div>
          <div className="bg-white rounded-2xl p-4 border border-[#E8DEC8] shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[280px]">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={e => setOrderSearch(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      setOrderPage(1);
                      fetchAdminOrders({ page: 1 });
                    }
                  }}
                  placeholder="搜尋單號、姓名、電話、中信帳號或末五碼..."
                  className="w-full pl-9 pr-3 py-1.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-medium outline-none focus:border-[#8B5B43]"
                />
              </div>

              <select
                value={orderPaymentStatusFilter}
                onChange={e => {
                  const val = e.target.value;
                  setOrderPaymentStatusFilter(val);
                  setOrderPage(1);
                  fetchAdminOrders({ payment_status: val, page: 1 });
                }}
                className="px-3 py-1.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] outline-none"
              >
                <option value="all">所有付款狀態</option>
                <option value="pending_payment">待繳納訂金</option>
                <option value="reported_pending_verify">已回報末五碼 (待對帳)</option>
                <option value="verified_unpaid">已對帳・查無入帳</option>
                <option value="deposit_verified">已收訂金 (已對帳)</option>
                <option value="fully_paid">已全額結清</option>
              </select>

              <select
                value={orderStatusFilter}
                onChange={e => {
                  const val = e.target.value;
                  setOrderStatusFilter(val);
                  setOrderPage(1);
                  fetchAdminOrders({ order_status: val, page: 1 });
                }}
                className="px-3 py-1.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#3E332B] outline-none"
              >
                <option value="all">所有訂單進度</option>
                <option value="preorder_placed">預購登記中</option>
                <option value="preparing">備貨中</option>
                <option value="arrived">商品已到貨</option>
                <option value="picked_up">已取貨完成</option>
                <option value="cancelled">已取消</option>
              </select>

              <button
                type="button"
                data-testid="shop-overdue-filter-btn"
                onClick={() => {
                  const next = !orderOverdueOnly;
                  setOrderOverdueOnly(next);
                  setOrderPage(1);
                  fetchAdminOrders({ overdue: next, page: 1 });
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
                  orderOverdueOnly
                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                    : 'bg-[#FAF7F2] hover:bg-rose-50 text-[#3E332B] border-[#E8DEC8]'
                }`}
              >
                逾期
              </button>

              <Link
                to="/admin/accounting?tab=shop"
                className="px-3 py-1.5 bg-[#FAF7F2] hover:bg-[#EFE6D8] border border-[#E8DEC8] rounded-xl text-xs font-bold text-[#8B5B43] inline-flex items-center gap-1 whitespace-nowrap"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                看商城收入統計
              </Link>

              <button
                type="button"
                onClick={fetchAdminOrders}
                className="p-1.5 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl transition"
                title="重新整理"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowPickingModal(true)}
                className="px-3.5 py-2 bg-[#2C241E] hover:bg-[#3E332B] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
              >
                <BarChart3 className="w-3.5 h-3.5 text-amber-300" />
                <span>
                  備貨揀貨統計單 ({selectedOrderIds.length > 0 ? `已勾選 ${selectedOrderIds.length} 筆` : `待備貨 ${pickingSummary.targetOrders.length} 筆`})
                </span>
              </button>

              {selectedOrderIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleNotifyArrival(selectedOrderIds)}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>批次推播 LINE 到貨通知 ({selectedOrderIds.length})</span>
                </button>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8DEC8] shadow-xs overflow-hidden">
            {loadingOrders ? (
              <div className="py-20 text-center text-[#8C8279] text-sm">載入訂單資料中...</div>
            ) : orders.length === 0 ? (
              <div className="py-20 text-center text-[#8C8279] text-sm">查無符合條件的預購訂單</div>
            ) : (
              <div
                role="region"
                tabIndex={0}
                aria-label="預購訂單與對帳列表"
                className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5B43]/40"
              >
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#FAF7F2] text-[#6D5D52] font-black border-b border-[#E8DEC8]">
                    <tr>
                      <th className="p-2.5 w-9 text-center">
                        <input
                          type="checkbox"
                          checked={selectedOrderIds.length === orders.length && orders.length > 0}
                          onChange={e => {
                            if (e.target.checked) setSelectedOrderIds(orders.map(o => o.id));
                            else setSelectedOrderIds([]);
                          }}
                          className="w-4 h-4 accent-[#8B5B43]"
                        />
                      </th>
                      <th className="p-2.5 whitespace-nowrap">預購單號 / 時間</th>
                      <th className="p-2.5 whitespace-nowrap">顧客資訊</th>
                      <th className="p-2.5">品項與許願備註</th>
                      <th className="p-2.5 whitespace-nowrap">付款 / 末五碼</th>
                      <th className="p-2.5 whitespace-nowrap">金額明細</th>
                      <th className="p-2.5 whitespace-nowrap">進度 / 付款期限</th>
                      <th className="p-2.5 text-right whitespace-nowrap sticky right-0 z-10 bg-[#FAF7F2] border-l border-[#E8DEC8]/70 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5F0EB]">
                    {orders.map((order) => {
                      const isSelected = selectedOrderIds.includes(order.id);
                      const isPaidDeposit =
                        order.payment_status === 'deposit_verified' ||
                        order.payment_status === 'fully_paid';
                      const isReported = order.payment_status === 'reported_pending_verify';

                      return (
                        <tr key={order.id} data-testid={`shop-order-row-${order.id}`} className="group hover:bg-[#FAF7F2]/60 transition">
                          <td className="p-2.5 text-center align-top">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={e => {
                                if (e.target.checked)
                                  setSelectedOrderIds(prev => [...prev, order.id]);
                                else
                                  setSelectedOrderIds(prev => prev.filter(id => id !== order.id));
                              }}
                              className="w-4 h-4 accent-[#8B5B43]"
                            />
                          </td>

                          <td className="p-2.5 whitespace-nowrap align-top">
                            <span className="font-mono font-black text-[#3E332B] block">
                              #{order.order_ref}
                            </span>
                            <span className="text-[11px] text-[#8C8279]">
                              {format(new Date(order.created_at), 'MM/dd HH:mm')}
                            </span>
                          </td>

                          <td className="p-2.5 whitespace-nowrap align-top">
                            <span className="font-bold text-[#3E332B] block">
                              {order.user?.name || '無姓名'}
                            </span>
                            <span className="text-[11px] text-[#8C8279] block">
                              {order.user?.phone || '無電話'}
                            </span>
                            {order.user?.line_display_name && (
                              <span className="text-[10px] text-[#059941] font-semibold">
                                LINE: {order.user.line_display_name}
                              </span>
                            )}
                          </td>

                          <td className="p-2.5 min-w-[180px] max-w-[240px] align-top">
                            <div className="space-y-1.5">
                              <div className="space-y-0.5">
                                {order.items?.map((item) => (
                                  <div key={item.id} className="text-[11px] leading-snug">
                                    <strong className="text-[#3E332B]">{item.product_name_snapshot}</strong>
                                    <span className="text-[#8C8279] ml-1">x{item.quantity}</span>
                                    {item.customization_note && (
                                      <div className="text-[10px] text-[#8B5B43] bg-[#FAF7F2] px-1.5 py-0.5 rounded mt-0.5 break-words">
                                        色號：{item.customization_note}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>

                              {order.wish_note && (
                                <div className="bg-amber-50 p-1.5 rounded-lg border border-amber-200 text-amber-900 leading-snug text-[11px]">
                                  <span className="font-bold text-[10px] block text-amber-700">🎁 顧客許願：</span>
                                  {order.wish_note}
                                </div>
                              )}

                              {order.wish_reply ? (
                                <div className="bg-[#FAF7F2] p-1.5 rounded-lg border border-[#E8DEC8] text-[#3E332B] text-[11px]">
                                  <strong className="text-[#8B5B43]">💬 已回覆：</strong> {order.wish_reply}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWishReplyOrder(order);
                                    setWishReplyText(order.wish_reply || '');
                                  }}
                                  className="text-[11px] text-[#8B5B43] hover:underline font-bold inline-flex items-center gap-1"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>填寫店家許願回覆</span>
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="p-2.5 whitespace-nowrap align-top">
                            <span className="font-bold text-[#3E332B] block">
                              {order.payment_method_code === 'ctbc_pool'
                                ? '中信社群收款'
                                : order.payment_method_code === 'onsite'
                                  ? '到店付款'
                                  : order.payment_method_code === 'jkopay'
                                    ? '街口支付'
                                    : order.payment_method_code === 'bank_transfer'
                                      ? '銀行匯款'
                                      : '銀行匯款/其他'}
                            </span>
                            {order.payment_method_code === 'onsite' && (
                              <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                                到店付款
                              </span>
                            )}
                            {order.assigned_pool_account && (
                              <span className="font-mono text-emerald-800 text-[11px] font-bold block">
                                中信: {order.assigned_pool_account}
                              </span>
                            )}
                            {order.remittance_last5 && (
                              <span className="font-mono text-blue-800 text-[11px] font-bold block">
                                末五碼: {order.remittance_last5}
                              </span>
                            )}
                          </td>

                          <td className="p-2.5 whitespace-nowrap align-top">
                            <span className="font-mono font-bold text-[#3E332B] block">
                              總額 NT$ {order.total_amount?.toLocaleString()}
                            </span>
                            <span
                              className={`text-[11px] font-bold block ${
                                isPaidDeposit ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              已收訂金 NT$ {order.paid_amount?.toLocaleString()}
                            </span>
                            {order.balance_amount > 0 && (
                              <span className="text-[11px] text-[#8B5B43] font-bold block">
                                尾款 NT$ {order.balance_amount?.toLocaleString()}
                              </span>
                            )}
                          </td>

                          <td className="p-2.5 whitespace-nowrap align-top">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold block w-fit mb-1 ${
                                order.order_status === 'cancelled'
                                  ? 'bg-gray-100 text-gray-500 line-through'
                                  : order.order_status === 'arrived'
                                    ? 'bg-rose-100 text-rose-800'
                                    : order.order_status === 'picked_up'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {order.order_status === 'cancelled'
                                ? '已取消'
                                : order.order_status === 'arrived'
                                  ? '商品已到貨'
                                  : order.order_status === 'picked_up'
                                    ? '已取貨完成'
                                    : '備貨登記中'}
                            </span>

                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold block w-fit ${
                                order.order_status === 'cancelled'
                                  ? 'bg-gray-100 text-gray-400'
                                  : order.payment_status === 'fully_paid'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : isPaidDeposit
                                      ? 'bg-teal-50 text-teal-700 border border-teal-200'
                                      : order.payment_status === 'verified_unpaid'
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : isReported
                                          ? 'bg-sg-brown-soft text-sg-brown border border-sg-line'
                                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              {order.order_status === 'cancelled'
                                ? '已作廢'
                                : order.payment_status === 'fully_paid'
                                  ? '全額結清'
                                  : isPaidDeposit
                                    ? '已收訂金'
                                    : order.payment_status === 'verified_unpaid'
                                      ? '已對帳・查無入帳'
                                      : isReported
                                        ? '已報待對帳'
                                        : '待繳訂金'}
                            </span>

                            {order.payment_deadline && (
                              <div className="mt-1.5">
                                <span className="font-mono text-[11px] text-[#3E332B] block">
                                  期限 {format(new Date(order.payment_deadline), 'MM/dd HH:mm')}
                                </span>
                                {order.order_status !== 'cancelled' &&
                                  ['pending_payment', 'reported_pending_verify'].includes(order.payment_status) && (() => {
                                    const diffMs = new Date(order.payment_deadline).getTime() - Date.now();
                                    if (order.is_overdue || diffMs <= 0) {
                                      if (order.payment_status === 'reported_pending_verify') {
                                        return (
                                          <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200 text-[10px] font-bold">
                                            已回報，逾期待處理
                                          </span>
                                        );
                                      }
                                      if (!order.auto_expire && order.payment_method_code !== 'ctbc_pool') {
                                        return (
                                          <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                            逾期（舊單，不自動取消）
                                          </span>
                                        );
                                      }
                                      return (
                                        <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold">
                                          已逾期
                                        </span>
                                      );
                                    }
                                    const hrsLeft = Math.max(1, Math.ceil(diffMs / 3600000));
                                    return (
                                      <span className="text-[11px] text-emerald-700 font-bold block">
                                        剩 {hrsLeft} 小時
                                      </span>
                                    );
                                  })()}
                              </div>
                            )}

                            {order.order_status === 'cancelled' && order.has_held_pool_account && (
                              <span
                                data-testid={`shop-held-pool-badge-${order.id}`}
                                className="mt-1 px-2 py-0.5 rounded-md text-[10px] font-bold block w-fit bg-amber-100 text-amber-800 border border-amber-200"
                              >
                                帳號保留中（已回報匯款）
                              </span>
                            )}
                          </td>

                          <td className="p-2.5 text-right align-top sticky right-0 z-10 bg-white group-hover:bg-[#FAF7F2] border-l border-[#E8DEC8]/70 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]">
                            <div className="flex flex-wrap justify-end gap-1 min-w-[168px] max-w-[220px] ml-auto">
                            {!isPaidDeposit && order.order_status !== 'cancelled' && order.order_status !== 'picked_up' && order.payment_status !== 'fully_paid' && order.payment_status !== 'refunded' && (
                              <button
                                type="button"
                                data-testid={`shop-verify-btn-${order.id}`}
                                onClick={() => {
                                  const bal = Math.max(0, order.balance_amount ?? (order.total_amount - (order.paid_amount || 0)));
                                  verifyBatchIdRef.current = genShopBatchId('sv');
                                  setVerifyModalOrder(order);
                                  setVerifyPaidAmount(String(Math.min(bal, order.deposit_required || bal)));
                                  setVerifyMethod('transfer');
                                  setVerifyCashReceived('');
                                  setVerifyIsFullPayment(false);
                                  setVerifySendLine(true);
                                  setVerifyNotFoundConfirm(false);
                                  setVerifyNotFoundNote('');
                                }}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition shadow-2xs inline-flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>對帳確認</span>
                              </button>
                            )}

                            {order.balance_amount > 0 && order.order_status !== 'picked_up' && order.order_status !== 'cancelled' && order.payment_status !== 'refunded' && (
                              <button
                                type="button"
                                data-testid={`shop-collect-btn-${order.id}`}
                                onClick={() => {
                                  collectBatchIdRef.current = genShopBatchId('sc');
                                  setCollectModalOrder(order);
                                  setCollectAmount(String(order.balance_amount));
                                  setCollectMethod('cash');
                                  setCollectCashReceived('');
                                }}
                                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                              >
                                <span>收尾款</span>
                              </button>
                            )}

                            {order.order_status !== 'cancelled' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWishReplyOrder(order);
                                    setWishReplyText(order.wish_reply || '');
                                  }}
                                  className="px-2 py-1 bg-[#FAF7F2] hover:bg-[#F0EBE5] text-[#8B5B43] border border-[#E8DEC8] rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                                  title="回覆許願"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                  <span>許願</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setArrivalDateOrder(order);
                                    setArrivalDateText(order.estimated_arrival || '');
                                  }}
                                  className="px-2 py-1 bg-[#FAF7F2] hover:bg-[#F0EBE5] text-[#3E332B] border border-[#E8DEC8] rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                                  title="修改預計到貨日"
                                >
                                  <Calendar className="w-3 h-3" />
                                  <span>到貨日</span>
                                </button>
                              </>
                            )}

                            {order.order_status !== 'picked_up' && order.order_status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => handleNotifyArrival([order.id])}
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                                title="發送 LINE 到貨通知"
                              >
                                <Bell className="w-3 h-3" />
                                <span>通知到貨</span>
                              </button>
                            )}

                            {order.order_status !== 'picked_up' && order.order_status !== 'cancelled' && (
                              <button
                                type="button"
                                data-testid={`shop-pickup-btn-${order.id}`}
                                disabled={order.balance_amount > 0}
                                title={order.balance_amount > 0 ? `還有尾款 NT$${order.balance_amount}，請先收尾款` : '確認現場取貨'}
                                onClick={() => handleMarkPickedUp(order.id)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 ${
                                  order.balance_amount > 0
                                    ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                                    : 'bg-[#8B5B43] hover:bg-[#724a35] text-white'
                                }`}
                              >
                                <Package className="w-3.5 h-3.5" />
                                <span>{order.balance_amount > 0 ? `尚欠 $${order.balance_amount}` : '取貨完成'}</span>
                              </button>
                            )}

                            {order.order_status !== 'picked_up' && order.order_status !== 'cancelled' && (
                              <button
                                type="button"
                                data-testid={`shop-cancel-btn-${order.id}`}
                                onClick={() => handleCancelOrder(order)}
                                className="px-2 py-1 bg-gray-50 hover:bg-rose-50 text-gray-500 hover:text-rose-700 border border-gray-200 hover:border-rose-200 rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                                title="取消此預購訂單並釋放中信帳號"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>取消</span>
                              </button>
                            )}

                            {order.order_status === 'cancelled' && order.has_held_pool_account && (
                              <button
                                type="button"
                                data-testid={`shop-release-pool-btn-${order.id}`}
                                onClick={() => {
                                  setReleasePoolOrder(order);
                                  setReleasePoolNote('');
                                }}
                                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                              >
                                <span>確認沒有入帳，釋放帳號</span>
                              </button>
                            )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {orderTotalCount > 0 && (
            <div
              data-testid="shop-orders-pagination"
              className="flex items-center justify-between text-xs text-[#6D5D52] bg-white rounded-xl border border-[#E8DEC8] px-4 py-2.5"
            >
              <span>共 {orderTotalCount} 筆（第 {orderPage} / {orderTotalPages} 頁）</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={orderPage <= 1}
                  onClick={() => {
                    const prev = Math.max(1, orderPage - 1);
                    setOrderPage(prev);
                    fetchAdminOrders({ page: prev });
                  }}
                  className="px-3 py-1 rounded-lg border border-[#E8DEC8] font-bold disabled:opacity-40 hover:bg-[#FAF7F2]"
                >
                  上一頁
                </button>
                <button
                  type="button"
                  disabled={orderPage >= orderTotalPages}
                  onClick={() => {
                    const next = Math.min(orderTotalPages, orderPage + 1);
                    setOrderPage(next);
                    fetchAdminOrders({ page: next });
                  }}
                  className="px-3 py-1 rounded-lg border border-[#E8DEC8] font-bold disabled:opacity-40 hover:bg-[#FAF7F2]"
                >
                  下一頁
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 2: PAYMENT METHODS & CTBC ONE-TIME ACCOUNT POOL */}
      {/* ========================================================= */}
      {activeTab === 'payments' && (
        <div className="space-y-4">
          <div className="px-4 py-2.5 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs text-[#6D5D52]">
            這裡是<strong className="text-[#3E332B]">顧客線上預購</strong>付訂金的方式（含帳號池、銀行帳號、說明文字）。櫃檯結帳的付款方式在『系統設定』。
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl p-6 border border-[#E8DEC8] shadow-xs space-y-5">
            <div>
              <h3 className="text-base font-black text-[#3E332B] flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-700" />
                <span>中信社群收款（一次性專屬帳號池）</span>
              </h3>
              <p className="text-xs text-[#8C8279] mt-0.5">
                店長可將中信社群收款產生的多組專屬帳號批次貼於此，顧客下單時系統將自動配發 1 組
              </p>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="bg-[#FAF7F2] p-2.5 rounded-xl border border-[#E8DEC8]">
                <span className="text-[#8C8279] block text-[10px]">總組數</span>
                <strong className="font-mono font-black text-sm text-[#3E332B]">{poolSummary.total || 0}</strong>
              </div>
              <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
                <span className="text-emerald-700 block text-[10px]">剩餘可用</span>
                <strong className="font-mono font-black text-sm text-emerald-800">{poolSummary.available || 0}</strong>
              </div>
              <div className="bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                <span className="text-amber-700 block text-[10px]">已配給訂單</span>
                <strong className="font-mono font-black text-sm text-amber-800">{poolSummary.assigned || 0}</strong>
              </div>
              <div className="bg-sg-brown-soft/40 p-2.5 rounded-xl border border-sg-line">
                <span className="text-sg-brown block text-[10px]">已對帳收款</span>
                <strong className="font-mono font-black text-sm text-sg-ink">{poolSummary.used || 0}</strong>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#6D5D52]">
                📥 批次匯入帳號（一行一組，可直接貼上，支援自動略過重複）：
              </label>
              <textarea
                rows="4"
                value={batchImportText}
                onChange={e => setBatchImportText(e.target.value)}
                placeholder="貼上帳號，格式如：&#10;822123456789012&#10;822123456789013,https://ctbc.tw/...,訂金$600專用"
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-mono outline-none focus:border-[#8B5B43]"
              />
              <button
                type="button"
                onClick={handleBatchImportPool}
                disabled={importingPool || !batchImportText.trim()}
                className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{importingPool ? '匯入處理中...' : '匯入至一次性收款帳號池'}</span>
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto border border-[#E8DEC8] rounded-xl divide-y divide-[#F5F0EB] text-xs">
              {accountPool.length === 0 ? (
                <div className="p-4 text-center text-[#8C8279]">目前帳號池尚無帳號，請由上方批次匯入</div>
              ) : (
                accountPool.slice(0, 30).map(item => (
                  <div key={item.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-[#FAF7F2]">
                    <div>
                      <span className="font-mono font-bold text-[#3E332B]">{item.account_number}</span>
                      {item.assigned_order_ref && (
                        <span className="ml-2 font-mono text-[10px] text-[#8B5B43]">
                          配給 #{item.assigned_order_ref}
                        </span>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        item.status === 'AVAILABLE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.status === 'ASSIGNED'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-sg-brown-soft text-sg-brown'
                      }`}
                    >
                      {item.status === 'AVAILABLE' ? '可用' : item.status === 'ASSIGNED' ? '已配給' : '已收款'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-6 border border-[#E8DEC8] shadow-xs space-y-4">
              <h3 className="text-base font-black text-[#3E332B] flex items-center gap-2">
                <Store className="w-4 h-4 text-[#8B5B43]" />
                <span>多元付款方式開關與前台說明文案</span>
              </h3>

              <div className="space-y-4">
                {paymentMethods.map(method => {
                  const editData = editingPaymentMethods[method.id] || {};
                  const currentInstructions =
                    editData.display_instructions !== undefined
                      ? editData.display_instructions
                      : method.display_instructions || '';

                  const firstBank = method.bank_accounts_json?.[0] || {};
                  const currentBankName =
                    editData.bank_name !== undefined ? editData.bank_name : firstBank.bank_name || '';
                  const currentBankCode =
                    editData.bank_code !== undefined ? editData.bank_code : firstBank.bank_code || '';
                  const currentAccountNumber =
                    editData.bank_account_number !== undefined
                      ? editData.bank_account_number
                      : firstBank.account || '';
                  const currentAccountName =
                    editData.bank_account_name !== undefined
                      ? editData.bank_account_name
                      : firstBank.account_name || '';

                  const isSelfCash = method.method_type === 'SELF_CASH' || method.code === 'self_cash';
                  const isBankOrEwallet =
                    !isSelfCash &&
                    (method.code === 'bank_transfer' ||
                      method.code === 'jkopay' ||
                      (method.bank_accounts_json && method.bank_accounts_json.length > 0));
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
                            onChange={() => handleTogglePaymentMethod(method)}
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
                            onChange={e =>
                              handleUpdatePaymentMethodField(method.id, 'enabled_for_shop', e.target.checked)
                            }
                            className="w-4 h-4 accent-[#8B5B43] cursor-pointer"
                          />
                          <span>商城預購可用</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                          <input
                            type="checkbox"
                            data-testid={`pm-scope-self-${method.code}`}
                            checked={enabledForSelfService}
                            onChange={e =>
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
                          onChange={e =>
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
                                onChange={e =>
                                  handleUpdatePaymentMethodField(method.id, 'bank_name', e.target.value)
                                }
                                placeholder="例如: 國泰世華銀行"
                                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs outline-none"
                              />
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8279] block mb-0.5">總行代碼</span>
                              <input
                                type="text"
                                value={currentBankCode}
                                onChange={e =>
                                  handleUpdatePaymentMethodField(method.id, 'bank_code', e.target.value)
                                }
                                placeholder="例如: 013"
                                className="w-full px-2.5 py-1.5 bg-white border border-[#E8DEC8] rounded-lg text-xs outline-none font-mono"
                              />
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8279] block mb-0.5">銀行帳號</span>
                              <input
                                type="text"
                                value={currentAccountNumber}
                                onChange={e =>
                                  handleUpdatePaymentMethodField(
                                    method.id,
                                    'bank_account_number',
                                    e.target.value
                                  )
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
                                onChange={e =>
                                  handleUpdatePaymentMethodField(
                                    method.id,
                                    'bank_account_name',
                                    e.target.value
                                  )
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
                          onClick={() => handleSavePaymentMethodConfig(method)}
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
                      onChange={e =>
                        setShopSettings(prev => ({ ...prev, show_shop_button: e.target.checked }))
                      }
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#8B5B43]"></div>
                  </label>
                </div>

                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">
                    訂金付款期限（天數，預設 2 天）：
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="14"
                    value={shopSettings.shop_deposit_deadline_days}
                    onChange={e =>
                      setShopSettings(prev => ({ ...prev, shop_deposit_deadline_days: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">
                    官方對帳 LINE 連結：
                  </label>
                  <input
                    type="text"
                    value={shopSettings.official_line_url || ''}
                    onChange={e =>
                      setShopSettings(prev => ({ ...prev, official_line_url: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-medium outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-[#6D5D52] mb-1">
                    預設預計到貨說明文案：
                  </label>
                  <input
                    type="text"
                    value={shopSettings.shop_default_arrival_note || ''}
                    onChange={e =>
                      setShopSettings(prev => ({ ...prev, shop_default_arrival_note: e.target.value }))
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
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 3: PRODUCTS & IMAGES MANAGEMENT */}
      {/* ========================================================= */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center bg-white p-4 rounded-2xl border border-[#E8DEC8] gap-3">
            <div>
              <span className="text-xs font-bold text-[#3E332B] block">
                共建檔 {products.length} 項預購套餐與專業工具商品
              </span>
              <span className="text-[11px] text-[#8C8279]">
                點擊任一商品的「編輯」即可上傳商品展示照片（支援多張圖片與點擊放大）或調整階梯優惠模式
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                setEditProductModal({
                  category: 'tools',
                  price: 100,
                  deposit_amount: 0,
                  estimated_arrival_text: '',
                  images_json: [],
                  tier_discount_mode: 'combined'
                })
              }
              className="px-4 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ 新增商品</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {products.map(prod => {
              const thumb =
                prod.image_url || (Array.isArray(prod.images_json) && prod.images_json[0]) || null;
              const imgCount = Array.isArray(prod.images_json)
                ? prod.images_json.length
                : prod.image_url
                  ? 1
                  : 0;

              return (
                <div
                  key={prod.id}
                  className="bg-white rounded-2xl p-5 border border-[#E8DEC8] shadow-xs flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-3">
                    {thumb ? (
                      <div className="w-full h-36 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] overflow-hidden relative">
                        <img src={thumb} alt={prod.name} className="w-full h-full object-cover" />
                        <span className="absolute bottom-2 right-2 bg-black/65 text-white px-2 py-0.5 rounded text-[10px] font-bold">
                          🖼️ {imgCount} 張圖
                        </span>
                      </div>
                    ) : (
                      <div className="w-full h-24 rounded-xl bg-[#FAF7F2] border border-dashed border-[#E8DEC8] flex items-center justify-center text-xs text-[#8C8279] gap-1.5">
                        <ImageIcon className="w-4 h-4" />
                        <span>尚未上傳商品圖（點編輯可上傳）</span>
                      </div>
                    )}

                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <span className="font-bold text-sm text-[#3E332B] block">{prod.name}</span>
                        <span className="font-mono text-[11px] text-[#8C8279]">代碼: {prod.code}</span>
                      </div>
                      <span className="font-black text-sm text-[#8B5B43] shrink-0">NT$ {prod.price}</span>
                    </div>
                    <p className="text-xs text-[#8C8279] line-clamp-2">{prod.description}</p>

                    {prod.category === 'beads' && (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
                        階梯優惠模式：
                        {prod.tier_discount_mode === 'per_color'
                          ? '📌 單色獨立計算（同色滿 10/20 包才折）'
                          : '🎉 混色合計包數（全部色號加總滿 10/20 包即折）'}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#F5F0EB] flex justify-between items-center text-xs">
                    <div className="space-y-0.5">
                      <span className="text-emerald-800 font-bold block">
                        訂金: NT$ {prod.deposit_amount}
                      </span>
                      <span className="text-[10px] text-[#8C8279] block">
                        {prod.estimated_arrival_text ? `到貨說明: ${prod.estimated_arrival_text}` : '無預計到貨說明'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEditProductModal({
                          ...prod,
                          images_json: Array.isArray(prod.images_json)
                            ? prod.images_json
                            : prod.image_url
                              ? [prod.image_url]
                              : []
                        })
                      }
                      className="px-3 py-1.5 bg-[#FAF7F2] hover:bg-[#8B5B43] text-[#8B5B43] hover:text-white border border-[#E8DEC8] rounded-lg font-bold transition flex items-center gap-1"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>編輯 / 上傳圖片</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 4: BEAD COLORS MANAGEMENT (298+ COLORS) */}
      {/* ========================================================= */}
      {activeTab === 'bead_colors' && (
        <div className="space-y-4">
          {/* Top Config Card: Discount Calculation Mode + Add Color Button */}
          <div className="bg-white rounded-2xl p-5 border border-[#E8DEC8] shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-black text-base text-[#3E332B] flex items-center gap-2">
                <Palette className="w-5 h-5 text-[#8B5B43]" />
                <span>拼豆色號表與階梯優惠規則設定（目前已建檔 {allMergedBeadColors.length} 色）</span>
              </h3>
              <p className="text-xs text-[#8C8279]">
                已完整歸類 MARD 標準色 (A~M) 與特殊色系：💧L高透(1~7)、✨P珠光(1~23)、🌡️Q溫變(1~5 漸層)、🍬R半透(1~28)、💎T亮片、🌙Y夜光(1~5)、☀️Z光變(1~8 漸層)。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              {beadsProduct && (
                <div className="flex items-center bg-[#FAF7F2] p-1 rounded-xl border border-[#E8DEC8] text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => handleQuickUpdateBeadsDiscountMode('combined')}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      (beadsProduct.tier_discount_mode || 'combined') === 'combined'
                        ? 'bg-[#8B5B43] text-white shadow-2xs'
                        : 'text-[#6D5D52] hover:text-[#3E332B]'
                    }`}
                  >
                    混色合計包數享優惠
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickUpdateBeadsDiscountMode('per_color')}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      beadsProduct.tier_discount_mode === 'per_color'
                        ? 'bg-[#8B5B43] text-white shadow-2xs'
                        : 'text-[#6D5D52] hover:text-[#3E332B]'
                    }`}
                  >
                    單一色號滿包才享優惠
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  setEditingColorModal({
                    code: '',
                    series: 'T',
                    hex: '#E2DFD7',
                    name: '',
                    effect: '亮片',
                    is_available: true,
                    isNew: true
                  })
                }
                className="px-4 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
              >
                <Plus className="w-4 h-4" />
                <span>新增擴充色號</span>
              </button>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="bg-white rounded-2xl p-4 border border-[#E8DEC8] shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={adminColorSearch}
                  onChange={e => setAdminColorSearch(e.target.value)}
                  placeholder="搜尋色號、名稱或材質（例如：L1、Z1、Q1、高透、半透、亮片、夜光、溫變、光變、珠光...）"
                  className="w-full pl-9 pr-4 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-xs font-bold outline-none focus:border-[#8B5B43]"
                />
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={savingColor}
                  onClick={() => handleBatchToggleFilteredColors(true)}
                  className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>篩選結果全設供貨中</span>
                </button>
                <button
                  type="button"
                  disabled={savingColor}
                  onClick={() => handleBatchToggleFilteredColors(false)}
                  className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5"
                >
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  <span>篩選結果全設補貨中</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setAdminColorSeriesFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
                  adminColorSeriesFilter === 'ALL'
                    ? 'bg-[#8B5B43] text-white'
                    : 'bg-[#FAF7F2] text-[#6D5D52] border border-[#E8DEC8]'
                }`}
              >
                全部 ({allMergedBeadColors.length})
              </button>
              <button
                type="button"
                onClick={() => setAdminColorSeriesFilter('SPECIAL')}
                className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
                  adminColorSeriesFilter === 'SPECIAL'
                    ? 'bg-[#8B5B43] text-white'
                    : 'bg-amber-50/80 text-[#8B5B43] border border-amber-200'
                }`}
              >
                ✨ 特殊色系總覽 (
                {
                  allMergedBeadColors.filter(
                    c => !['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'M'].includes(c.series)
                  ).length
                }
                )
              </button>
              {adminSeriesTabs.map(s => {
                const count = allMergedBeadColors.filter(c => c.series === s.key).length;
                const isSpecial = s.group === 'special';
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setAdminColorSeriesFilter(s.key)}
                    className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
                      adminColorSeriesFilter === s.key
                        ? 'bg-[#8B5B43] text-white'
                        : isSpecial
                          ? 'bg-[#FAF7F2] text-[#8B5B43] border border-[#D8C6B0]'
                          : 'bg-[#FAF7F2] text-[#6D5D52] border border-[#E8DEC8]'
                    }`}
                  >
                    {s.shortLabel || `${s.key}系`} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Colors Grid */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E8DEC8] shadow-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
              {filteredAdminBeadColors.map(color => {
                const isAvailable = color.is_available !== false;
                const swatchStyle = getBeadSwatchStyle(color);

                return (
                  <div
                    key={color.code}
                    className={`p-2.5 rounded-2xl border flex flex-col justify-between gap-2 transition ${
                      isAvailable
                        ? 'bg-[#FAF7F2]/60 border-[#E8DEC8]'
                        : 'bg-rose-50/40 border-rose-200 opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center font-mono font-black text-xs border border-[#E8DEC8]/80 shrink-0"
                        style={swatchStyle}
                        title={
                          color.gradient
                            ? `${color.code} ${color.name} (變色漸層)`
                            : `${color.code} ${color.name || ''}`
                        }
                      >
                        {color.code}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs text-[#3E332B] truncate">
                          {color.name || color.code}
                        </div>
                        <div className="text-[10px] text-[#8C8279] flex items-center gap-1 truncate">
                          {color.effect && color.effect !== '標準色' ? (
                            <span className="text-[#8B5B43] font-bold">{color.effect}</span>
                          ) : null}
                          <span className="font-mono">{color.hex}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 pt-1 border-t border-[#E8DEC8]/60">
                      <button
                        type="button"
                        disabled={savingColor}
                        onClick={() => handleToggleColorAvailability(color)}
                        className={`flex-1 py-1 rounded-lg text-[10px] font-bold transition ${
                          isAvailable
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                        }`}
                      >
                        {isAvailable ? '🟢 供貨中' : '🔴 補貨中'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingColorModal({ ...color, isNew: false })}
                        className="p-1 rounded-lg bg-white border border-[#E8DEC8] text-[#6D5D52] hover:text-[#8B5B43]"
                        title="編輯色號名稱與色碼"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODALS */}
      {/* ========================================================= */}
      {/* 1. Verify Payment Modal */}
      {verifyModalOrder && (
        <div data-testid="shop-verify-modal" className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in">
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <h3 className="font-black text-base text-[#3E332B]">✅ 款項對帳確認</h3>
              <button disabled={verifySubmitting || verifyNotFoundSubmitting} onClick={() => { verifyBatchIdRef.current = null; setVerifyModalOrder(null); }} className="text-gray-400 hover:text-gray-600 disabled:opacity-40">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#8C8279]">單號：</span>
                <span className="font-mono font-bold text-[#3E332B]">#{verifyModalOrder.order_ref}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C8279]">顧客：</span>
                <span className="font-bold text-[#3E332B]">
                  {verifyModalOrder.user?.name} ({verifyModalOrder.user?.phone})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C8279]">總額 / 應付訂金：</span>
                <span className="font-bold text-[#8B5B43]">
                  總額 NT$ {verifyModalOrder.total_amount} / 訂金 NT$ {verifyModalOrder.deposit_required}
                </span>
              </div>
              <div className="flex justify-between" data-testid="shop-verify-balance-info">
                <span className="text-[#8C8279]">目前帳況：</span>
                <span className="font-bold text-[#3E332B]">
                  已收 NT${verifyModalOrder.paid_amount || 0}／尚欠 NT${Math.max(0, verifyModalOrder.balance_amount ?? (verifyModalOrder.total_amount - (verifyModalOrder.paid_amount || 0)))}
                </span>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#6D5D52] mb-1">這次收到 ($)：</label>
                  <input
                    type="number"
                    data-testid="shop-verify-amount"
                    value={verifyPaidAmount}
                    onChange={e => setVerifyPaidAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#6D5D52] mb-1">付款方式：</label>
                  <select
                    data-testid="shop-verify-method"
                    value={verifyMethod}
                    onChange={e => setVerifyMethod(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold text-sm outline-none bg-white"
                  >
                    {storePaymentMethods.map(m => (
                      <option key={m.key} value={m.key}>{m.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {verifyMethod === 'cash' && (
                <div className="grid grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-[#6D5D52] mb-1">收到現金 ($)：</label>
                    <input
                      type="number"
                      value={verifyCashReceived}
                      onChange={e => setVerifyCashReceived(e.target.value)}
                      placeholder={verifyPaidAmount || '留空當剛好'}
                      className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold text-sm outline-none"
                    />
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] text-xs font-bold flex justify-between">
                    <span className="text-[#8C8279]">找零</span>
                    <span>
                      NT$ {(() => {
                        const a = Number(verifyPaidAmount) || 0;
                        const r = verifyCashReceived !== '' ? Number(verifyCashReceived) : a;
                        return Math.max(0, r - a);
                      })()}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="fullPay"
                  checked={verifyIsFullPayment}
                  onChange={e => {
                    const bal = Math.max(0, verifyModalOrder.balance_amount ?? (verifyModalOrder.total_amount - (verifyModalOrder.paid_amount || 0)));
                    setVerifyIsFullPayment(e.target.checked);
                    if (e.target.checked) setVerifyPaidAmount(String(bal));
                    else setVerifyPaidAmount(String(Math.min(bal, verifyModalOrder.deposit_required || bal)));
                  }}
                  className="w-4 h-4 accent-[#8B5B43]"
                />
                <label htmlFor="fullPay" className="text-xs font-bold text-[#3E332B]">
                  標記為「本次全額結清剩餘尾款」（尚欠 NT${Math.max(0, verifyModalOrder.balance_amount ?? (verifyModalOrder.total_amount - (verifyModalOrder.paid_amount || 0)))}）
                </label>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="sendLine"
                  checked={verifySendLine}
                  onChange={e => setVerifySendLine(e.target.checked)}
                  className="w-4 h-4 accent-[#8B5B43]"
                />
                <label htmlFor="sendLine" className="text-xs font-bold text-emerald-800">
                  同步發送《🎉 訂金對帳成功通知卡》至顧客 LINE
                </label>
              </div>
            </div>

            {verifyNotFoundConfirm ? (
              <form onSubmit={handleVerifyNotFoundSubmit} className="mt-2 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-3">
                <div className="text-xs font-bold text-rose-800">
                  二次確認：標記為「已對帳・查無入帳」
                </div>
                <p className="text-[11px] text-rose-700">
                  實收將記為 NT$ 0，專屬收款帳號仍會維持綁定保留（待取消訂單並再次查無入帳後再手動釋放）。
                </p>
                <textarea
                  rows={2}
                  required
                  data-testid="shop-verify-not-found-note"
                  value={verifyNotFoundNote}
                  onChange={e => setVerifyNotFoundNote(e.target.value)}
                  placeholder="請填寫查帳備註（必填，如：網銀核對當日明細無末五碼入帳）"
                  className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs focus:outline-none focus:border-rose-500"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={verifyNotFoundSubmitting}
                    onClick={() => setVerifyNotFoundConfirm(false)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
                  >
                    返回
                  </button>
                  <button
                    type="submit"
                    data-testid="shop-verify-not-found-submit"
                    disabled={verifyNotFoundSubmitting || !verifyNotFoundNote.trim()}
                    className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                  >
                    {verifyNotFoundSubmitting ? '處理中...' : '確認標記查無入帳'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="pt-3 flex gap-2 justify-between items-center">
                {(verifyModalOrder.paid_amount || 0) === 0 ? (
                  <button
                    type="button"
                    data-testid="shop-verify-not-found-btn"
                    disabled={verifySubmitting || verifyNotFoundSubmitting}
                    onClick={() => {
                      setVerifyNotFoundConfirm(true);
                      setVerifyNotFoundNote('');
                    }}
                    className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold disabled:opacity-50"
                  >
                    查無入帳
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={verifySubmitting || verifyNotFoundSubmitting}
                    onClick={() => {
                      verifyBatchIdRef.current = null;
                      setVerifyModalOrder(null);
                    }}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold disabled:opacity-50"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    data-testid="shop-verify-confirm-btn"
                    disabled={verifySubmitting || verifyNotFoundSubmitting}
                    onClick={handleVerifyPaymentSubmit}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs disabled:opacity-50"
                  >
                    {verifySubmitting ? '處理中...' : '確認對帳'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 1b. Collect Balance Modal */}
      {collectModalOrder && (
        <div data-testid="shop-collect-modal" className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in">
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <h3 className="font-black text-base text-[#3E332B]">💵 商城訂單收尾款</h3>
              <button disabled={collectSubmitting} onClick={() => { collectBatchIdRef.current = null; setCollectModalOrder(null); }} className="text-gray-400 hover:text-gray-600 disabled:opacity-40">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#8C8279]">單號：</span>
                <span className="font-mono font-bold text-[#3E332B]">#{collectModalOrder.order_ref}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C8279]">顧客：</span>
                <span className="font-bold text-[#3E332B]">
                  {collectModalOrder.user?.name} ({collectModalOrder.user?.phone})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8C8279]">目前帳況：</span>
                <span className="font-bold text-[#8B5B43]">
                  已收 NT${collectModalOrder.paid_amount || 0}／尚欠 NT${collectModalOrder.balance_amount || 0}
                </span>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#6D5D52] mb-1">這次收到 ($)：</label>
                  <input
                    type="number"
                    data-testid="shop-collect-amount"
                    value={collectAmount}
                    onChange={e => setCollectAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#6D5D52] mb-1">付款方式：</label>
                  <select
                    data-testid="shop-collect-method"
                    value={collectMethod}
                    onChange={e => setCollectMethod(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold text-sm outline-none bg-white"
                  >
                    {storePaymentMethods.map(m => (
                      <option key={m.key} value={m.key}>{m.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {collectMethod === 'cash' && (
                <div className="grid grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-[#6D5D52] mb-1">收到現金 ($)：</label>
                    <input
                      type="number"
                      data-testid="shop-collect-cash-received"
                      value={collectCashReceived}
                      onChange={e => setCollectCashReceived(e.target.value)}
                      placeholder={collectAmount ? `預設剛好 ${collectAmount}` : '留空當剛好'}
                      className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold text-sm outline-none"
                    />
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] text-xs font-bold flex justify-between" data-testid="shop-collect-change">
                    <span className="text-[#8C8279]">找零</span>
                    <span>
                      NT$ {(() => {
                        const a = Number(collectAmount) || 0;
                        const r = collectCashReceived !== '' ? Number(collectCashReceived) : a;
                        return Math.max(0, r - a);
                      })()}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 flex gap-2 justify-end">
              <button
                type="button"
                disabled={collectSubmitting}
                onClick={() => { collectBatchIdRef.current = null; setCollectModalOrder(null); }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={collectSubmitting}
                data-testid="shop-collect-confirm-btn"
                onClick={handleCollectBalanceSubmit}
                className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-xs disabled:opacity-50"
              >
                {collectSubmitting ? '處理中...' : '確認收款'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Wish Reply Modal */}
      {wishReplyOrder && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in">
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <h3 className="font-black text-base text-[#3E332B]">💬 店家許願回覆（直接顯示於訂單內）</h3>
              <button onClick={() => setWishReplyOrder(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {wishReplyOrder.wish_note && (
              <div className="bg-amber-50 p-3 rounded-xl border border-amber-200 text-xs text-amber-900">
                <strong>顧客當初許願：</strong> {wishReplyOrder.wish_note}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#6D5D52]">店家回覆內容：</label>
              <textarea
                rows="3"
                value={wishReplyText}
                onChange={e => setWishReplyText(e.target.value)}
                placeholder="例如：已為您備妥吉伊卡哇配色款工具組！到店時將一併交付給您✨"
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl text-xs outline-none focus:border-[#8B5B43]"
              />
              <p className="text-[11px] text-[#8C8279]">
                💡 此回覆將即時顯示在顧客端的「我的預購訂單」內，不會發送 LINE 干擾顧客。
              </p>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWishReplyOrder(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleWishReplySubmit}
                className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
              >
                儲存回覆
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Arrival Date Edit Modal */}
      {arrivalDateOrder && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in">
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <h3 className="font-black text-base text-[#3E332B]">📅 修改預計到貨／取貨日期區間</h3>
              <button onClick={() => setArrivalDateOrder(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#6D5D52]">預計到貨文字：</label>
              <input
                type="text"
                value={arrivalDateText}
                onChange={e => setArrivalDateText(e.target.value)}
                placeholder="例如：預計 11/10 ~ 11/15 到貨"
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArrivalDateOrder(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleArrivalDateSubmit}
                className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
              >
                儲存日期
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Edit Product Modal (With Multi-Image Upload & Tier Discount Mode) */}
      {editProductModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-xl space-y-4 max-h-[92vh] overflow-y-auto animate-zoom-in">
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <h3 className="font-black text-base text-[#3E332B] flex items-center gap-1.5">
                {editProductModal.id ? (
                  <>
                    <Pencil className="w-4 h-4 text-[#8B5B43]" />
                    <span>編輯商品資訊與展示圖片</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-[#8B5B43]" />
                    <span>新增商品品項</span>
                  </>
                )}
              </h3>
              <button onClick={() => setEditProductModal(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#6D5D52] mb-1">商品名稱：</label>
                <input
                  type="text"
                  value={editProductModal.name || ''}
                  onChange={e => setEditProductModal(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">商品代碼 (Code)：</label>
                  <input
                    type="text"
                    value={editProductModal.code || ''}
                    onChange={e => setEditProductModal(prev => ({ ...prev, code: e.target.value }))}
                    disabled={!!editProductModal.id}
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">分類：</label>
                  <select
                    value={editProductModal.category || 'bundle'}
                    onChange={e => setEditProductModal(prev => ({ ...prev, category: e.target.value }))}
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
                  >
                    <option value="bundle">套裝預購</option>
                    <option value="beads">融合豆</option>
                    <option value="tools">3D工具</option>
                    <option value="boards">豆板</option>
                    <option value="cloth">烘焙布</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">售價 ($)：</label>
                  <input
                    type="number"
                    value={editProductModal.price ?? 0}
                    onChange={e => setEditProductModal(prev => ({ ...prev, price: e.target.value }))}
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">預購訂金金額 ($)：</label>
                  <input
                    type="number"
                    value={editProductModal.deposit_amount ?? 0}
                    onChange={e => setEditProductModal(prev => ({ ...prev, deposit_amount: e.target.value }))}
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none"
                  />
                </div>
              </div>

              {/* Product Images Upload & Multi-Image Gallery */}
              <div className="bg-[#FAF7F2] p-4 rounded-2xl border border-[#E8DEC8] space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-[#3E332B] flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-[#8B5B43]" />
                    <span>商品展示圖片（支援多張圖片、前台可點擊放大預覽）：</span>
                  </label>
                  <label className="px-3 py-1.5 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl font-bold cursor-pointer flex items-center gap-1.5 transition shadow-2xs">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingImage ? '壓縮處理中...' : '📷 選擇照片上傳'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleProductFileSelect}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Paste External Image URL */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newImageUrlInput}
                    onChange={e => setNewImageUrlInput(e.target.value)}
                    placeholder="或貼上外部圖片網址 (https://...)"
                    className="flex-1 px-3 py-1.5 bg-white border border-[#E8DEC8] rounded-xl outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddExternalImageUrl}
                    className="px-3 py-1.5 bg-white border border-[#8B5B43] text-[#8B5B43] hover:bg-[#8B5B43] hover:text-white rounded-xl font-bold transition"
                  >
                    加入網址
                  </button>
                </div>

                {/* Uploaded Images Preview List */}
                {Array.isArray(editProductModal.images_json) && editProductModal.images_json.length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                    {editProductModal.images_json.map((imgUrl, idx) => (
                      <div
                        key={idx}
                        className={`relative rounded-xl overflow-hidden border-2 bg-white aspect-square group ${
                          idx === 0 ? 'border-[#8B5B43]' : 'border-[#E8DEC8]'
                        }`}
                      >
                        <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                        {idx === 0 && (
                          <span className="absolute top-1 left-1 bg-[#8B5B43] text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                            主圖
                          </span>
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-black/65 p-1 flex items-center justify-between opacity-0 group-hover:opacity-100 transition">
                          {idx !== 0 ? (
                            <button
                              type="button"
                              onClick={() => handleSetPrimaryProductImage(idx)}
                              className="text-[10px] text-amber-300 font-bold hover:underline"
                            >
                              設為主圖
                            </button>
                          ) : (
                            <span className="text-[10px] text-white/70">封面</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveProductImage(idx)}
                            className="text-rose-300 hover:text-rose-400 p-0.5"
                            title="移除圖片"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#8C8279]">
                    目前尚無商品圖片，可點擊右上角「📷 選擇照片上傳」直接從手機或電腦選取照片。
                  </p>
                )}
              </div>

              {/* Tier Discount Mode Selector (for Beads or tiered items) */}
              {(editProductModal.category === 'beads' ||
                (Array.isArray(editProductModal.tier_pricing) && editProductModal.tier_pricing.length > 0)) && (
                <div className="bg-amber-50/80 p-4 rounded-2xl border border-amber-200 space-y-2">
                  <label className="block font-bold text-amber-950">
                    🌈 多包階梯優惠計算方式（滿 10 包 $150、滿 20 包 $280）：
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditProductModal(prev => ({ ...prev, tier_discount_mode: 'combined' }))
                      }
                      className={`p-2.5 rounded-xl border text-left transition ${
                        (editProductModal.tier_discount_mode || 'combined') === 'combined'
                          ? 'bg-[#8B5B43] text-white border-[#8B5B43] font-bold'
                          : 'bg-white text-[#3E332B] border-amber-200'
                      }`}
                    >
                      <div className="font-bold">🎉 混色合計包數享優惠</div>
                      <div className="text-[10px] opacity-85 mt-0.5">
                        不同色號加總達 10 包 / 20 包即享優惠價
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditProductModal(prev => ({ ...prev, tier_discount_mode: 'per_color' }))
                      }
                      className={`p-2.5 rounded-xl border text-left transition ${
                        editProductModal.tier_discount_mode === 'per_color'
                          ? 'bg-[#8B5B43] text-white border-[#8B5B43] font-bold'
                          : 'bg-white text-[#3E332B] border-amber-200'
                      }`}
                    >
                      <div className="font-bold">📌 單一色號獨立計算</div>
                      <div className="text-[10px] opacity-85 mt-0.5">
                        同一個色號購買達 10 包 / 20 包才享優惠價
                      </div>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-bold text-[#6D5D52] mb-1">
                  預計到貨說明（留空則前台不顯示預計到貨區間）：
                </label>
                <input
                  type="text"
                  value={editProductModal.estimated_arrival_text || ''}
                  onChange={e =>
                    setEditProductModal(prev => ({ ...prev, estimated_arrival_text: e.target.value }))
                  }
                  placeholder="留空即不顯示（僅 221色全配套裝建議填寫）"
                  className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-medium outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="allowWish"
                  checked={!!editProductModal.allow_wish_input}
                  onChange={e =>
                    setEditProductModal(prev => ({ ...prev, allow_wish_input: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#8B5B43]"
                />
                <label htmlFor="allowWish" className="font-bold text-[#3E332B]">
                  開放顧客輸入款式／IP角色許願欄
                </label>
              </div>

              <div>
                <label className="block font-bold text-[#6D5D52] mb-1">商品說明：</label>
                <textarea
                  rows="3"
                  value={editProductModal.description || ''}
                  onChange={e => setEditProductModal(prev => ({ ...prev, description: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-medium outline-none"
                />
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-[#E8DEC8]">
              <button
                type="button"
                onClick={() => setEditProductModal(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => handleSaveProduct(editProductModal)}
                className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
              >
                確認儲存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Add / Edit Bead Color Modal */}
      {editingColorModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEditingColor}
            className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in"
          >
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <h3 className="font-black text-base text-[#3E332B] flex items-center gap-1.5">
                {editingColorModal.isNew ? (
                  <>
                    <Plus className="w-4 h-4 text-[#8B5B43]" />
                    <span>新增擴充拼豆色號</span>
                  </>
                ) : (
                  <>
                    <Pencil className="w-4 h-4 text-[#8B5B43]" />
                    <span>編輯色號 {editingColorModal.code}</span>
                  </>
                )}
              </h3>
              <button
                type="button"
                onClick={() => setEditingColorModal(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">色號代碼 (如 T2、L7、Z9)：</label>
                  <input
                    type="text"
                    required
                    value={editingColorModal.code || ''}
                    onChange={e => {
                      const val = e.target.value.toUpperCase();
                      const rawSeries = val.replace(/[0-9]/g, '') || editingColorModal.series;
                      const detectedSeries = rawSeries === 'ZG' ? 'Z' : rawSeries;
                      const seriesEffectMap = {
                        L: '高透',
                        P: '珠光',
                        Q: '溫變',
                        R: '半透',
                        T: '亮片',
                        Y: '夜光',
                        Z: '光變'
                      };
                      setEditingColorModal(prev => ({
                        ...prev,
                        code: val,
                        series: detectedSeries,
                        effect: seriesEffectMap[detectedSeries] || prev.effect || '標準色'
                      }));
                    }}
                    placeholder="例如: T2 或 L7"
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">所屬色系分區：</label>
                  <input
                    type="text"
                    required
                    value={editingColorModal.series || 'T'}
                    onChange={e =>
                      setEditingColorModal(prev => ({
                        ...prev,
                        series: e.target.value.toUpperCase()
                      }))
                    }
                    placeholder="例如: L / P / Q / R / T / Y / Z"
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#6D5D52] mb-1">代表主色碼 (HEX)：</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={
                      /^#[0-9A-Fa-f]{6}$/.test(editingColorModal.hex)
                        ? editingColorModal.hex
                        : '#CCCCCC'
                    }
                    onChange={e =>
                      setEditingColorModal(prev => ({ ...prev, hex: e.target.value.toUpperCase() }))
                    }
                    className="w-11 h-10 rounded-lg border border-[#E8DEC8] cursor-pointer p-0.5 bg-white"
                  />
                  <input
                    type="text"
                    value={editingColorModal.hex || '#CCCCCC'}
                    onChange={e =>
                      setEditingColorModal(prev => ({ ...prev, hex: e.target.value.toUpperCase() }))
                    }
                    className="flex-1 px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none"
                  />
                </div>
              </div>

              {(editingColorModal.effect === '光變' ||
                editingColorModal.effect === '溫變' ||
                editingColorModal.series === 'Z' ||
                editingColorModal.series === 'Q') && (
                <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200 space-y-1.5">
                  <label className="block font-bold text-amber-900">
                    🌈 變色漸層副色碼 (選填，用於溫變/光變雙色漸層顯示)：
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={
                        /^#[0-9A-Fa-f]{6}$/.test(editingColorModal.subHex)
                          ? editingColorModal.subHex
                          : '#FFFFFF'
                      }
                      onChange={e =>
                        setEditingColorModal(prev => ({
                          ...prev,
                          subHex: e.target.value.toUpperCase()
                        }))
                      }
                      className="w-9 h-8 rounded-lg border border-amber-300 cursor-pointer p-0.5 bg-white"
                    />
                    <input
                      type="text"
                      value={editingColorModal.subHex || ''}
                      onChange={e =>
                        setEditingColorModal(prev => ({
                          ...prev,
                          subHex: e.target.value.toUpperCase()
                        }))
                      }
                      placeholder="例如: #FFFFFF 或過渡色碼"
                      className="flex-1 px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg font-mono font-bold outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">顯示名稱 / 備註：</label>
                  <input
                    type="text"
                    value={editingColorModal.name || ''}
                    onChange={e => setEditingColorModal(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="例如: 高透藍 / 亮片粉"
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#6D5D52] mb-1">材質 / 特效類型：</label>
                  <select
                    value={editingColorModal.effect || '標準色'}
                    onChange={e =>
                      setEditingColorModal(prev => ({ ...prev, effect: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
                  >
                    <option value="標準色">標準色 (A~M系)</option>
                    <option value="高透">💧 高透系列 (L系 1~7)</option>
                    <option value="珠光">✨ 珠光系列 (P系)</option>
                    <option value="溫變">🌡️ 溫變系列 (Q系 - 漸層)</option>
                    <option value="半透">🍬 半透系列 (R系)</option>
                    <option value="亮片">💎 亮片系列 (T系)</option>
                    <option value="夜光">🌙 夜光系列 (Y系)</option>
                    <option value="光變">☀️ 光變系列 (Z系 - 漸層)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="colorAvail"
                  checked={editingColorModal.is_available !== false}
                  onChange={e =>
                    setEditingColorModal(prev => ({ ...prev, is_available: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#8B5B43]"
                />
                <label htmlFor="colorAvail" className="font-bold text-[#3E332B]">
                  開放顧客選購（勾選為供貨中；取消勾選則顯示補貨中）
                </label>
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-[#E8DEC8]">
              <button
                type="button"
                onClick={() => setEditingColorModal(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#3E332B] rounded-xl text-xs font-bold"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingColor}
                className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
              >
                {savingColor ? '儲存中...' : '確認儲存色號'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 6. Picking / Packing Summary Modal */}
      {showPickingModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setShowPickingModal(false)}
        >
          <div
            className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-2xl space-y-5 max-h-[90vh] overflow-y-auto animate-zoom-in"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
              <div>
                <h3 className="font-black text-base sm:text-lg text-[#3E332B] flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-[#8B5B43]" />
                  <span>
                    預購商品與拼豆色號揀貨總表（共匯總 {pickingSummary.targetOrders.length} 筆訂單）
                  </span>
                </h3>
                <p className="text-xs text-[#8C8279] mt-0.5">
                  {selectedOrderIds.length > 0
                    ? `目前僅計算您手動勾選的 ${selectedOrderIds.length} 筆訂單`
                    : '目前自動計算列表中所有「未取消且尚未取貨」的預購訂單'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPickingModal(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pickingSummary.targetOrders.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#8C8279]">
                目前尚無待備貨的預購訂單
              </div>
            ) : (
              <div className="space-y-5 text-xs">
                {/* 1. Product Totals */}
                <div className="space-y-2">
                  <h4 className="font-black text-sm text-[#3E332B]">
                    各項商品需求總數：
                  </h4>
                  <div className="bg-[#FAF7F2] rounded-2xl border border-[#E8DEC8] divide-y divide-[#E8DEC8]/70">
                    {pickingSummary.products.map((prod, idx) => (
                      <div key={idx} className="p-3 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-[#3E332B] text-sm">{prod.name}</span>
                          <span className="text-[11px] text-[#8C8279] ml-2">
                            (來自 {prod.ordersCount} 筆訂單)
                          </span>
                        </div>
                        <span className="font-mono font-black text-base text-[#8B5B43] bg-white px-3 py-1 rounded-xl border border-[#E8DEC8]">
                          共 × {prod.qty}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 2. Parsed MARD Bead Colors Breakdown */}
                {pickingSummary.beadColors.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-black text-sm text-[#3E332B]">
                        10g 融合豆 — 各色號揀貨總包數（共 {pickingSummary.beadColors.length} 種色號、合計 {pickingSummary.totalBeadBags} 包）：
                      </h4>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 bg-[#FAF7F2] p-3.5 rounded-2xl border border-[#E8DEC8]">
                      {pickingSummary.beadColors.map(([code, totalBags]) => {
                        const colorObj = allMergedBeadColors.find(c => c.code === code);
                        const swatchStyle = getBeadSwatchStyle(colorObj);
                        return (
                          <div
                            key={code}
                            className="bg-white border border-[#E5DFD7] rounded-xl p-2 flex items-center justify-between shadow-2xs"
                          >
                            <span
                              className="w-7 h-7 rounded-full inline-flex items-center justify-center font-mono font-black text-xs border border-[#E8DEC8]/80 shrink-0"
                              style={swatchStyle}
                            >
                              {code}
                            </span>
                            <span className="font-mono font-black text-sm text-[#3E332B]">
                              ×{totalBags}包
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Unparsed Manual Notes */}
                {pickingSummary.unparsedNotes.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-black text-sm text-amber-800">
                      手動備註（未指定標準色號格式，需人工確認）：
                    </h4>
                    <div className="bg-amber-50 rounded-2xl border border-amber-200 p-3 space-y-1.5">
                      {pickingSummary.unparsedNotes.map((u, i) => (
                        <div key={i} className="text-amber-950">
                          <span className="font-mono font-bold">#{u.order_ref}</span> ({u.customer} · {u.qty}包)：
                          <span className="font-bold ml-1">{u.note}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-[#E8DEC8] flex justify-between items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const lines = [
                    `【拾光製所 預購揀貨統計單】（共 ${pickingSummary.targetOrders.length} 筆訂單）`,
                    '',
                    '商品總數：',
                    ...pickingSummary.products.map(p => `- ${p.name}：共 ${p.qty}`),
                    ''
                  ];
                  if (pickingSummary.beadColors.length > 0) {
                    lines.push(
                      `融合豆色號總計（共 ${pickingSummary.totalBeadBags} 包）：`,
                      pickingSummary.beadColors.map(([c, q]) => `${c}×${q}包`).join('、')
                    );
                  }
                  navigator.clipboard?.writeText(lines.join('\n'));
                  showToast('已複製揀貨統計清單文字！可直接貼至 LINE 或備忘錄', 'success');
                }}
                className="px-4 py-2 bg-[#FAF7F2] hover:bg-[#EBE5DF] text-[#8B5B43] border border-[#E8DEC8] rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5"
              >
                <ClipboardList className="w-4 h-4" />
                <span>一鍵複製揀貨單文字</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPickingModal(false)}
                className="px-6 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
              >
                關閉視窗
              </button>
            </div>
          </div>
        </div>
      )}

      {cancelModalOrder && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmCancelOrder}
            className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-[#3E332B]">取消商城訂單並處理退款</h3>
              <p className="text-xs text-[#6D5D52] mt-1">
                單號 #{cancelModalOrder.order_ref} · 已收金額 NT$ {(cancelModalOrder.paid_amount || 0).toLocaleString()}
              </p>
              {cancelModalOrder.payment_status === 'reported_pending_verify' && (
                <p className="text-xs font-bold text-rose-700 mt-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  顧客已回報匯款（待對帳），請先對帳確認實收金額後再取消。
                </p>
              )}
            </div>

            {(cancelModalOrder.paid_amount || 0) > 0 && (
              <>
                <div>
                  <label className="block text-xs font-bold text-[#3E332B] mb-1">
                    退款金額（最多可退 NT$ {cancelModalOrder.paid_amount}）
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={cancelModalOrder.paid_amount}
                    step={1}
                    required
                    data-testid="shop-cancel-refund-amount"
                    value={cancelRefundAmount}
                    onChange={(e) => setCancelRefundAmount(e.target.value)}
                    className="w-full rounded-xl border border-[#E8DEC8] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#8B5B43]"
                  />
                </div>
                {Number(cancelRefundAmount) > 0 && (
                  <div>
                    <label className="block text-xs font-bold text-[#3E332B] mb-1">退款方式</label>
                    <select
                      data-testid="shop-cancel-refund-method"
                      value={cancelRefundMethod}
                      onChange={(e) => setCancelRefundMethod(e.target.value)}
                      className="w-full rounded-xl border border-[#E8DEC8] px-3 py-2 text-sm focus:outline-none focus:border-[#8B5B43]"
                    >
                      {storePaymentMethods
                        .filter((m) => String(m.key || '').toLowerCase() !== 'pass')
                        .map((m) => (
                          <option key={m.key} value={m.key}>
                            {m.label}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-[#3E332B] mb-1">
                取消／退款原因
                {(cancelModalOrder.paid_amount || 0) > 0 && Number(cancelRefundAmount) < cancelModalOrder.paid_amount
                  ? '（部分／不退款必填）'
                  : '（選填）'}
              </label>
              <textarea
                rows={2}
                data-testid="shop-cancel-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                required={(cancelModalOrder.paid_amount || 0) > 0 && Number(cancelRefundAmount) < cancelModalOrder.paid_amount}
                placeholder="例如：客人改約其他商品／同意保留部分手續費"
                className="w-full rounded-xl border border-[#E8DEC8] px-3 py-2 text-sm focus:outline-none focus:border-[#8B5B43]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => setCancelModalOrder(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                返回
              </button>
              <button
                type="submit"
                data-testid="shop-cancel-submit"
                disabled={
                  cancelSubmitting ||
                  cancelModalOrder.payment_status === 'reported_pending_verify' ||
                  ((cancelModalOrder.paid_amount || 0) > 0 &&
                    Number(cancelRefundAmount) < cancelModalOrder.paid_amount &&
                    !cancelReason.trim())
                }
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-50"
              >
                {cancelSubmitting ? '處理中...' : '確認取消訂單'}
              </button>
            </div>
          </form>
        </div>
      )}

      {releasePoolOrder && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReleasePool}
            className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-[#3E332B]">確認沒有入帳，釋放帳號</h3>
              <p className="text-xs text-[#6D5D52] mt-1">
                訂單 #{releasePoolOrder.order_ref} 已取消但仍保留專屬收款帳號（{releasePoolOrder.assigned_pool_account}）。請先查明銀行明細確認未收到此筆匯款後再釋放回帳號池。
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#3E332B] mb-1">
                查帳確認說明（必填）
              </label>
              <textarea
                rows={3}
                required
                data-testid="shop-release-pool-note"
                value={releasePoolNote}
                onChange={(e) => setReleasePoolNote(e.target.value)}
                placeholder="例如：已核對網銀明細，確認無末五碼匯入"
                className="w-full rounded-xl border border-[#E8DEC8] px-3 py-2 text-sm focus:outline-none focus:border-[#8B5B43]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={releasingPool}
                onClick={() => setReleasePoolOrder(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                type="submit"
                data-testid="shop-release-pool-submit"
                disabled={releasingPool || !releasePoolNote.trim()}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold disabled:opacity-50"
              >
                {releasingPool ? '釋放中...' : '確認沒有入帳，釋放帳號'}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed top-6 right-6 z-[250] px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-sm font-bold animate-in fade-in slide-in-from-top-4 duration-200 ${
            toast.type === 'error'
              ? 'bg-rose-700 text-white'
              : toast.type === 'success'
              ? 'bg-emerald-700 text-white'
              : 'bg-sg-ink text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
          ) : (
            <Check className="w-4 h-4 flex-shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <ConfirmPanel
        isOpen={Boolean(confirmDialog)}
        onClose={() => setConfirmDialog(null)}
        onConfirm={async () => {
          const fn = confirmDialog?.onConfirm;
          setConfirmDialog(null);
          if (fn) await fn();
        }}
        title={confirmDialog?.title || '確認操作'}
        message={confirmDialog?.message || ''}
        confirmText={confirmDialog?.confirmText || '確認'}
        cancelText="取消"
        danger={confirmDialog?.danger || false}
      />
    </div>
  );
}
