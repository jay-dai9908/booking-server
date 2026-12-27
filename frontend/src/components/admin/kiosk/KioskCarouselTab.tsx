import { useRef } from 'react';
import { ArrowDown, ArrowUp, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import type { KioskSlideDto } from '../../../api/kiosk';

interface KioskCarouselTabProps {
  slides: KioskSlideDto[];
  loadingSlides: boolean;
  slideTitle: string;
  setSlideTitle: (val: string) => void;
  slideDuration: number | string;
  setSlideDuration: (val: string) => void;
  slideCropMode: 'cover' | 'contain';
  setSlideCropMode: (val: 'cover' | 'contain') => void;
  slidePreviewDataUrl: string;
  slideImageData: ImageData | null;
  uploadingSlide: boolean;
  slideError: string;
  onProcessImageFile: (file: File | undefined | null, mode?: 'cover' | 'contain') => void;
  onUploadSlide: () => Promise<void>;
  onGenerateTestPattern: () => Promise<void>;
  onToggleSlide: (slide: KioskSlideDto) => Promise<void>;
  onMoveSlide: (index: number, dir: number) => Promise<void>;
  onDeleteSlide: (slideId: number) => Promise<void>;
}

export function KioskCarouselTab({
  slides,
  loadingSlides,
  slideTitle,
  setSlideTitle,
  slideDuration,
  setSlideDuration,
  slideCropMode,
  setSlideCropMode,
  slidePreviewDataUrl,
  slideImageData,
  uploadingSlide,
  slideError,
  onProcessImageFile,
  onUploadSlide,
  onGenerateTestPattern,
  onToggleSlide,
  onMoveSlide,
  onDeleteSlide
}: KioskCarouselTabProps) {
  const slideFileInputRef = useRef<HTMLInputElement>(null);

  return (
    <section
      data-testid="kiosk-carousel-section"
      className="lg:col-span-2 bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-stone-800 flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-sg-brown" />
          輪播圖 {slides.length}／5 張
        </h2>
        <span className="text-xs text-stone-500 font-mono">
          {slides.filter((s) => s.enabled).length}/5 張啟用中 · 800×480 RGB565
        </span>
      </div>
      <p className="text-xs text-stone-500">會自動裁成 800×480。報到機同步時只下載有變動的圖。</p>

      {loadingSlides ? (
        <div className="py-4 text-center text-sm text-stone-400">載入輪播圖中...</div>
      ) : slides.length === 0 ? (
        <div className="py-6 text-center text-sm text-stone-400 border border-dashed border-stone-200 rounded-lg">
          還沒有輪播圖，報到機會顯示內建的畫面。
        </div>
      ) : (
        <div className="grid gap-3">
          {slides.map((slide, idx) => (
            <div
              key={slide.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-stone-200 bg-stone-50"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-stone-400 w-4 text-center">#{idx + 1}</span>
                <div className="w-16 h-10 bg-black rounded overflow-hidden flex items-center justify-center border border-stone-300">
                  {slide.preview ? (
                    <img src={slide.preview} alt={slide.title} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] text-stone-400 font-mono">800×480</span>
                  )}
                </div>
                <div>
                  <div className="text-sm font-semibold text-stone-800">{slide.title}</div>
                  <div className="text-xs text-stone-500 font-mono">
                    顯示 {slide.seconds || slide.duration_sec || 8} 秒 · SHA: {slide.sha256.slice(0, 8)}...
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onToggleSlide(slide)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                    slide.enabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-stone-100 text-stone-500 border-stone-300'
                  }`}
                >
                  {slide.enabled ? '啟用中' : '已停用'}
                </button>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => void onMoveSlide(idx, -1)}
                  className="p-1 rounded hover:bg-stone-200 text-stone-600 disabled:opacity-30"
                  title="上移"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={idx === slides.length - 1}
                  onClick={() => void onMoveSlide(idx, 1)}
                  className="p-1 rounded hover:bg-stone-200 text-stone-600 disabled:opacity-30"
                  title="下移"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteSlide(slide.id)}
                  className="p-1 rounded hover:bg-rose-100 text-rose-600"
                  title="刪除"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-stone-100 pt-4 space-y-3">
        <h3 className="text-sm font-bold text-stone-700 flex items-center gap-1.5">
          <Upload className="w-4 h-4 text-sg-brown" />
          新增輪播圖
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-stone-500 mb-1">圖片檔案（PNG / JPG / WEBP）</label>
              <input
                ref={slideFileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => onProcessImageFile(e.target.files?.[0])}
                className="text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:bg-stone-800 file:text-white file:text-xs"
              />
            </div>
            <div className="flex gap-4 text-xs text-stone-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="cropMode"
                  value="cover"
                  checked={slideCropMode === 'cover'}
                  onChange={() => {
                    setSlideCropMode('cover');
                    if (slidePreviewDataUrl) onProcessImageFile(slideFileInputRef.current?.files?.[0], 'cover');
                  }}
                />
                裁切填滿（Cover）
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="cropMode"
                  value="contain"
                  checked={slideCropMode === 'contain'}
                  onChange={() => {
                    setSlideCropMode('contain');
                    if (slidePreviewDataUrl) onProcessImageFile(slideFileInputRef.current?.files?.[0], 'contain');
                  }}
                />
                等比留黑（Contain）
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-stone-500 mb-1">圖片標題</label>
                <input
                  type="text"
                  value={slideTitle}
                  onChange={(e) => setSlideTitle(e.target.value)}
                  placeholder="例：熱門拼豆體驗推薦"
                  className="w-full px-2.5 py-1.5 border border-stone-300 rounded text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">播放秒數 (5~30)</label>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={slideDuration}
                  onChange={(e) => setSlideDuration(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-stone-300 rounded text-xs"
                />
              </div>
            </div>
            {slideError && <p className="text-xs text-rose-600 font-medium">{slideError}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void onUploadSlide()}
                disabled={!slideImageData || uploadingSlide || slides.filter((s) => s.enabled).length >= 5}
                className="px-4 py-2 bg-sg-brown text-white text-xs font-bold rounded-lg hover:opacity-95 disabled:opacity-50"
              >
                {uploadingSlide ? '上傳中...' : '上傳圖片'}
              </button>
              <button
                type="button"
                onClick={() => void onGenerateTestPattern()}
                disabled={slides.filter((s) => s.enabled).length >= 5 || uploadingSlide}
                className="px-3 py-2 bg-white border border-stone-300 text-stone-700 text-xs font-bold rounded-lg hover:bg-stone-50 disabled:opacity-50"
              >
                產生測試圖
              </button>
            </div>
            {slides.filter((s) => s.enabled).length >= 5 && (
              <p className="text-[11px] text-amber-600">已達 5 張啟用上限，請先停用或刪除其他圖片。</p>
            )}
          </div>

          <div className="flex flex-col items-center justify-center p-3 bg-stone-100 rounded-lg border border-stone-200">
            <span className="text-[11px] text-stone-500 mb-1 font-mono">800 × 480 預覽 (RGB565)</span>
            {slidePreviewDataUrl ? (
              <img
                src={slidePreviewDataUrl}
                alt="預覽"
                className="w-full max-w-[280px] aspect-[5/3] object-contain rounded border border-stone-400 bg-black shadow-sm"
              />
            ) : (
              <div className="w-full max-w-[280px] aspect-[5/3] rounded border border-dashed border-stone-300 flex items-center justify-center text-xs text-stone-400 bg-white">
                選取圖片後在此預覽
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
