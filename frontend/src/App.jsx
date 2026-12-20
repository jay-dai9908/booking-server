import React, { useEffect, useState, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import api from './api/axios';
import { getBrowserClientInfo, getBrowserClientInfoAsync } from './utils/clientInfo';
import { ToastProvider } from './components/customer/Toast';
import { safeNextPath } from './utils/customer/nextPath';
import { seedAuthMeCache, invalidateAuthMeCache } from './utils/customer/authMeCache';

// Customer Entry Page (Eagerly loaded for instant LINE WebView startup)
import Home from './pages/Customer/Home';

// Customer Secondary Pages (Lazy-loaded so neither Customer Home nor Staff Admin downloads them upfront)
const Register = lazy(() => import('./pages/Customer/Register'));
const Booking = lazy(() => import('./pages/Customer/Booking'));
const Preview = lazy(() => import('./pages/Customer/Preview'));
const HistoryPage = lazy(() => import('./pages/Customer/HistoryPage'));
const ShopPage = lazy(() => import('./pages/Customer/ShopPage'));
const SelfServiceGuidePage = lazy(() => import('./pages/Customer/SelfServiceGuidePage'));
const SelfWorkUploadPage = lazy(() => import('./pages/Customer/SelfWorkUploadPage'));

// Admin Pages (Lazy-loaded via Code Splitting)
const AdminLogin = lazy(() => import('./pages/Admin/Login'));
const AdminLayout = lazy(() => import('./components/AdminLayout'));
const SessionsPage = lazy(() => import('./pages/Admin/SessionsPage'));
const ReservationsPage = lazy(() => import('./pages/Admin/ReservationsPage'));
const ShopAdminPage = lazy(() => import('./pages/Admin/ShopAdminPage'));
const MembersPage = lazy(() => import('./pages/Admin/MembersPage'));
const WeeklyPage = lazy(() => import('./pages/Admin/WeeklyPage'));
const SeatingPage = lazy(() => import('./pages/Admin/SeatingPage'));
const AccountingPage = lazy(() => import('./pages/Admin/AccountingPage'));
const StaffPage = lazy(() => import('./pages/Admin/StaffPage'));
const EquipmentPage = lazy(() => import('./pages/Admin/EquipmentPage'));
const CouponsPage = lazy(() => import('./pages/Admin/CouponsPage'));
const SettingsPage = lazy(() => import('./pages/Admin/SettingsPage'));
const SeatLayoutPage = lazy(() => import('./pages/Admin/SeatLayoutPage'));
const PrintStationPage = lazy(() => import('./pages/Admin/PrintStationPage'));
const KioskPage = lazy(() => import('./pages/Admin/KioskPage'));
const DisplayAdminPage = lazy(() => import('./pages/Admin/DisplayAdminPage'));
const LineAdminPage = lazy(() => import('./pages/Admin/LineAdminPage'));
const SelfWorksPage = lazy(() => import('./pages/Admin/SelfWorksPage'));
const DisplayPage = lazy(() => import('./pages/Display/DisplayPage'));

function CustomerRouteGuard({ userRole, children }) {
  const location = useLocation();
  if (userRole === 'customer') return children;
  const nextVal = safeNextPath(`${location.pathname}${location.search || ''}`);
  const suffix = nextVal ? `?next=${encodeURIComponent(nextVal)}` : '';
  if (userRole === 'temp_customer') {
    return <Navigate to={`/register${suffix}`} replace />;
  }
  return <Navigate to={`/${suffix}`} replace />;
}

function RegisterRouteGuard({ userRole, setUserRole }) {
  const location = useLocation();
  if (userRole === 'temp_customer') return <Register setUserRole={setUserRole} />;
  const params = new URLSearchParams(location.search);
  const nextTarget = safeNextPath(params.get('next'));
  if (userRole === 'customer' && nextTarget) {
    return <Navigate to={nextTarget} replace />;
  }
  return <Navigate to="/" replace />;
}

function App() {
  const [userRole, setUserRole] = useState(null); // 'customer', 'temp_customer', 'admin', or null
  const [initialAdminInfo, setInitialAdminInfo] = useState(null);
  const [loading, setLoading] = useState(
    () =>
      !window.location.pathname.startsWith('/display') &&
      !window.location.pathname.startsWith('/guide') &&
      !window.location.pathname.startsWith('/self-work')
  );

  useEffect(() => {
    if (
      window.location.pathname.startsWith('/display') ||
      window.location.pathname.startsWith('/guide') ||
      window.location.pathname.startsWith('/self-work')
    ) {
      setLoading(false);
      return;
    }
    const checkAuth = async () => {
      try {
        const isFastLoadPath =
          window.location.pathname.startsWith('/admin') ||
          window.location.pathname.startsWith('/shop') ||
          window.location.pathname.startsWith('/preorder') ||
          window.location.pathname.startsWith('/preview') ||
          window.location.pathname.startsWith('/guide');
        // Never block /admin, /shop, or /preview routes waiting on external ipify.org IP lookup
        const info = isFastLoadPath ? getBrowserClientInfo() : await getBrowserClientInfoAsync();
        const searchParams = new URLSearchParams(window.location.search);
        const hasOAuthCode = searchParams.has('code');
        const isEntryHome = window.location.pathname === '/' && !hasOAuthCode;

        let freshSession = '0';
        try {
          if (isEntryHome) {
            // Opening entry `/` without an OAuth callback code is a new visit entry
            sessionStorage.removeItem('shiguang_line_fresh_login');
          } else {
            freshSession = sessionStorage.getItem('shiguang_line_fresh_login') === '1' ? '1' : '0';
          }
        } catch (e) {}

        const response = await api.get('/auth/me', {
          params: {
            sw: info.screenWidth,
            sh: info.screenHeight,
            dpr: info.pixelRatio,
            lang: info.language,
            net: info.networkType,
            ip: info.publicIp,
            entry_home: isEntryHome ? '1' : '0',
            fresh_session: freshSession
          }
        });
        setUserRole(response.data.role);
        if (response.data.role === 'customer') {
          seedAuthMeCache(response.data);
        } else {
          invalidateAuthMeCache();
        }
        if (response.data.role === 'admin') {
          setInitialAdminInfo(response.data);
        }
      } catch (error) {
        invalidateAuthMeCache();
        try {
          sessionStorage.removeItem('shiguang_line_fresh_login');
          sessionStorage.removeItem('shiguang_auth_token');
        } catch (e) {}
        setUserRole(null);
      } finally {
        setLoading(false);
      }
    };
    checkAuth();
  }, []);

  if (loading) {
    return <div className="flex h-screen items-center justify-center">載入中...</div>;
  }

  return (
    <ToastProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="flex h-screen items-center justify-center text-gray-500">載入頁面中...</div>}>
          <Routes>
          {/* Customer Routes */}
          <Route path="/" element={<Home userRole={userRole} />} />
          <Route path="/preview" element={<Preview />} />
          <Route path="/guide/self-service" element={<SelfServiceGuidePage />} />
          <Route path="/self-work/:bookingRef" element={<SelfWorkUploadPage />} />
          <Route 
            path="/register" 
            element={<RegisterRouteGuard userRole={userRole} setUserRole={setUserRole} />} 
          />
          <Route 
            path="/booking" 
            element={<CustomerRouteGuard userRole={userRole}><Booking /></CustomerRouteGuard>} 
          />
          <Route 
            path="/history" 
            element={<CustomerRouteGuard userRole={userRole}><HistoryPage /></CustomerRouteGuard>} 
          />
          <Route 
            path="/shop" 
            element={<ShopPage userRole={userRole} isLineEntry={false} />} 
          />
          <Route 
            path="/preorder" 
            element={<ShopPage userRole={userRole} isLineEntry={true} />} 
          />
          <Route 
            path="/shop/order" 
            element={<ShopPage userRole={userRole} isLineEntry={true} />} 
          />

          {/* Admin Login */}
          <Route 
            path="/admin/login" 
            element={userRole === 'admin' ? <Navigate to="/admin/seating" /> : <AdminLogin setUserRole={setUserRole} />} 
          />

          {/* Admin Nested Routes */}
          <Route 
            path="/admin" 
            element={userRole === 'admin' ? <AdminLayout initialAdminInfo={initialAdminInfo} /> : <Navigate to="/admin/login" />}
          >
            <Route index element={<Navigate to="seating" replace />} />
            <Route path="sessions" element={<SessionsPage />} />
            <Route path="reservations" element={<ReservationsPage />} />
            <Route path="shop" element={<ShopAdminPage />} />
            <Route path="members" element={<MembersPage />} />
            <Route path="weekly" element={<WeeklyPage />} />
            <Route path="seating" element={<SeatingPage />} />
            <Route path="seat-layout" element={<SeatLayoutPage />} />
            <Route path="equipment" element={<EquipmentPage />} />
            <Route path="coupons" element={<CouponsPage />} />
            <Route path="accounting" element={<AccountingPage />} />
            <Route path="print-station" element={<PrintStationPage />} />
            <Route path="kiosk" element={<KioskPage />} />
            <Route path="display" element={<DisplayAdminPage />} />
            <Route path="line" element={<LineAdminPage />} />
            <Route path="self-works" element={<SelfWorksPage />} />
            <Route path="staff" element={<StaffPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          {/* Standalone Store Display Route (NO customer or admin layout) */}
          <Route path="/display" element={<DisplayPage />} />

          {/* Catch old dashboard link */}
          <Route path="/admin/dashboard" element={<Navigate to="/admin/seating" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </ToastProvider>
  );
}

export default App;
