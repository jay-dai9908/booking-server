import React, { useState, useEffect, useCallback } from 'react';
import { UserCheck, Search, Plus, Trash2, AlertTriangle, Check, X } from 'lucide-react';
import api from '../../api/axios';
import { useAdminPermissions } from '../../hooks/admin/useAdminPermissions';

export default function StaffAccountsCard() {
  const { can } = useAdminPermissions();
  const canManage = can(['settings', 'members']);

  const [staffAccounts, setStaffAccounts] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);

  const [busyUserId, setBusyUserId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const showFeedback = useCallback((text, type = 'success') => {
    setFeedback({ text, type });
  }, []);

  const loadStaffAccounts = useCallback(async () => {
    if (!canManage) return;
    setLoadingList(true);
    try {
      const res = await api.get('/users/staff-accounts');
      setStaffAccounts(Array.isArray(res.data?.users) ? res.data.users : []);
    } catch (err) {
      console.error('Failed to load staff accounts:', err);
      showFeedback(err.response?.data?.error || '載入員工／測試帳號名單失敗', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [canManage, showFeedback]);

  useEffect(() => {
    loadStaffAccounts();
  }, [loadStaffAccounts]);

  if (!canManage) return null;

  const runSearch = async (rawQuery) => {
    const q = String(rawQuery ?? searchQuery).trim();
    if (!q) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }
    setSearching(true);
    setFeedback(null);
    try {
      const res = await api.get('/users/staff-accounts', { params: { q } });
      setSearchResults(Array.isArray(res.data?.users) ? res.data.users : []);
      setHasSearched(true);
    } catch (err) {
      console.error('Failed to search staff account candidates:', err);
      showFeedback(err.response?.data?.error || '搜尋會員失敗', 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    runSearch(searchQuery);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      if (e.nativeEvent?.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      runSearch(searchQuery);
    }
  };

  const handleToggleStaffAccount = async (targetUser, nextValue) => {
    if (!targetUser?.id) return;
    setBusyUserId(targetUser.id);
    setFeedback(null);
    try {
      const res = await api.patch(`/users/${targetUser.id}/staff-account`, {
        is_staff_account: nextValue
      });
      const updatedUser = res.data?.user;
      setSearchResults((prev) =>
        prev.map((item) =>
          item.id === targetUser.id
            ? { ...item, is_staff_account: Boolean(updatedUser?.is_staff_account ?? nextValue) }
            : item
        )
      );
      await loadStaffAccounts();
      const displayName = updatedUser?.name || targetUser.name || `會員 #${targetUser.id}`;
      showFeedback(
        nextValue
          ? `已將「${displayName}」加入員工／測試帳號`
          : `已將「${displayName}」自員工／測試帳號移除`,
        'success'
      );
    } catch (err) {
      console.error('Failed to toggle staff account:', err);
      showFeedback(err.response?.data?.error || '更新員工／測試帳號狀態失敗', 'error');
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <section
      id="sec-staff-accounts"
      data-testid="staff-accounts-card"
      className="scroll-mt-24 bg-white rounded-2xl shadow-sm border border-[#E8DEC8] p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-blue-600" />
            員工／測試用顧客帳號
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            僅豁免黑名單限制、單筆人數上限、有效預約筆數上限、半自助待付款上限與收款帳號池佔用上限；場次物理剩餘座位與優惠碼每人限用次數仍與一般顧客完全相同。
          </p>
        </div>
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 self-start sm:self-auto whitespace-nowrap">
          目前已加入 {staffAccounts.length} 位
        </span>
      </div>

      {feedback && (
        <div
          data-testid="staff-accounts-feedback"
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {feedback.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 opacity-70 hover:opacity-100"
            aria-label="關閉訊息"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search Form */}
      <form onSubmit={handleSearchSubmit} className="space-y-2">
        <label htmlFor="staff-account-search-input" className="block text-xs font-bold text-[#3E332B]">
          輸入電話（或姓名）搜尋已綁定 LINE 會員
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="w-4 h-4 text-gray-400" />
            </div>
            <input
              id="staff-account-search-input"
              data-testid="staff-account-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="輸入手機號碼、姓名或 LINE 暱稱..."
              className="w-full pl-9 pr-8 py-2 bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl text-sm text-[#3E332B] focus:bg-white focus:border-[#8B5B43] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setHasSearched(false);
                }}
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-600"
                aria-label="清除搜尋"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            data-testid="staff-account-search-btn"
            disabled={searching || !searchQuery.trim()}
            className="px-4 py-2 rounded-xl bg-[#8B5B43] hover:bg-[#724a35] text-white text-sm font-bold transition-colors disabled:opacity-50 shrink-0"
          >
            {searching ? '搜尋中...' : '搜尋會員'}
          </button>
        </div>
      </form>

      {/* Search Results */}
      {hasSearched && (
        <div data-testid="staff-account-search-results" className="bg-[#FAF7F2] border border-[#E8DEC8] rounded-xl p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-[#6D5D52]">
            搜尋結果（僅顯示未合併且已綁定 LINE 之會員，最多 15 筆）
          </div>
          {searchResults.length === 0 ? (
            <div className="text-xs text-gray-500 py-2">找不到符合的已綁定 LINE 會員</div>
          ) : (
            <div className="divide-y divide-[#E8DEC8] bg-white rounded-xl border border-[#E8DEC8]">
              {searchResults.map((u) => {
                const isBusy = busyUserId === u.id;
                return (
                  <div
                    key={u.id}
                    data-testid={`staff-search-row-${u.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#3E332B]">{u.name || '未設定'}</span>
                        {u.line_display_name && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#06C755]/10 text-[#059941] font-semibold">
                            LINE: {u.line_display_name}
                          </span>
                        )}
                        {u.is_staff_account && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold">
                            員工帳號
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-gray-500 mt-0.5">
                        {u.phone || '未提供電話'} · #{u.id}
                      </div>
                    </div>
                    <div className="shrink-0">
                      {u.is_staff_account ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleStaffAccount(u, false)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {isBusy ? '處理中...' : '移除'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`staff-account-add-${u.id}`}
                          disabled={isBusy}
                          onClick={() => handleToggleStaffAccount(u, true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {isBusy ? '處理中...' : '加入員工帳號'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Current Whitelisted Staff Accounts */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-[#6D5D52]">已加入名單</div>
        {loadingList ? (
          <div className="text-xs text-gray-400 py-3">載入名單中...</div>
        ) : staffAccounts.length === 0 ? (
          <div data-testid="staff-accounts-empty" className="text-xs text-gray-400 bg-[#FAF7F2] border border-dashed border-[#E8DEC8] rounded-xl p-4 text-center">
            目前尚未設定任何員工／測試用顧客帳號
          </div>
        ) : (
          <div data-testid="staff-accounts-list" className="divide-y divide-gray-100 border border-[#E8DEC8] rounded-xl bg-white">
            {staffAccounts.map((u) => {
              const isBusy = busyUserId === u.id;
              return (
                <div
                  key={u.id}
                  data-testid={`staff-account-row-${u.id}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-[#3E332B]">{u.name || '未設定'}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold">
                        員工帳號
                      </span>
                      {u.line_display_name && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#06C755]/10 text-[#059941] font-semibold">
                          LINE: {u.line_display_name}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-gray-500 mt-0.5">
                      {u.phone || '未提供電話'} · #{u.id}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`staff-account-remove-${u.id}`}
                    disabled={isBusy}
                    onClick={() => handleToggleStaffAccount(u, false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-gray-700 text-xs font-bold transition-colors disabled:opacity-50 self-start sm:self-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {isBusy ? '移除中...' : '移除'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
