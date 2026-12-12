import { useState, useEffect, useCallback } from 'react';
import api from '../../api/axios';
import {
  fetchAuthMeCached,
  invalidateAuthMeCache
} from '../../utils/customer/authMeCache';

export { invalidateAuthMeCache };

function extractCustomerUser(data) {
  if (data?.user) return data.user;
  if (data) return data;
  return null;
}

export function useCustomerProfile() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadProfile = useCallback(async (force = false) => {
    try {
      setLoading(true);
      const data = await fetchAuthMeCached(
        () => api.get('/auth/me').then((res) => res.data),
        { force }
      );
      setUser(extractCustomerUser(data));
      setError(null);
    } catch (err) {
      setUser(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const reload = useCallback(() => loadProfile(true), [loadProfile]);

  useEffect(() => {
    loadProfile(false);
  }, [loadProfile]);

  return { user, loading, error, reload };
}
