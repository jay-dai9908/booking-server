import { Pencil, Plus, X } from 'lucide-react';
import type { Dispatch, FormEvent, SetStateAction } from 'react';
import type { ColorEditDraft } from './shopTypes';

interface ShopBeadColorModalProps {
  colorModal: ColorEditDraft | null;
  onChangeColorModal: Dispatch<SetStateAction<ColorEditDraft | null>>;
  savingColor: boolean;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

const SERIES_EFFECT_MAP: Record<string, string> = {
  L: '高透',
  P: '珠光',
  Q: '溫變',
  R: '半透',
  T: '亮片',
  Y: '夜光',
  Z: '光變'
};

export function ShopBeadColorModal({
  colorModal,
  onChangeColorModal,
  savingColor,
  onClose,
  onSubmit
}: ShopBeadColorModalProps) {
  if (!colorModal) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <form
        onSubmit={onSubmit}
        className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-md space-y-4 animate-zoom-in"
      >
        <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
          <h3 className="font-black text-base text-[#3E332B] flex items-center gap-1.5">
            {colorModal.isNew ? (
              <>
                <Plus className="w-4 h-4 text-[#8B5B43]" />
                <span>新增擴充拼豆色號</span>
              </>
            ) : (
              <>
                <Pencil className="w-4 h-4 text-[#8B5B43]" />
                <span>編輯色號 {colorModal.code}</span>
              </>
            )}
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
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
                value={colorModal.code || ''}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  const rawSeries = val.replace(/[0-9]/g, '') || colorModal.series;
                  const detectedSeries = rawSeries === 'ZG' ? 'Z' : rawSeries;
                  onChangeColorModal((prev) =>
                    prev
                      ? {
                          ...prev,
                          code: val,
                          series: detectedSeries,
                          effect: SERIES_EFFECT_MAP[detectedSeries] || prev.effect || '標準色'
                        }
                      : prev
                  );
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
                value={colorModal.series || 'T'}
                onChange={(e) =>
                  onChangeColorModal((prev) =>
                    prev ? { ...prev, series: e.target.value.toUpperCase() } : prev
                  )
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
                value={/^#[0-9A-Fa-f]{6}$/.test(colorModal.hex) ? colorModal.hex : '#CCCCCC'}
                onChange={(e) =>
                  onChangeColorModal((prev) => (prev ? { ...prev, hex: e.target.value.toUpperCase() } : prev))
                }
                className="w-11 h-10 rounded-lg border border-[#E8DEC8] cursor-pointer p-0.5 bg-white"
              />
              <input
                type="text"
                value={colorModal.hex || '#CCCCCC'}
                onChange={(e) =>
                  onChangeColorModal((prev) => (prev ? { ...prev, hex: e.target.value.toUpperCase() } : prev))
                }
                className="flex-1 px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none"
              />
            </div>
          </div>

          {(colorModal.effect === '光變' ||
            colorModal.effect === '溫變' ||
            colorModal.series === 'Z' ||
            colorModal.series === 'Q') && (
            <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200 space-y-1.5">
              <label className="block font-bold text-amber-900">
                🌈 變色漸層副色碼 (選填，用於溫變/光變雙色漸層顯示)：
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={colorModal.subHex && /^#[0-9A-Fa-f]{6}$/.test(colorModal.subHex) ? colorModal.subHex : '#FFFFFF'}
                  onChange={(e) =>
                    onChangeColorModal((prev) =>
                      prev ? { ...prev, subHex: e.target.value.toUpperCase() } : prev
                    )
                  }
                  className="w-9 h-8 rounded-lg border border-amber-300 cursor-pointer p-0.5 bg-white"
                />
                <input
                  type="text"
                  value={colorModal.subHex || ''}
                  onChange={(e) =>
                    onChangeColorModal((prev) =>
                      prev ? { ...prev, subHex: e.target.value.toUpperCase() } : prev
                    )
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
                value={colorModal.name || ''}
                onChange={(e) => onChangeColorModal((prev) => (prev ? { ...prev, name: e.target.value } : prev))}
                placeholder="例如: 高透藍 / 亮片粉"
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
              />
            </div>
            <div>
              <label className="block font-bold text-[#6D5D52] mb-1">材質 / 特效類型：</label>
              <select
                value={colorModal.effect || '標準色'}
                onChange={(e) =>
                  onChangeColorModal((prev) => (prev ? { ...prev, effect: e.target.value } : prev))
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
              checked={colorModal.is_available !== false}
              onChange={(e) =>
                onChangeColorModal((prev) => (prev ? { ...prev, is_available: e.target.checked } : prev))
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
            onClick={onClose}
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
  );
}
