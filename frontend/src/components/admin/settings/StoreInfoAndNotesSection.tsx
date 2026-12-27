import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, MapPin, Plus, Tag, Trash2 } from 'lucide-react';
import { DEFAULT_CANCEL_POLICY } from '../../customer/CancelPolicyNote';
import { DEFAULT_PRIVACY_NOTICE } from '../../../pages/Customer/Register';
import type { SettingsFieldErrors } from './settingsTypes';

interface StoreInfoAndNotesSectionProps {
  canSettings: boolean;
  saving: boolean;
  fieldErrors: SettingsFieldErrors;
  storePhone: string;
  onChangeStorePhone: (val: string) => void;
  storeHoursText: string;
  onChangeStoreHoursText: (val: string) => void;
  storeAddress: string;
  onChangeStoreAddress: (val: string) => void;
  storeMapUrl: string;
  onChangeStoreMapUrl: (val: string) => void;
  cancelPolicyText: string;
  onChangeCancelPolicyText: (val: string) => void;
  privacyNoticeText: string;
  onChangePrivacyNoticeText: (val: string) => void;
  bookingNoteChips: string[];
  onChangeBookingNoteChips: (next: string[]) => void;
  onSaveAll: () => Promise<void>;
}

export function StoreInfoAndNotesSection({
  canSettings,
  saving,
  fieldErrors,
  storePhone,
  onChangeStorePhone,
  storeHoursText,
  onChangeStoreHoursText,
  storeAddress,
  onChangeStoreAddress,
  storeMapUrl,
  onChangeStoreMapUrl,
  cancelPolicyText,
  onChangeCancelPolicyText,
  privacyNoticeText,
  onChangePrivacyNoticeText,
  bookingNoteChips,
  onChangeBookingNoteChips,
  onSaveAll
}: StoreInfoAndNotesSectionProps) {
  const [draggedChipIdx, setDraggedChipIdx] = useState<number | null>(null);

  return (
    <>
      <fieldset
        id="sec-store"
        disabled={!canSettings}
        data-testid="settings-store-info-section"
        className={`scroll-mt-24 bg-white p-6 rounded-2xl shadow-sm border border-[#E8DEC8] ${!canSettings ? 'opacity-65' : ''}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#8B5B43]" />
              店家資訊
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              顧客端首頁、預約完成頁、匯款提醒與註冊頁顯示的門市聯絡方式、地址與政策說明
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSaveAll()}
            disabled={saving}
            data-testid="save-store-info-btn"
            className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white font-semibold rounded-xl text-xs sm:text-sm shadow-sm transition-all shrink-0 disabled:opacity-50"
          >
            {saving ? '儲存中...' : '儲存店家資訊'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">店家電話</label>
            <input
              type="text"
              data-testid="settings-store-phone-input"
              maxLength={30}
              value={storePhone}
              onChange={(e) => onChangeStorePhone(e.target.value)}
              placeholder="02-XXXX-XXXX"
              className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none"
            />
            {fieldErrors.store_phone && <p className="text-xs text-red-600 mt-1">{fieldErrors.store_phone}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">營業時間說明（最多 100 字）</label>
            <input
              type="text"
              data-testid="settings-store-hours-input"
              maxLength={100}
              value={storeHoursText}
              onChange={(e) => onChangeStoreHoursText(e.target.value)}
              placeholder="例如：週二～週日 12:00–21:00"
              className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none"
            />
            {fieldErrors.store_hours_text && <p className="text-xs text-red-600 mt-1">{fieldErrors.store_hours_text}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">店面地址（最多 100 字）</label>
            <input
              type="text"
              data-testid="settings-store-address-input"
              maxLength={100}
              value={storeAddress}
              onChange={(e) => onChangeStoreAddress(e.target.value)}
              placeholder="例如：測試市測試路 1 號"
              className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none"
            />
            {fieldErrors.store_address && <p className="text-xs text-red-600 mt-1">{fieldErrors.store_address}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">Google 地圖連結（須以 https:// 開頭，最多 300 字）</label>
            <input
              type="url"
              data-testid="settings-store-map-url-input"
              maxLength={300}
              value={storeMapUrl}
              onChange={(e) => onChangeStoreMapUrl(e.target.value)}
              placeholder="https://maps.google.com/..."
              className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none"
            />
            {fieldErrors.store_map_url && <p className="text-xs text-red-600 mt-1">{fieldErrors.store_map_url}</p>}
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">取消與退款規則（最多 1000 字；留白時顯示預設說明）</label>
            <textarea
              rows={3}
              data-testid="settings-cancel-policy-input"
              maxLength={1000}
              value={cancelPolicyText}
              onChange={(e) => onChangeCancelPolicyText(e.target.value)}
              placeholder={DEFAULT_CANCEL_POLICY}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none"
            />
            {!cancelPolicyText.trim() && (
              <p className="text-[11px] text-[#6D5D52] mt-1 whitespace-pre-line">
                未填寫時的顧客端預設文字：{DEFAULT_CANCEL_POLICY}
              </p>
            )}
            {fieldErrors.cancel_policy_text && <p className="text-xs text-red-600 mt-1">{fieldErrors.cancel_policy_text}</p>}
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">電話與資料使用說明（最多 2000 字；留白時顧客註冊頁顯示預設說明）</label>
            <textarea
              rows={4}
              data-testid="settings-privacy-notice-input"
              maxLength={2000}
              value={privacyNoticeText}
              onChange={(e) => onChangePrivacyNoticeText(e.target.value)}
              placeholder={DEFAULT_PRIVACY_NOTICE}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none"
            />
            {!privacyNoticeText.trim() && (
              <p className="text-[11px] text-[#6D5D52] mt-1 whitespace-pre-line">
                未填寫時的顧客註冊頁預設文字：{DEFAULT_PRIVACY_NOTICE}
              </p>
            )}
            {fieldErrors.privacy_notice_text && <p className="text-xs text-red-600 mt-1">{fieldErrors.privacy_notice_text}</p>}
          </div>
        </div>
      </fieldset>

      <fieldset id="sec-notes" disabled={!canSettings} className={`scroll-mt-24 bg-white p-6 rounded-2xl shadow-sm border border-[#E8DEC8] ${!canSettings ? 'opacity-65' : ''}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2">
              <Tag className="w-5 h-5 text-[#8B5B43]" />
              預約備註快速選項
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              顧客在預約確認頁可點選的快速備註標籤，最多 8 個，每個最多 12 字。可新增、刪除、修改與拖曳排序。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSaveAll()}
            disabled={saving}
            data-testid="save-note-chips-btn"
            className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white font-semibold rounded-xl text-xs sm:text-sm shadow-sm transition-all shrink-0 disabled:opacity-50"
          >
            {saving ? '儲存中...' : '儲存備註選項'}
          </button>
        </div>

        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-700">標籤清單（目前 {bookingNoteChips.length} / 8 個）</span>
              <button
                type="button"
                onClick={() => { if (bookingNoteChips.length < 8) onChangeBookingNoteChips([...bookingNoteChips, '']); }}
                disabled={bookingNoteChips.length >= 8}
                data-testid="add-note-chip-btn"
                className="px-3 py-1 bg-[#FAF7F2] text-[#8B5B43] hover:bg-[#E8DEC8]/60 border border-[#E8DEC8] rounded-lg text-xs font-bold flex items-center gap-1 transition disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                新增選項
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3" data-testid="note-chips-editor-list">
              {bookingNoteChips.map((chip, idx) => (
                <div
                  key={idx}
                  draggable
                  onDragStart={() => setDraggedChipIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggedChipIdx === null || draggedChipIdx === idx) return;
                    const items = [...bookingNoteChips];
                    const [moved] = items.splice(draggedChipIdx, 1);
                    items.splice(idx, 0, moved);
                    onChangeBookingNoteChips(items);
                    setDraggedChipIdx(null);
                  }}
                  className="flex items-center gap-2 p-2.5 bg-[#FAF7F2] rounded-xl border border-[#E8DEC8] transition hover:border-[#8B5B43]"
                >
                  <span className="cursor-grab text-gray-400 hover:text-gray-600"><GripVertical className="w-4 h-4" /></span>
                  <div className="flex-1 relative">
                    <input
                      type="text"
                      value={chip}
                      maxLength={12}
                      onChange={(e) => {
                        const updated = [...bookingNoteChips];
                        updated[idx] = e.target.value.slice(0, 12);
                        onChangeBookingNoteChips(updated);
                      }}
                      data-testid={`note-chip-input-${idx}`}
                      placeholder={`選項 ${idx + 1}`}
                      className="w-full px-3 py-1.5 pr-12 text-xs bg-white border border-[#E8DEC8] rounded-lg focus:border-[#8B5B43] focus:outline-none"
                    />
                    <span className="absolute right-2 top-2 text-[12px] text-gray-400">{chip.length}/12</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        if (idx > 0) {
                          const items = [...bookingNoteChips];
                          [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]];
                          onChangeBookingNoteChips(items);
                        }
                      }}
                      className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-20"
                      title="上移"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === bookingNoteChips.length - 1}
                      onClick={() => {
                        if (idx < bookingNoteChips.length - 1) {
                          const items = [...bookingNoteChips];
                          [items[idx + 1], items[idx]] = [items[idx], items[idx + 1]];
                          onChangeBookingNoteChips(items);
                        }
                      }}
                      className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-20"
                      title="下移"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeBookingNoteChips(bookingNoteChips.filter((_, i) => i !== idx))}
                      data-testid={`delete-note-chip-${idx}`}
                      className="p-1 text-red-500 hover:text-red-700"
                      title="刪除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-2">
            <span className="text-xs font-bold text-gray-600 block">即時預覽（顧客預約確認頁顯示效果）</span>
            <div className="flex flex-wrap gap-[6px] p-3 bg-white rounded-xl border border-gray-200" data-testid="note-chips-live-preview">
              {bookingNoteChips.length === 0 ? (
                <span className="text-xs text-gray-400 py-1">目前沒有任何備註選項</span>
              ) : (
                bookingNoteChips.map((chip, idx) => (
                  <span
                    key={idx}
                    className="min-h-[32px] px-[10px] py-[3px] rounded-full text-[12px] font-bold bg-[#FAF7F2] text-[#8B5B43] border border-[#E8DEC8] flex items-center select-none"
                  >
                    {chip || '（空白）'}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </fieldset>
    </>
  );
}
