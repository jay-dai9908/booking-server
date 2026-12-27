import { Bell, CreditCard, MessageSquare, ShoppingBag, Sliders } from 'lucide-react';

interface StoreDisplaySectionProps {
  canSettings: boolean;
  canSessions: boolean;
  saving: boolean;
  showAnnouncement: boolean;
  onChangeShowAnnouncement: (val: boolean) => void;
  announcementText: string;
  onChangeAnnouncementText: (val: string) => void;
  showPriceCards: boolean;
  onChangeShowPriceCards: (val: boolean) => void;
  priceNoticeText: string;
  onChangePriceNoticeText: (val: string) => void;
  showLineButton: boolean;
  onChangeShowLineButton: (val: boolean) => void;
  lineButtonUrl: string;
  onChangeLineButtonUrl: (val: string) => void;
  guestLineHintText: string;
  onChangeGuestLineHintText: (val: string) => void;
  showShopButton: boolean;
  onChangeShowShopButton: (val: boolean) => void;
  onQuickToggle: (field: string, nextValue: boolean, setter: (v: boolean) => void) => Promise<void>;
  onSaveAll: () => Promise<void>;
}

export function StoreDisplaySection({
  canSettings,
  canSessions,
  saving,
  showAnnouncement,
  onChangeShowAnnouncement,
  announcementText,
  onChangeAnnouncementText,
  showPriceCards,
  onChangeShowPriceCards,
  priceNoticeText,
  onChangePriceNoticeText,
  showLineButton,
  onChangeShowLineButton,
  lineButtonUrl,
  onChangeLineButtonUrl,
  guestLineHintText,
  onChangeGuestLineHintText,
  showShopButton,
  onChangeShowShopButton,
  onQuickToggle,
  onSaveAll
}: StoreDisplaySectionProps) {
  return (
    <div id="sec-display" className="scroll-mt-24 bg-white p-6 rounded-2xl shadow-sm border border-[#E8DEC8]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-gray-100">
        <div>
          <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[#8B5B43]" />
            2. 顧客預約首頁與預覽頁區塊顯示設定
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            自訂顧客端頁面各區塊的顯示或隱藏（頂部系統公告欄、入場價格表雙卡片、官方 LINE 連結按鈕）
          </p>
        </div>
        <button
          type="button"
          data-testid="save-display-settings-btn"
          onClick={() => void onSaveAll()}
          disabled={saving}
          className="px-5 py-2 bg-[#3E332B] hover:bg-[#2C241E] text-white font-semibold rounded-xl text-xs sm:text-sm shadow-sm transition-all shrink-0 disabled:opacity-50"
        >
          儲存顯示設定
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        <fieldset disabled={!canSessions} className={`bg-[#FAF7F2] p-5 rounded-2xl border border-[#E8DEC8] flex flex-col justify-between space-y-4 ${!canSessions ? 'opacity-65' : ''}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-bold text-sm text-[#3E332B] flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-amber-600" />
                頂部系統公告欄
              </span>
              <p className="text-xs text-[#6D5D52] mt-1">
                顧客頁面最上方的橫幅公告（點擊可展開完整公告彈窗）
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
              <input
                type="checkbox"
                checked={showAnnouncement}
                onChange={(e) => void onQuickToggle('show_announcement', e.target.checked, onChangeShowAnnouncement)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
            </label>
          </div>
          {showAnnouncement && (
            <div className="pt-3 border-t border-[#E8DEC8]">
              <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">公告文字內容</label>
              <textarea
                rows={3}
                data-testid="settings-announcement-input"
                value={announcementText}
                onChange={(e) => onChangeAnnouncementText(e.target.value)}
                placeholder="留空將顯示系統預設公告"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none leading-relaxed"
              />
            </div>
          )}
          <div className="text-[12px] text-[#6D5D52] bg-white p-2 rounded-lg border border-[#E8DEC8]">
            {showAnnouncement ? '目前狀態：顧客端顯示頂部系統公告欄' : '目前狀態：顧客端隱藏公告欄'}
          </div>
        </fieldset>

        <fieldset disabled={!canSessions} className={`bg-[#FAF7F2] p-5 rounded-2xl border border-[#E8DEC8] flex flex-col justify-between space-y-4 ${!canSessions ? 'opacity-65' : ''}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-bold text-sm text-[#3E332B] flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-[#8B5B43]" />
                首頁入場價格表雙卡片
              </span>
              <p className="text-xs text-[#6D5D52] mt-1">
                控制顧客預約頁與預覽頁的平日/假日收費說明雙卡片
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
              <input
                type="checkbox"
                checked={showPriceCards}
                onChange={(e) => void onQuickToggle('show_price_cards', e.target.checked, onChangeShowPriceCards)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
            </label>
          </div>
          {showPriceCards && (
            <div className="pt-3 border-t border-[#E8DEC8]">
              <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">價格卡下方備註提醒文字</label>
              <textarea
                rows={3}
                value={priceNoticeText}
                onChange={(e) => onChangePriceNoticeText(e.target.value)}
                placeholder="留空將顯示系統預設備註提醒"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none leading-relaxed"
              />
            </div>
          )}
          <div className="text-[12px] text-[#6D5D52] bg-white p-2 rounded-lg border border-[#E8DEC8]">
            {showPriceCards ? '目前狀態：顧客端顯示平假日價格說明卡' : '目前狀態：顧客端隱藏價格說明卡'}
          </div>
        </fieldset>

        <fieldset disabled={!canSettings} className={`bg-[#FAF7F2] p-5 rounded-2xl border border-[#E8DEC8] flex flex-col justify-between space-y-4 ${!canSettings ? 'opacity-65' : ''}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-bold text-sm text-[#3E332B] flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                官方 LINE 連結與按鈕設定
              </span>
              <p className="text-xs text-[#6D5D52] mt-1">
                控制預約頁頂部「官方 LINE」按鈕顯示，以及空位預覽頁下方綠色按鈕跳轉網址
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
              <input
                type="checkbox"
                data-testid="settings-line-toggle"
                checked={showLineButton}
                onChange={(e) => void onQuickToggle('show_line_button', e.target.checked, onChangeShowLineButton)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
            </label>
          </div>
          <div className="pt-3 border-t border-[#E8DEC8] space-y-2">
            <div>
              <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">官方 LINE 連結網址</label>
              <input
                type="url"
                data-testid="settings-line-url-input"
                value={lineButtonUrl}
                onChange={(e) => onChangeLineButtonUrl(e.target.value)}
                placeholder="https://lin.ee/..."
                className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3E332B] mb-1.5">未登入按鈕下方提示小字</label>
              <input
                type="text"
                value={guestLineHintText}
                onChange={(e) => onChangeGuestLineHintText(e.target.value)}
                placeholder="會打開拾光製所的官方 LINE，從選單點『預約』就能登入"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl focus:border-[#8B5B43] focus:outline-none"
              />
            </div>
          </div>
          <div className="text-[12px] text-[#6D5D52] bg-white p-2 rounded-lg border border-[#E8DEC8]">
            {showLineButton ? '目前狀態：顧客端頂部顯示官方 LINE 按鈕' : '目前狀態：顧客端頂部隱藏官方 LINE 按鈕'}
          </div>
        </fieldset>

        <fieldset disabled={!canSettings} className={`bg-[#FAF7F2] p-5 rounded-2xl border border-[#E8DEC8] flex flex-col justify-between space-y-4 ${!canSettings ? 'opacity-65' : ''}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-bold text-sm text-[#3E332B] flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-[#8B5B43]" />
                前台「商品預購」入口按鈕
              </span>
              <p className="text-xs text-[#6D5D52] mt-1">
                控制顧客預約頁面頂部的「商品預購」按鈕顯示。關閉時預約頁頂部隱藏此按鈕，避免擠壓手機排版或未開放預購時被誤點
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
              <input
                type="checkbox"
                checked={showShopButton}
                onChange={(e) => void onQuickToggle('show_shop_button', e.target.checked, onChangeShowShopButton)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#8B5B43]" />
            </label>
          </div>
          <div className="text-[12px] text-[#6D5D52] bg-white p-2 rounded-lg border border-[#E8DEC8]">
            {showShopButton ? '目前狀態：顧客預約頁頂部顯示「商品預購」按鈕' : '目前狀態：顧客預約頁頂部隱藏此按鈕'}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
