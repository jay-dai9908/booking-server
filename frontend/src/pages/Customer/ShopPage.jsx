import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Sparkles,
  Grid,
  Check,
  Plus,
  Minus,
  Clock,
  Copy,
  MessageCircle,
} from 'lucide-react';
import CustomerLayout from '../../components/customer/CustomerLayout';
import AppBar from '../../components/customer/AppBar';
import BottomTabBar from '../../components/customer/BottomTabBar';
import BottomActionBar from '../../components/customer/BottomActionBar';
import Button from '../../components/customer/Button';
import Pill from '../../components/customer/Pill';
import { Card, KV, Divider } from '../../components/customer/Card';
import Field from '../../components/customer/Field';
import Stepper from '../../components/customer/Stepper';
import EmptyState from '../../components/customer/EmptyState';
import { BeadLoader, BeadRow } from '../../components/customer/Bead';
import { SoftBox, ErrorBanner } from '../../components/customer/Banners';
import BeadPickerSheet from '../../components/customer/sheets/BeadPickerSheet';
import CopyFallbackSheet from '../../components/customer/sheets/CopyFallbackSheet';
import GuestLineLoginButton from '../../components/customer/GuestLineLoginButton';
import { useToast } from '../../components/customer/Toast';
import { useGlobalSettings } from '../../hooks/customer/useGlobalSettings';
import { useCustomerProfile } from '../../hooks/customer/useCustomerProfile';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import api from '../../api/axios';
import { initiateLineOAuth, getGuestLineAction } from '../../utils/lineAuth';
import { copyTextReliable } from '../../utils/customer/clipboard';
import { safeHttpUrl } from '@shared/safeUrl.js';
import {
  formatMoney,
  formatMoneyBig,
  formatDateTime,
} from '../../utils/customer/format';
import {
  getMergedBeadColors,
  calculateBeadsSubtotalWithMode,
} from '../../utils/mardBeadColors';

const SHOP_DRAFT_STORAGE_KEY = 'shiguang_shop_draft_cart';

function loadSavedShopDraft() {
  try {
    const raw =
      sessionStorage.getItem(SHOP_DRAFT_STORAGE_KEY) ||
      localStorage.getItem(SHOP_DRAFT_STORAGE_KEY) ||
      '{}';
    return JSON.parse(raw);
  } catch (e) {
    return {};
  }
}

const CATEGORY_TABS = [
  { id: 'all', label: '全部' },
  { id: 'beads', label: '融合豆' },
  { id: 'tools_3d', label: '3D 工具' },
  { id: 'boards', label: '豆板' },
  { id: 'ironing_cloth', label: '烘焙布' },
];

export default function ShopPage({ userRole, isLineEntry = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const view = searchParams.get('view') || 'list'; // 'list' | 'checkout' | 'done'
  const doneOrderId = searchParams.get('order') || null;

  const { settings: globalSettings } = useGlobalSettings();
  const { user } = useCustomerProfile();
  const isLoggedInCustomer = user?.role === 'customer' || userRole === 'customer';
  // /preorder and /shop/order are LINE-entry preorder flows -> always allow direct LINE login & purchase.
  // /shop is the external preview page -> opens official LINE OA outside LINE, or logs in when opened inside LINE.
  const guestLineAction = isLineEntry ? 'login' : getGuestLineAction('preview');
  const shouldShowOfficialLine = guestLineAction === 'oa';

  // Products and config state
  const [products, setProducts] = useState([]);
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [paymentLoadError, setPaymentLoadError] = useState(false);
  const [loading, setLoading] = useState(true);

  // Cart draft state
  const initialDraft = useMemo(() => loadSavedShopDraft(), []);
  const [cart, setCart] = useState(() => (initialDraft.cart && typeof initialDraft.cart === 'object' ? initialDraft.cart : {}));
  const [beadColorSelectionsByProduct, setBeadColorSelectionsByProduct] = useState(() => {
    if (initialDraft.beadColorSelectionsByProduct && typeof initialDraft.beadColorSelectionsByProduct === 'object') {
      return initialDraft.beadColorSelectionsByProduct;
    }
    return {};
  });
  const [legacyBeadColorSelections, setLegacyBeadColorSelections] = useState(() => (
    !initialDraft.beadColorSelectionsByProduct &&
    initialDraft.beadColorSelections &&
    typeof initialDraft.beadColorSelections === 'object'
      ? initialDraft.beadColorSelections
      : null
  ));
  const [wishNote, setWishNote] = useState(() => initialDraft.wishNote || '');
  const [customerNote, setCustomerNote] = useState(() => initialDraft.customerNote || '');

  // Active filter tab
  const [activeCategory, setActiveCategory] = useState('all');

  // Sheet state
  const [activeBeadsProductId, setActiveBeadsProductId] = useState(null);
  const [copyFallbackText, setCopyFallbackText] = useState('');

  // Checkout form state
  const [deliveryMethod, setDeliveryMethod] = useState('store_pickup'); // 'store_pickup' | 'delivery'
  const [shippingAddress, setShippingAddress] = useState({ name: '', phone: '', address: '' });
  const [selectedPaymentCode, setSelectedPaymentCode] = useState('');
  const [selectedBankInfo, setSelectedBankInfo] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Done page state
  const [doneOrder, setDoneOrder] = useState(null);
  const [doneOrderLoading, setDoneOrderLoading] = useState(false);
  const [remittanceLast5Input, setRemittanceLast5Input] = useState('');
  const [reportingLast5, setReportingLast5] = useState(false);
  const [reportedSuccess, setReportedSuccess] = useState(false);

  // Persist cart
  useEffect(() => {
    try {
      const serialized = JSON.stringify({
        cart,
        beadColorSelectionsByProduct,
        wishNote,
        customerNote,
      });
      sessionStorage.setItem(SHOP_DRAFT_STORAGE_KEY, serialized);
      localStorage.setItem(SHOP_DRAFT_STORAGE_KEY, serialized);
    } catch (e) {}
  }, [cart, beadColorSelectionsByProduct, wishNote, customerNote]);

  const applyPaymentConfig = (data) => {
    setPaymentConfig(data);
    setPaymentLoadError(false);
    const methods = data?.payment_methods || [];
    const getAvailCount = (m) => {
      if (m.method_type !== 'POOL_ACCOUNT') return 1;
      if (data?.pool_available_counts && typeof data.pool_available_counts[m.code] === 'number') {
        return data.pool_available_counts[m.code];
      }
      return m.code === 'ctbc_pool' ? (data?.ctbc_pool_available_count ?? 0) : 0;
    };
    const availableMethods = methods.filter((m) => getAvailCount(m) > 0);
    const currentValid = availableMethods.find((m) => m.code === selectedPaymentCode);
    const defaultMethod = currentValid || availableMethods[0] || methods[0];
    if (defaultMethod) {
      setSelectedPaymentCode(defaultMethod.code);
      const rawAccounts = defaultMethod.bank_accounts_json;
      const bankAccounts = Array.isArray(rawAccounts)
        ? rawAccounts
        : typeof rawAccounts === 'string'
        ? JSON.parse(rawAccounts || '[]')
        : [];
      if (bankAccounts.length > 0) {
        const b = bankAccounts[0];
        setSelectedBankInfo(`${b.bank_name} (${b.bank_code}) ${b.account}`);
      } else {
        setSelectedBankInfo('');
      }
    } else {
      setSelectedPaymentCode('');
      setSelectedBankInfo('');
    }
  };

  const fetchPaymentMethods = async () => {
    try {
      const payRes = await api.get('/shop/payment-methods');
      if (payRes.data) {
        applyPaymentConfig(payRes.data);
        return true;
      }
      setPaymentLoadError(true);
      return false;
    } catch (err) {
      console.error('Failed to reload payment methods', err);
      setPaymentLoadError(true);
      return false;
    }
  };

  // Fetch products and payment methods
  const fetchShopData = async () => {
    try {
      setLoading(true);
      const [prodRes, payRes] = await Promise.all([
        api.get('/shop/products'),
        api.get('/shop/payment-methods').catch(() => ({ data: null })),
      ]);
      setProducts(Array.isArray(prodRes.data) ? prodRes.data : []);
      if (payRes.data) {
        applyPaymentConfig(payRes.data);
      } else {
        setPaymentLoadError(true);
      }
    } catch (err) {
      console.error('Failed to load shop data', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPaymentMethod = (m) => {
    setSelectedPaymentCode(m.code);
    const rawAccounts = m.bank_accounts_json;
    const bankAccounts = Array.isArray(rawAccounts)
      ? rawAccounts
      : typeof rawAccounts === 'string'
      ? JSON.parse(rawAccounts || '[]')
      : [];
    if (bankAccounts.length > 0) {
      const b = bankAccounts[0];
      setSelectedBankInfo(`${b.bank_name} (${b.bank_code}) ${b.account}`);
    } else {
      setSelectedBankInfo('');
    }
  };

  useEffect(() => {
    fetchShopData();
  }, []);

  // Fetch order for done view
  useEffect(() => {
    if (view === 'done' && doneOrderId) {
      setDoneOrderLoading(true);
      api.get('/shop/my-orders')
        .then((res) => {
          const list = Array.isArray(res.data) ? res.data : [];
          const found = list.find(
            (o) =>
              String(o.id) === String(doneOrderId) ||
              o.order_ref === doneOrderId ||
              o.order_number === doneOrderId
          );
          if (found) {
            setDoneOrder(found);
            if (found.remittance_last5) setReportedSuccess(true);
          } else {
            navigate('/history?tab=orders', { replace: true });
          }
        })
        .catch(() => {
          navigate('/history?tab=orders', { replace: true });
        })
        .finally(() => {
          setDoneOrderLoading(false);
        });
    }
  }, [view, doneOrderId, navigate]);

  const bundleProduct = useMemo(() => products.find((p) => p.category === 'bundle'), [products]);
  const beadsProducts = useMemo(() => products.filter((p) => p.category === 'beads'), [products]);
  const activeBeadsProduct = useMemo(
    () => beadsProducts.find((p) => p.id === activeBeadsProductId) || null,
    [beadsProducts, activeBeadsProductId]
  );

  // Migrate legacy single-product beadColorSelections once products load
  useEffect(() => {
    if (!legacyBeadColorSelections || beadsProducts.length === 0) return;
    const firstId = beadsProducts[0].id;
    setBeadColorSelectionsByProduct((prev) => ({
      ...prev,
      [firstId]: prev[firstId] || legacyBeadColorSelections,
    }));
    setLegacyBeadColorSelections(null);
  }, [legacyBeadColorSelections, beadsProducts]);

  const allBeadColors = useMemo(() => {
    return getMergedBeadColors(paymentConfig?.bead_colors_json || []);
  }, [paymentConfig]);

  // Available categories
  const availableCategoryTabs = useMemo(() => {
    const existingCats = new Set(products.map((p) => p.category));
    return CATEGORY_TABS.filter((tab) => tab.id === 'all' || existingCats.has(tab.id));
  }, [products]);

  // Cart operations
  const updateCartQty = (productId, delta) => {
    setCart((prev) => {
      const cur = prev[productId] || 0;
      const next = Math.max(0, cur + delta);
      const updated = { ...prev };
      if (next <= 0) {
        delete updated[productId];
      } else {
        updated[productId] = next;
      }
      return updated;
    });
  };

  const setCartQtyDirect = (productId, qty) => {
    setCart((prev) => {
      const updated = { ...prev };
      if (qty <= 0) {
        delete updated[productId];
      } else {
        updated[productId] = qty;
      }
      return updated;
    });
  };

  // Sync beads quantity with color selections per product
  const handleUpdateBeadColors = (newColors) => {
    if (!activeBeadsProduct) return;
    const pid = activeBeadsProduct.id;
    setBeadColorSelectionsByProduct((prev) => ({
      ...prev,
      [pid]: newColors,
    }));
    const totalBags = Object.values(newColors).reduce((acc, q) => acc + (Number(q) || 0), 0);
    setCartQtyDirect(pid, totalBags);
  };

  // Deposit calculation helper matching backend shopController.js
  const calcItemDeposit = (prod, qty, lineSubtotal) => {
    if (!prod?.is_preorder) return 0;
    const perUnit = Number(prod.deposit_amount) || 0;
    if (perUnit > 0) {
      return Math.min(perUnit * qty, lineSubtotal);
    }
    return lineSubtotal;
  };

  // Cart calculations
  const { totalItemsCount, totalAmount, depositTotal, itemsBreakdown } = useMemo(() => {
    let itemsCount = 0;
    let sumTotal = 0;
    let sumDeposit = 0;
    const breakdown = [];

    // Bundle
    if (bundleProduct && cart[bundleProduct.id] > 0) {
      const q = cart[bundleProduct.id];
      itemsCount += q;
      const itemSubtotal = (bundleProduct.price || 0) * q;
      const itemDeposit = calcItemDeposit(bundleProduct, q, itemSubtotal);
      sumTotal += itemSubtotal;
      sumDeposit += itemDeposit;
      breakdown.push({
        product: bundleProduct,
        qty: q,
        subtotal: itemSubtotal,
        deposit: itemDeposit,
      });
    }

    // Beads (each beads product independently tracks its own colors and pricing)
    for (const bp of beadsProducts) {
      if (cart[bp.id] > 0) {
        itemsCount += 1; // Section 6.17: 融合豆整筆算 1 件
        const q = cart[bp.id];
        const colorsForProduct = beadColorSelectionsByProduct[bp.id] || {};
        const itemSubtotal = calculateBeadsSubtotalWithMode(bp, q, colorsForProduct);
        const itemDeposit = calcItemDeposit(bp, q, itemSubtotal);
        sumTotal += itemSubtotal;
        sumDeposit += itemDeposit;
        breakdown.push({
          product: bp,
          qty: q,
          subtotal: itemSubtotal,
          deposit: itemDeposit,
          isBeads: true,
          colorSelections: colorsForProduct,
        });
      }
    }

    // Other items
    for (const p of products) {
      if (p.category === 'bundle' || p.category === 'beads') continue;
      const q = cart[p.id];
      if (q > 0) {
        itemsCount += q;
        const itemSubtotal = (p.price || 0) * q;
        const itemDeposit = calcItemDeposit(p, q, itemSubtotal);
        sumTotal += itemSubtotal;
        sumDeposit += itemDeposit;
        breakdown.push({
          product: p,
          qty: q,
          subtotal: itemSubtotal,
          deposit: itemDeposit,
        });
      }
    }

    return {
      totalItemsCount: itemsCount,
      totalAmount: sumTotal,
      depositTotal: sumDeposit,
      itemsBreakdown: breakdown,
    };
  }, [products, cart, bundleProduct, beadsProducts, beadColorSelectionsByProduct]);

  // Shipping fee
  const shippingFee = deliveryMethod === 'delivery' ? (globalSettings?.shop_shipping_fee ?? 60) : 0;
  const finalTotalAmount = totalAmount + shippingFee;
  const finalDepositAmount = Math.min(
    depositTotal + (deliveryMethod === 'delivery' ? shippingFee : 0),
    finalTotalAmount
  );

  // Filtered products (excluding bundle product)
  const filteredProducts = useMemo(() => {
    let list = products.filter((p) => p.category !== 'bundle');
    if (activeCategory !== 'all') {
      list = list.filter((p) => p.category === activeCategory);
    }
    return list;
  }, [products, activeCategory]);

  useEffect(() => {
    if (view === 'checkout' && !isLoggedInCustomer) {
      navigate(location.pathname, { replace: true });
    }
  }, [view, isLoggedInCustomer, location.pathname, navigate]);

  // Handle Checkout Button
  const safeOfficialLineUrl = safeHttpUrl(globalSettings?.official_line_url);
  const handleGoToCheckout = () => {
    if (!isLoggedInCustomer) {
      const checkoutReturnPath = `${location.pathname}?view=checkout`;
      if (shouldShowOfficialLine) {
        if (!safeOfficialLineUrl) {
          console.warn('official_line_url is not configured, falling back to LINE Login');
          initiateLineOAuth({ prefix: 'preorder_', returnPath: checkoutReturnPath });
        }
        return;
      }
      initiateLineOAuth({ prefix: 'preorder_', returnPath: checkoutReturnPath });
      return;
    }
    setSearchParams({ view: 'checkout' });
  };

  // Submit Order
  const handleSubmitOrder = async () => {
    if (deliveryMethod === 'delivery') {
      if (!shippingAddress.name?.trim() || !shippingAddress.phone?.trim() || !shippingAddress.address?.trim()) {
        toast.show('請填寫完整宅配收件人資訊', { type: 'error' });
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const formatBeadNote = (colorMap) => {
        const entries = Object.entries(colorMap || {})
          .filter(([, q]) => Number(q) > 0)
          .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
        return {
          entries,
          text: entries.map(([code, q]) => `${code}×${q}包`).join('、'),
        };
      };

      const beadNoteParts = [];
      const mappedItems = itemsBreakdown.map((item) => {
        if (item.isBeads) {
          const { entries, text } = formatBeadNote(item.colorSelections);
          if (text) {
            beadNoteParts.push(`${item.product.name}：${text}`);
          }
          return {
            product_id: item.product.id,
            quantity: item.qty,
            customization_note: text || null,
            color_breakdown: entries.length > 0 ? item.colorSelections : null,
          };
        }
        return {
          product_id: item.product.id,
          quantity: item.qty,
          customization_note: null,
          color_breakdown: null,
        };
      });
      const hasBundleInCart = !!(bundleProduct && cart[bundleProduct.id] > 0);

      const combinedCustomerNote = [
        beadNoteParts.length > 0 ? `【融合豆色號明細】：${beadNoteParts.join('；')}` : '',
        customerNote.trim() ? `【一般備註】：${customerNote.trim()}` : '',
      ].filter(Boolean).join('\n');

      const payload = {
        items: mappedItems,
        payment_method_code: selectedPaymentCode,
        selected_bank_info: selectedBankInfo || null,
        delivery_method: deliveryMethod === 'delivery' ? 'shipping' : 'store_pickup',
        shipping_info: deliveryMethod === 'delivery' ? shippingAddress : null, // { name, phone, address }
        wish_note: hasBundleInCart && wishNote.trim() ? wishNote.trim() : null,
        customer_note: combinedCustomerNote || null,
        remittance_last5: null,
      };

      const res = await api.post('/shop/orders', payload);
      const createdOrder = res.data?.order || res.data;

      // Clear draft cart
      try {
        sessionStorage.removeItem(SHOP_DRAFT_STORAGE_KEY);
        localStorage.removeItem(SHOP_DRAFT_STORAGE_KEY);
      } catch (e) {}

      navigate(`${location.pathname}?view=done&order=${createdOrder.order_ref || createdOrder.order_number || createdOrder.id}`, { replace: true });
    } catch (err) {
      console.error('Failed to submit order', err);
      const errData = err.response?.data;
      const msg = errData?.message || errData?.error || '送出失敗，請重試';
      toast.show(msg, { type: 'error' });
      if (err.response?.status === 409 && errData?.code === 'NO_POOL_ACCOUNT') {
        await fetchPaymentMethods();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Remittance on Done page
  const handleReportRemittance = async () => {
    if (!doneOrder) return;
    const clean = remittanceLast5Input.trim();
    if (!/^\d{5}$/.test(clean)) {
      toast.show('請輸入 5 位數字帳號末五碼', { type: 'error' });
      return;
    }
    setReportingLast5(true);
    try {
      await api.patch(`/shop/orders/${doneOrder.id}/remittance`, { remittance_last5: clean });
      toast.show('已回報末五碼', { type: 'success' });
      setReportedSuccess(true);
    } catch (err) {
      console.error('Failed to report remittance', err);
      toast.show(err.response?.data?.error || '回報失敗，請稍後再試', { type: 'error' });
    } finally {
      setReportingLast5(false);
    }
  };

  // Copy bank account on Done page
  const handleCopyAccount = async (account) => {
    const unspaced = String(account || '').replace(/\s+/g, '');
    const res = await copyTextReliable(unspaced);
    if (res.ok) {
      toast.show('已複製帳號', { type: 'success' });
    } else {
      setCopyFallbackText(unspaced);
    }
  };

  // Has preorder items flag for AppBar right pill
  const hasPreorderItems = products.some((p) => p.is_preorder !== false);
  const isDesktop = useIsDesktop();
  const shopEnabled =
    globalSettings?.shop_enabled !== false && globalSettings?.show_shop_button !== false;

  // -------------------------------------------------------------
  // VIEW: DONE (?view=done)
  // -------------------------------------------------------------
  if (view === 'done') {
    if (doneOrderLoading) {
      return (
        <CustomerLayout bare>
          <div className="py-20 flex justify-center">
            <BeadLoader />
          </div>
        </CustomerLayout>
      );
    }

    const orderNumber = doneOrder?.order_ref || doneOrder?.order_number || doneOrder?.id || doneOrderId;
    const depositRequired = doneOrder?.deposit_required || 0;
    const deadlineStr = doneOrder?.payment_deadline ? formatDateTime(doneOrder.payment_deadline, 'MM/dd HH:mm') : '';
    const paymentInfo = doneOrder?.payment_info || {
      needs_payment: doneOrder?.payment_method_code !== 'onsite',
      method_type: null,
      bank_label: '',
      account: doneOrder?.assigned_pool_account || doneOrder?.selected_bank_info || null,
      payment_url: doneOrder?.assigned_pool_url || null,
      instructions: null,
      require_last5: doneOrder?.payment_method_code !== 'onsite',
      account_missing: false,
    };
    const isTransfer = Boolean(paymentInfo.needs_payment);
    const safeDonePaymentUrl = safeHttpUrl(paymentInfo.payment_url);
    const safeShopLineUrl =
      safeHttpUrl(globalSettings?.line_button_url) ||
      safeOfficialLineUrl ||
      safeHttpUrl(paymentConfig?.line_button_url) ||
      safeHttpUrl(paymentConfig?.official_line_url);

    return (
      <CustomerLayout bare>
        <div className="flex flex-col min-h-[100dvh]">
          {/* 1. Grid Area */}
          <div className="sg-peg border-b border-sg-line grid justify-items-center gap-2 text-center px-5 pt-[max(28px,calc(env(safe-area-inset-top)+20px))] pb-[18px]">
            <div className="h-[50px] w-[50px] rounded-full bg-sg-sage text-white grid place-items-center shadow-sg-pop">
              <Check className="w-7 h-7" strokeWidth={2.4} />
            </div>
            <h1 className="font-display text-[24px] leading-[1.3] font-bold text-sg-ink">
              預購成功！
            </h1>
            <div className="font-num sg-small">{orderNumber}</div>
          </div>

          {/* 2. Content */}
          <div className="grid gap-3 px-4 pt-[14px] pb-5 flex-1">
            {isTransfer ? (
              <Card gap={8}>
                <div className="text-[14px] font-bold text-sg-ink">
                  {deadlineStr ? `請在 ${deadlineStr} 前完成付款` : '請盡快完成付款'}
                </div>
                <div className="font-num font-extrabold text-[28px] leading-[1.1] text-sg-brown">
                  {formatMoneyBig(depositRequired)}
                </div>

                {paymentInfo.account_missing ? (
                  <div className="rounded-[12px] bg-sg-danger-soft border border-sg-danger/30 px-3 py-2.5 text-[13px] font-bold text-sg-danger grid gap-2">
                    <div>這筆訂單還沒有收款帳號，請先不要匯款，傳 LINE 給我們</div>
                    {safeShopLineUrl && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<MessageCircle className="w-4 h-4" />}
                        onClick={() => window.open(safeShopLineUrl, '_blank', 'noopener,noreferrer')}
                        className="w-full"
                      >
                        傳 LINE 給我們
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    {paymentInfo.account && (
                      <div className="grid gap-[2px] rounded-[12px] bg-sg-bg px-3 py-[10px]">
                        {paymentInfo.bank_label && (
                          <div className="sg-small">{paymentInfo.bank_label}</div>
                        )}
                        <div className="flex justify-between items-center gap-2">
                          <span className="font-num font-extrabold text-[16px] text-sg-ink break-all">
                            {paymentInfo.account}
                          </span>
                          <Button
                            variant="text"
                            size="sm"
                            icon={<Copy className="w-4 h-4" />}
                            onClick={() => handleCopyAccount(paymentInfo.account)}
                            className="text-sg-brown font-bold shrink-0"
                          >
                            複製
                          </Button>
                        </div>
                        {safeDonePaymentUrl && (
                          <a
                            href={safeDonePaymentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[12.5px] font-bold text-sg-brown underline mt-1"
                          >
                            開啟付款連結 →
                          </a>
                        )}
                      </div>
                    )}
                    {paymentInfo.instructions && (
                      <div className="rounded-[12px] bg-sg-bg px-3 py-[10px] text-[13px] text-sg-ink whitespace-pre-line">
                        {paymentInfo.instructions}
                      </div>
                    )}
                  </>
                )}

                {/* Remittance report */}
                {!paymentInfo.account_missing && paymentInfo.require_last5 && (
                  reportedSuccess ? (
                    <div className="text-sg-sage-ink text-[12px] font-bold">
                      已回報末五碼 {remittanceLast5Input || doneOrder?.remittance_last5}，店家確認後會更新狀態
                    </div>
                  ) : (
                    <div className="flex gap-[6px]">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        value={remittanceLast5Input}
                        onChange={(e) => setRemittanceLast5Input(e.target.value.replace(/\D/g, '').slice(0, 5))}
                        placeholder="匯款後輸入帳號末五碼"
                        className="flex-1 min-w-0 rounded-[10px] border-[1.5px] border-sg-line bg-sg-paper px-3 py-[6px] text-[16px] text-sg-ink placeholder:text-sg-full focus:border-sg-brown focus:outline-none"
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        loading={reportingLast5}
                        onClick={handleReportRemittance}
                        className="min-h-[44px] px-4"
                      >
                        回報
                      </Button>
                    </div>
                  )
                )}
              </Card>
            ) : (
              <Card gap={8}>
                <div className="text-[15px] font-bold text-sg-ink">
                  到店付款，不用先匯款
                </div>
                <div className="font-num font-extrabold text-[28px] leading-[1.1] text-sg-brown">
                  {formatMoneyBig(depositRequired)}
                </div>
              </Card>
            )}

            <div className="sg-small px-1">
              到貨後會用 LINE 通知你到門市取貨並付尾款。
            </div>
          </div>

          {/* 3. Fixed Bottom Area */}
          <div className="sticky bottom-0 z-40 bg-sg-paper border-t border-sg-line px-4 pt-3 pb-[max(18px,env(safe-area-inset-bottom))] grid gap-2">
            {isTransfer && !paymentInfo.account_missing && safeShopLineUrl && (
              <Button
                variant="secondary"
                size="sm"
                icon={<MessageCircle className="w-4 h-4" />}
                onClick={() => window.open(safeShopLineUrl, '_blank', 'noopener,noreferrer')}
                className="w-full"
              >
                傳 LINE 給我們對帳
              </Button>
            )}
            <Button
              variant="text"
              size="sm"
              onClick={() => navigate('/history?tab=orders')}
              className="w-full text-sg-brown font-bold"
            >
              查看我的預購
            </Button>
          </div>
        </div>
        <CopyFallbackSheet
          isOpen={Boolean(copyFallbackText)}
          onClose={() => setCopyFallbackText('')}
          title="複製匯款帳號"
          text={copyFallbackText}
        />
      </CustomerLayout>
    );
  }

  // -------------------------------------------------------------
  // VIEW: CHECKOUT (?view=checkout)
  // -------------------------------------------------------------
  if (view === 'checkout') {
    const isDepositEqualTotal = finalDepositAmount >= finalTotalAmount;
    const summaryPrefix = isDepositEqualTotal
      ? `總額 ${formatMoney(finalTotalAmount)} · 一次付清`
      : `總額 ${formatMoney(finalTotalAmount)} · 先付訂金`;

    const paymentMethods = paymentConfig?.payment_methods || [];

    const isShippingOpen = paymentConfig?.enable_shipping;

    return (
      <CustomerLayout
        desktopWidth="wide"
        header={
          <AppBar
            variant="backTwoLine"
            subtitle="確認訂單"
            showDesktopNav={isLoggedInCustomer}
            shopEnabled={shopEnabled}
            onBack={() => navigate(location.pathname)}
          />
        }
        bottom={
          !isDesktop ? (
            <BottomActionBar
              summary={summaryPrefix}
              price={finalDepositAmount}
              actionLabel="送出預購"
              loading={isSubmitting}
              disabled={isSubmitting || totalItemsCount === 0 || paymentLoadError || !selectedPaymentCode}
              onAction={handleSubmitOrder}
              hasTabBarBelow={false}
            />
          ) : null
        }
      >
        <div className={isDesktop ? 'grid grid-cols-12 gap-6 items-start pb-8' : 'contents'}>
          <div className={isDesktop ? 'col-span-7 grid gap-[10px] min-w-0' : 'grid gap-[10px] pb-8'}>
          {/* 1. Items Card */}
          <Card gap={6}>
            {itemsBreakdown.map((item, idx) => {
              if (item.isBeads) {
                const beadEntries = Object.entries(item.colorSelections || {}).filter(([, q]) => Number(q) > 0);
                const colorBreakdownText = beadEntries.map(([code, q]) => `${code}×${q}包`).join('、');
                return (
                  <div key={item.product.id || idx} className="grid gap-1">
                    <KV
                      label={`${item.product.name} ${item.qty} 包（${beadEntries.length} 色）`}
                      value={<b className="font-num">{formatMoney(item.subtotal)}</b>}
                    />
                    {colorBreakdownText && (
                      <div className="sg-small text-sg-muted pl-1">
                        {colorBreakdownText}
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <KV
                  key={item.product.id || idx}
                  label={`${item.product.name} ×${item.qty}`}
                  value={<b className="font-num">{formatMoney(item.subtotal)}</b>}
                />
              );
            })}
          </Card>

          {/* 2. Delivery Method */}
          <div className="grid gap-[6px]">
            <div className="text-[14px] font-bold text-sg-ink">取貨方式</div>
            {isShippingOpen ? (
              <>
                <div
                  role="tablist"
                  className="grid grid-cols-2 gap-[3px] rounded-[14px] bg-sg-brown-soft p-[3px] select-none text-center"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={deliveryMethod === 'store_pickup'}
                    onClick={() => setDeliveryMethod('store_pickup')}
                    className={`min-h-[44px] rounded-[11px] py-1 transition ${
                      deliveryMethod === 'store_pickup'
                        ? 'bg-sg-paper text-sg-ink shadow-[0_1px_3px_rgba(62,51,43,0.10)]'
                        : 'text-sg-muted'
                    }`}
                  >
                    <b className="block text-[13px] text-sg-ink">門市自取</b>
                    <span className="text-[12px] text-sg-muted">免運費</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={deliveryMethod === 'delivery'}
                    onClick={() => setDeliveryMethod('delivery')}
                    className={`min-h-[44px] rounded-[11px] py-1 transition ${
                      deliveryMethod === 'delivery'
                        ? 'bg-sg-paper text-sg-ink shadow-[0_1px_3px_rgba(62,51,43,0.10)]'
                        : 'text-sg-muted'
                    }`}
                  >
                    <b className="block text-[13px] text-sg-ink">宅配</b>
                    <span className="text-[12px] text-sg-muted">+ {formatMoney(globalSettings?.shop_shipping_fee ?? 60)}</span>
                  </button>
                </div>

                {deliveryMethod === 'delivery' && (
                  <div className="grid gap-3 p-3 rounded-[14px] bg-sg-paper border border-sg-line mt-1">
                    <Field
                      label="收件人"
                      required
                      value={shippingAddress.name}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, name: e.target.value })}
                      placeholder="收件人姓名"
                    />
                    <Field
                      label="手機號碼"
                      required
                      type="tel"
                      value={shippingAddress.phone}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, phone: e.target.value })}
                      placeholder="0912 345 678"
                    />
                    <Field
                      label="地址"
                      required
                      value={shippingAddress.address}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, address: e.target.value })}
                      placeholder="完整寄送地址"
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="sg-small text-sg-muted">
                門市自取（免運費）
              </div>
            )}
          </div>

          {/* 3. Payment Method */}
          <div className="grid gap-[6px]">
            <div className="text-[14px] font-bold text-sg-ink">付款方式</div>
            {paymentLoadError ? (
              <div className="rounded-[14px] border border-sg-danger/40 bg-sg-danger-soft px-3.5 py-3 grid gap-2">
                <div className="text-[13px] font-bold text-sg-danger">付款方式載入失敗</div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={fetchPaymentMethods}
                  className="justify-self-start"
                >
                  重新整理
                </Button>
              </div>
            ) : (
            <div className="grid gap-2">
              {paymentMethods.map((m) => {
                const isPool = m.method_type === 'POOL_ACCOUNT';
                const poolCount = isPool
                  ? (paymentConfig?.pool_available_counts && typeof paymentConfig.pool_available_counts[m.code] === 'number'
                      ? paymentConfig.pool_available_counts[m.code]
                      : (m.code === 'ctbc_pool' ? paymentConfig?.ctbc_pool_available_count ?? 0 : 0))
                  : null;
                const isPoolExhausted = isPool && poolCount === 0;
                const isSelected = selectedPaymentCode === m.code;
                const rawAccounts = m.bank_accounts_json;
                const bankAccounts = Array.isArray(rawAccounts)
                  ? rawAccounts
                  : typeof rawAccounts === 'string'
                  ? JSON.parse(rawAccounts || '[]')
                  : [];
                const hasMultipleBanks = bankAccounts.length > 1;

                return (
                  <div key={m.code} className="grid gap-1.5">
                    <label
                      className={`flex items-center gap-[10px] rounded-[14px] border-[1.5px] bg-sg-paper px-3 py-[9px] cursor-pointer transition select-none ${
                        isSelected
                          ? 'border-sg-brown bg-sg-selected'
                          : 'border-sg-line'
                      } ${isPoolExhausted ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        value={m.code}
                        disabled={isPoolExhausted}
                        checked={isSelected}
                        onChange={() => handleSelectPaymentMethod(m)}
                        className="sr-only"
                      />
                      <div
                        className={`w-[18px] h-[18px] rounded-full border-2 transition grid place-items-center shrink-0 ${
                          isSelected
                            ? 'border-[5px] border-sg-brown bg-white'
                            : 'border-sg-line'
                        }`}
                      />
                      <div className="flex-1 text-[13px] leading-[1.4]">
                        <b>{m.name}</b>
                        {isPool && (
                          <div className="sg-small">
                            {isPoolExhausted
                              ? '目前帳號已發完，請選其他方式'
                              : '送出後給你一組專屬轉帳帳號，對帳最快'}
                          </div>
                        )}
                      </div>
                    </label>

                    {isSelected && hasMultipleBanks && (
                      <div className="pl-7 pr-2 grid gap-1.5">
                        <div className="text-[12px] font-bold text-sg-muted">請選擇匯款銀行：</div>
                        {bankAccounts.map((b, bIdx) => {
                          const bankStr = `${b.bank_name} (${b.bank_code}) ${b.account}`;
                          const isBankSelected = selectedBankInfo === bankStr;
                          return (
                            <label
                              key={bIdx}
                              className={`flex items-center gap-2 px-3 py-2 rounded-[10px] border text-[13px] cursor-pointer transition ${
                                isBankSelected
                                  ? 'border-sg-brown bg-sg-paper font-bold text-sg-ink shadow-sm'
                                  : 'border-sg-line bg-sg-bg text-sg-muted hover:text-sg-ink'
                              }`}
                            >
                              <input
                                type="radio"
                                name="selected_bank"
                                value={bankStr}
                                checked={isBankSelected}
                                onChange={() => setSelectedBankInfo(bankStr)}
                                className="sr-only"
                              />
                              <div
                                className={`w-3.5 h-3.5 rounded-full border transition grid place-items-center shrink-0 ${
                                  isBankSelected
                                    ? 'border-[4px] border-sg-brown bg-white'
                                    : 'border-sg-line'
                                }`}
                              />
                              <span>{b.bank_name} ({b.bank_code}) {b.account}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}
          </div>

          {/* 4. Wish note if bundle allows it */}
          {bundleProduct && cart[bundleProduct.id] > 0 && bundleProduct.allow_wish_input && (
            <Field
              label="許願款式（選填）"
              isTextarea
              rows={2}
              value={wishNote}
              onChange={(e) => setWishNote(e.target.value)}
              placeholder={bundleProduct.wish_input_placeholder || '可以寫下你想要的顏色或款式'}
            />
          )}

          {/* 5. Customer note */}
          <Field
            label="備註（選填）"
            isTextarea
            rows={2}
            value={customerNote}
            onChange={(e) => setCustomerNote(e.target.value)}
            placeholder="其他需要備註的需求"
          />
        </div>

        {isDesktop && (
          <div className="col-span-5 sticky top-24 flex flex-col gap-3 min-w-0">
            <Card gap={10}>
              <div className="text-[15px] font-bold text-sg-ink">預購應付金額</div>
              <div className="text-[13px] text-sg-muted">{summaryPrefix}</div>
              <Divider />
              <div className="flex items-baseline justify-between">
                <span className="text-[13px] text-sg-muted">本次應付</span>
                <span className="font-num font-extrabold text-[26px] leading-none text-sg-brown">
                  {formatMoneyBig(finalDepositAmount)}
                </span>
              </div>
              <Button
                variant="primary"
                size="md"
                loading={isSubmitting}
                disabled={isSubmitting || totalItemsCount === 0 || paymentLoadError || !selectedPaymentCode}
                onClick={handleSubmitOrder}
                className="w-full"
              >
                送出預購
              </Button>
            </Card>
          </div>
        )}
      </div>
      </CustomerLayout>
    );
  }

  // -------------------------------------------------------------
  // VIEW: LIST (Catalog)
  // -------------------------------------------------------------
  const summaryBottomText = `已選 ${totalItemsCount} 件${depositTotal > 0 ? ` · 訂金 ${formatMoney(depositTotal)}` : ''}`;
  const catalogActionLabel = isLoggedInCustomer
    ? '去結帳'
    : shouldShowOfficialLine
    ? '加入官方 LINE 預約'
    : '登入進行購買';
  const catalogActionVariant = isLoggedInCustomer ? 'primary' : 'line';
  const catalogActionHref =
    !isLoggedInCustomer && shouldShowOfficialLine ? (safeOfficialLineUrl || undefined) : undefined;

  const bundleCardNode = bundleProduct && (() => {
    const isBundleSoldOut = bundleProduct.visibility_status === 'SOLD_OUT';
    return (
    <Card p={0} gap={0} className="overflow-hidden overflow-x-clip">
      <div className={isDesktop ? 'flex flex-row items-stretch' : 'block'}>
        {/* Image */}
        <div className={isDesktop ? 'w-60 shrink-0 relative bg-sg-peach-soft grid place-items-center overflow-hidden' : 'h-[96px] relative bg-sg-peach-soft grid place-items-center overflow-hidden'}>
          {bundleProduct.image_url ? (
            <img
              src={bundleProduct.image_url}
              alt={bundleProduct.name}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="sg-peg w-full h-full grid place-items-center overflow-hidden py-6">
              <BeadRow count={12} size={14} gap={4} />
            </div>
          )}
          {isBundleSoldOut && (
            <div className="absolute inset-0 bg-black/40 grid place-items-center">
              <Pill variant="full">已售完</Pill>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="grid gap-2 px-[14px] py-3 flex-1 min-w-0">
          <div className="flex justify-between items-center gap-2">
            <b className="text-[15px] text-sg-ink">{bundleProduct.name}</b>
            <span className="font-num font-extrabold text-[18px] text-sg-brown shrink-0">
              {formatMoney(bundleProduct.price)}
            </span>
          </div>

          {/* Gifts */}
          <div className="grid gap-[3px] sg-small">
            <div className="flex items-center gap-[6px]">
              <Check className="w-[14px] h-[14px] text-sg-sage-ink stroke-[2.5]" />
              <span>加贈 3D 列印工具組（可許願）</span>
            </div>
            <div className="flex items-center gap-[6px]">
              <Check className="w-[14px] h-[14px] text-sg-sage-ink stroke-[2.5]" />
              <span>取貨再送中板代燙 5 次卡</span>
            </div>
          </div>

          <div className="flex justify-between items-center gap-2 pt-1 border-t border-sg-line">
            <span className="sg-small">
              {bundleProduct.is_preorder
                ? `訂金 ${formatMoney(bundleProduct.deposit_amount || bundleProduct.price)}，到貨取件付尾款`
                : '取件時付清'}
            </span>
            <Stepper
              value={cart[bundleProduct.id] || 0}
              min={0}
              max={isBundleSoldOut ? 0 : 99}
              onMinus={() => updateCartQty(bundleProduct.id, -1)}
              onPlus={() => updateCartQty(bundleProduct.id, 1)}
              label={bundleProduct.name}
            />
          </div>
        </div>
      </div>
    </Card>
    );
  })();

  const categoryBarNode = (
    <div className={`sticky z-[25] bg-sg-bg py-2 flex gap-[6px] ${isDesktop ? 'top-[64px] flex-wrap' : 'top-[calc(53px+env(safe-area-inset-top))] -mx-4 px-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'}`}>
      {availableCategoryTabs.map((cat) => (
        <button
          key={cat.id}
          type="button"
          onClick={() => setActiveCategory(cat.id)}
          className={`min-h-[32px] px-3 py-1 rounded-full text-[12px] font-bold transition select-none flex-none ${
            activeCategory === cat.id
              ? 'bg-sg-brown text-white'
              : 'bg-sg-paper border border-sg-line text-sg-muted hover:text-sg-ink'
          }`}
        >
          {cat.label}
        </button>
      ))}
    </div>
  );

  const productGridNode = (
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 lg:gap-3">
      {filteredProducts.map((p) => {
        const isBeads = p.category === 'beads';
        const qtyInCart = cart[p.id] || 0;
        const isSoldOut = p.visibility_status === 'SOLD_OUT';

        let bgClass = 'bg-sg-peach-soft';
        let IconComponent = Sparkles;
        if (p.category === 'boards') {
          bgClass = 'bg-[#E9EFE4]';
          IconComponent = Grid;
        } else if (p.category === 'ironing_cloth') {
          bgClass = 'bg-sg-brown-soft';
          IconComponent = Grid;
        } else if (p.category === 'tools_3d') {
          bgClass = 'bg-[#F3E9DF]';
          IconComponent = Sparkles;
        }

        return (
          <div
            key={p.id}
            className="grid overflow-hidden rounded-[16px] border border-sg-line bg-sg-paper overflow-x-clip"
          >
            {/* Image */}
            <div className="aspect-square relative overflow-hidden">
              {p.image_url ? (
                <img
                  src={p.image_url}
                  alt={p.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className={`sg-peg w-full h-full grid place-items-center overflow-hidden ${bgClass}`}>
                  {isBeads ? (
                    <BeadRow count={6} size={11} gap={3} />
                  ) : (
                    <IconComponent className="w-[34px] h-[34px] text-sg-brown/60" />
                  )}
                </div>
              )}

              {isSoldOut && (
                <div className="absolute inset-0 bg-black/40 grid place-items-center">
                  <Pill variant="full">已售完</Pill>
                </div>
              )}
            </div>

            {/* Content */}
            <div className="grid gap-1 px-[10px] pt-2 pb-[10px]">
              <div className="text-[13px] font-bold leading-[1.4] line-clamp-2 min-h-[36px]">
                {p.name}
              </div>

              <div className="flex justify-between items-center mt-1">
                <span className="font-num font-extrabold text-[15px] text-sg-brown">
                  {formatMoney(p.price)}
                </span>

                {isBeads ? (
                  <button
                    type="button"
                    disabled={isSoldOut}
                    onClick={() => setActiveBeadsProductId(p.id)}
                    aria-label={`加入 ${p.name}`}
                    data-testid={`bead-picker-btn-${p.id}`}
                    className={`min-h-[36px] px-2.5 py-1 rounded-full bg-sg-brown text-white text-[11.5px] font-bold transition active:scale-[0.98] whitespace-nowrap ${
                      isSoldOut ? 'opacity-40 cursor-not-allowed' : 'hover:bg-sg-brown/90'
                    }`}
                  >
                    {qtyInCart > 0 ? `已選 ${qtyInCart} 包` : '選色號'}
                  </button>
                ) : qtyInCart > 0 ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateCartQty(p.id, -1)}
                      aria-label={`減少 ${p.name}`}
                      className="w-7 h-7 rounded-full border border-sg-line bg-sg-paper text-sg-brown grid place-items-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-num font-bold text-[14px] min-w-[16px] text-center">
                      {qtyInCart}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(p.id, 1)}
                      aria-label={`增加 ${p.name}`}
                      className="w-7 h-7 rounded-full bg-sg-brown text-white grid place-items-center"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isSoldOut}
                    onClick={() => updateCartQty(p.id, 1)}
                    aria-label={`加入 ${p.name}`}
                    className={`min-h-[44px] min-w-[44px] -mr-2 -my-2 grid place-items-center ${
                      isSoldOut ? 'opacity-40 cursor-not-allowed' : ''
                    }`}
                  >
                    <span className="w-7 h-7 rounded-full bg-sg-brown text-white grid place-items-center">
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <CustomerLayout
      desktopWidth="wide"
      header={
        <AppBar
          variant="brandTwoLine"
          subtitle="商品預購"
          showDesktopNav={isLoggedInCustomer}
          shopEnabled={shopEnabled}
          right={hasPreorderItems && <Pill variant="peach">限量預購</Pill>}
        />
      }
      bottom={
        !isDesktop ? (
          <div>
            {totalItemsCount > 0 ? (
              <div>
                <BottomActionBar
                  summary={summaryBottomText}
                  price={totalAmount}
                  actionLabel={catalogActionLabel}
                  actionVariant={catalogActionVariant}
                  actionHref={catalogActionHref}
                  target={catalogActionHref ? '_blank' : undefined}
                  rel={catalogActionHref ? 'noopener noreferrer' : undefined}
                  onAction={handleGoToCheckout}
                  hasTabBarBelow={isLoggedInCustomer}
                />
                {!isLoggedInCustomer && shouldShowOfficialLine && (
                  <div className="bg-sg-paper px-4 pb-2 text-center border-b border-sg-line">
                    <div className="sg-small text-sg-muted">
                      {globalSettings?.guest_line_hint_text || '會打開拾光製所的官方 LINE，從選單點『預約』就能登入'}
                    </div>
                  </div>
                )}
              </div>
            ) : !isLoggedInCustomer ? (
              <div className="bg-sg-paper border-t border-sg-line px-4 pt-3 pb-[max(18px,env(safe-area-inset-bottom))]">
                <GuestLineLoginButton
                  globalSettings={globalSettings}
                  page={isLineEntry ? 'home' : 'preview'}
                  action={isLineEntry ? 'login' : undefined}
                  prefix="preorder_"
                  returnPath={location.pathname}
                  label={!shouldShowOfficialLine ? '使用 LINE 登入預購' : undefined}
                />
              </div>
            ) : null}
            {isLoggedInCustomer && (
              <BottomTabBar shopEnabled={shopEnabled} />
            )}
          </div>
        ) : null
      }
    >
      <div className="grid gap-3 pb-8 overflow-x-clip">
        {loading ? (
          <div className="py-20 flex justify-center">
            <BeadLoader />
          </div>
        ) : isDesktop ? (
          <div className="grid grid-cols-12 gap-6 items-start">
            <div className="col-span-8 flex flex-col gap-3 min-w-0">
              {bundleCardNode}
              {categoryBarNode}
              {productGridNode}
            </div>

            <div className="col-span-4 sticky top-24 flex flex-col gap-3 min-w-0">
              <Card gap={10}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-bold text-sg-ink">預購購物車</span>
                  <span className="text-[12px] font-bold text-sg-brown">{summaryBottomText}</span>
                </div>

                {totalItemsCount === 0 ? (
                  <div className="text-[13px] text-sg-muted py-3">
                    尚未選購商品，請從左側選擇拼豆或工具配件加入購物車。
                  </div>
                ) : (
                  <div className="space-y-1.5 text-[13px]">
                    {itemsBreakdown.map((item, idx) => (
                      <div key={item.product.id || idx} className="flex justify-between items-center gap-2">
                        <span className="text-sg-ink truncate">
                          {item.product.name} ×{item.qty}
                        </span>
                        <span className="font-num font-bold text-sg-ink shrink-0">
                          {formatMoney(item.subtotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <Divider />

                <div className="flex items-baseline justify-between">
                  <span className="text-[13px] text-sg-muted">預購總額</span>
                  <span className="font-num font-extrabold text-[24px] leading-none text-sg-brown">
                    {formatMoneyBig(totalAmount)}
                  </span>
                </div>

                {totalItemsCount > 0 ? (
                  <>
                    <Button
                      variant={catalogActionVariant}
                      size="md"
                      href={catalogActionHref}
                      target={catalogActionHref ? '_blank' : undefined}
                      rel={catalogActionHref ? 'noopener noreferrer' : undefined}
                      onClick={catalogActionHref ? undefined : handleGoToCheckout}
                      className="w-full"
                    >
                      {catalogActionLabel}
                    </Button>
                    {!isLoggedInCustomer && shouldShowOfficialLine && (
                      <div className="sg-small text-sg-muted text-center">
                        {globalSettings?.guest_line_hint_text || '會打開拾光製所的官方 LINE，從選單點『預約』就能登入'}
                      </div>
                    )}
                  </>
                ) : !isLoggedInCustomer ? (
                  <GuestLineLoginButton
                    globalSettings={globalSettings}
                    page={isLineEntry ? 'home' : 'preview'}
                    action={isLineEntry ? 'login' : undefined}
                    prefix="preorder_"
                    returnPath={location.pathname}
                    label={!shouldShowOfficialLine ? '使用 LINE 登入預購' : undefined}
                  />
                ) : (
                  <Button variant="primary" size="md" disabled className="w-full">
                    請先選購商品
                  </Button>
                )}
              </Card>
            </div>
          </div>
        ) : (
          <>
            {bundleCardNode}
            {categoryBarNode}
            {productGridNode}
          </>
        )}
      </div>

      {/* Bead Picker Sheet */}
      {activeBeadsProduct && (
        <BeadPickerSheet
          isOpen={Boolean(activeBeadsProduct)}
          onClose={() => setActiveBeadsProductId(null)}
          product={activeBeadsProduct}
          selectedColors={beadColorSelectionsByProduct[activeBeadsProduct.id] || {}}
          onChangeColors={handleUpdateBeadColors}
          allColors={allBeadColors}
        />
      )}
    </CustomerLayout>
  );
}
