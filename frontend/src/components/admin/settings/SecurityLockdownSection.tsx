import { ExternalLink, Eye, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import { DEFAULT_PREVIEW_DISABLED_TEXT } from './settingsTypes';

interface SecurityLockdownSectionProps {
  canSettings: boolean;
  saving: boolean;
  requireLineLoginEveryTime: boolean;
  onChangeRequireLineLoginEveryTime: (val: boolean) => void;
  enablePreviewPage: boolean;
  onChangeEnablePreviewPage: (val: boolean) => void;
  previewDisabledText: string;
  onChangePreviewDisabledText: (val: string) => void;
  onQuickToggle: (field: string, nextValue: boolean, setter: (v: boolean) => void) => Promise<void>;
  onSaveAll: () => Promise<void>;
}

export function SecurityLockdownSection({
  canSettings,
  saving,
  requireLineLoginEveryTime,
  onChangeRequireLineLoginEveryTime,
  enablePreviewPage,
  onChangeEnablePreviewPage,
  previewDisabledText,
  onChangePreviewDisabledText,
  onQuickToggle,
  onSaveAll
}: SecurityLockdownSectionProps) {
  return (
    <fieldset
      id="sec-auth"
      disabled={!canSettings}
      className={`scroll-mt-24 bg-white rounded-2xl shadow-sm border border-[#E8DEC8] p-6 space-y-6 ${!canSettings ? 'opacity-65' : ''}`}
    >
      <div className="flex items-center justify-between border-b border-gray-100 pb-4">
        <div>
          <h2 className="text-lg font-bold text-[#3E332B] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#8B5B43]" />
            1. 顧客登入驗證與公開空位預覽控制
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            控制顧客進入系統時是否必須每次重新由 LINE 登入，以及公開空位預覽頁的開放狀態
          </p>
        </div>
        <a
          href="/preview"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8B5B43] bg-[#FAF7F2] hover:bg-[#F2ECE4] border border-[#E8DEC8] px-3 py-1.5 rounded-xl transition-colors"
        >
          <span>預覽顧客空位頁</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#FAF7F2] p-5 rounded-2xl border border-[#E8DEC8] flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <span className="font-bold text-base text-[#3E332B] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#8B5B43]" />
                顧客每次使用皆須從 LINE 進行登入
              </span>
              <p className="text-xs text-[#6D5D52] leading-relaxed">
                開啟後，系統<strong>不沿用舊有登入紀錄</strong>（不自動記住上次登入 Cookie），顧客每次開啟預約網頁時皆須點擊「使用 LINE 登入」重新驗證。
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
              <input
                type="checkbox"
                checked={requireLineLoginEveryTime}
                onChange={(e) =>
                  void onQuickToggle(
                    'require_line_login_every_time',
                    e.target.checked,
                    onChangeRequireLineLoginEveryTime
                  )
                }
                className="sr-only peer"
              />
              <div className="w-12 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#8B5B43]" />
            </label>
          </div>

          <div
            className={`text-xs font-semibold p-3 rounded-xl border ${
              requireLineLoginEveryTime
                ? 'bg-amber-50/90 text-amber-900 border-amber-300'
                : 'bg-white text-gray-600 border-gray-200'
            }`}
          >
            {requireLineLoginEveryTime
              ? '目前狀態：【強制每次 LINE 登入】顧客每次打開網頁皆不使用舊有登入紀錄，須透過 LINE 重新登入'
              : '目前狀態：【一般便利模式】顧客登入後保留 7 天登入紀錄，期間再次開啟可直接進入預約頁面'}
          </div>
        </div>

        <div className="bg-[#FAF7F2] p-5 rounded-2xl border border-[#E8DEC8] flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <span className="font-bold text-base text-[#3E332B] flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#8B5B43]" />
                開放「顧客空位預覽頁」查詢功能
              </span>
              <p className="text-xs text-[#6D5D52] leading-relaxed">
                關閉時，空位預覽網頁將隱藏日曆與時段空位表，顯示下方自訂文字，且顧客只能點擊下方按鈕透過 LINE 登入查看與預約。
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
              <input
                type="checkbox"
                checked={enablePreviewPage}
                onChange={(e) =>
                  void onQuickToggle('enable_preview_page', e.target.checked, onChangeEnablePreviewPage)
                }
                className="sr-only peer"
              />
              <div className="w-12 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
            </label>
          </div>

          <div className="pt-3 border-t border-[#E8DEC8]/80 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#3E332B]">
                關閉預覽時顯示的提示內容（可自行修改）：
              </label>
              <button
                type="button"
                onClick={() => onChangePreviewDisabledText(DEFAULT_PREVIEW_DISABLED_TEXT)}
                className="text-[12px] font-bold text-[#8B5B43] hover:underline flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                恢復預設文字
              </button>
            </div>
            <textarea
              rows={2}
              value={previewDisabledText}
              onChange={(e) => onChangePreviewDisabledText(e.target.value)}
              placeholder={DEFAULT_PREVIEW_DISABLED_TEXT}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E8DEC8] rounded-xl text-[#3E332B] focus:border-[#8B5B43] focus:outline-none leading-relaxed"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className={`text-[12px] font-semibold ${enablePreviewPage ? 'text-emerald-700' : 'text-amber-800'}`}>
                {enablePreviewPage
                  ? '目前狀態：公開空位預覽功能【開放中】'
                  : '目前狀態：公開空位預覽【已關閉】，僅顯示上方提示並引導點擊下方按鈕登入 LINE'}
              </span>
              <button
                type="button"
                onClick={() => void onSaveAll()}
                disabled={saving}
                className="px-3 py-1 bg-[#8B5B43] hover:bg-[#724a35] text-white text-xs font-bold rounded-lg transition shrink-0"
              >
                儲存文字
              </button>
            </div>
          </div>
        </div>
      </div>
    </fieldset>
  );
}
