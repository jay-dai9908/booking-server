import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import api from '../api/axios';
import AdminShell from './admin/AdminShell';
import { setPrintGloballyEnabled } from '../utils/sunmiPrinter';
import { ADMIN_ROUTES, canAccessAdminRoute } from '../utils/admin/adminLanding';

export default function AdminLayout({ initialAdminInfo = null }) {
  const [adminInfo, setAdminInfo] = useState(initialAdminInfo);
  const [isLoadingInfo, setIsLoadingInfo] = useState(!initialAdminInfo);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!initialAdminInfo) {
      fetchAdminInfo();
    }
    // Sync print enabled master switch
    api.get('/daily-settings/global').then(res => {
      if (res.data) {
        setPrintGloballyEnabled(res.data.print_enabled !== false);
      }
    }).catch(err => console.warn('Failed to fetch print global setting in AdminLayout:', err));
  }, []);

  const fetchAdminInfo = async () => {
    try {
      const res = await api.get('/auth/me');
      setAdminInfo(res.data);
    } catch (err) {
      console.error('Failed to get admin info:', err);
    } finally {
      setIsLoadingInfo(false);
    }
  };

  const allowedLinks = ADMIN_ROUTES.filter((link) => canAccessAdminRoute(adminInfo, link));

  // Guard: if current path is forbidden or root /admin, redirect to first allowed route
  useEffect(() => {
    if (!isLoadingInfo && adminInfo && allowedLinks.length > 0) {
      const currentPath = location.pathname;
      const isAllowed = allowedLinks.some(link => link.to === currentPath);
      if (!isAllowed) {
        navigate(allowedLinks[0].to, { replace: true });
      }
    }
  }, [isLoadingInfo, adminInfo, location.pathname, allowedLinks]);

  return (
    <AdminShell adminInfo={adminInfo}>
      <Outlet context={{ adminInfo }} />
    </AdminShell>
  );
}
