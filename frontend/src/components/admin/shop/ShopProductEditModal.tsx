import { useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import { Image as ImageIcon, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { compressImageFile, type ProductEditDraft, type ShowToastFn } from './shopTypes';

interface ShopProductEditModalProps {
  product: ProductEditDraft | null;
  onChangeProduct: Dispatch<SetStateAction<ProductEditDraft | null>>;
  onClose: () => void;
  onSave: (productData: ProductEditDraft) => void;
  showToast: ShowToastFn;
}

export function ShopProductEditModal({
  product,
  onChangeProduct,
  onClose,
  onSave,
  showToast
}: ShopProductEditModalProps) {
  const [newImageUrlInput, setNewImageUrlInput] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  if (!product) return null;

  const getExistingImages = (prev: ProductEditDraft | null): string[] => {
    if (!prev) return [];
    if (Array.isArray(prev.images_json)) return [...prev.images_json];
    return prev.image_url ? [prev.image_url] : [];
  };

  const handleProductFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingImage(true);
    try {
      const compressedList: string[] = [];
      for (const file of files) {
        const dataUrl = await compressImageFile(file);
        compressedList.push(dataUrl);
      }
      onChangeProduct((prev) => {
        if (!prev) return prev;
        const merged = [...getExistingImages(prev), ...compressedList];
        return {
          ...prev,
          images_json: merged,
          image_url: merged[0] || ''
        };
      });
    } catch {
      showToast('處理圖片失敗，請重試', 'error');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleAddExternalImageUrl = () => {
    const clean = newImageUrlInput.trim();
    if (!clean) return;
    onChangeProduct((prev) => {
      if (!prev) return prev;
      const existingImgs = getExistingImages(prev);
      const merged = existingImgs.includes(clean) ? existingImgs : [...existingImgs, clean];
      return {
        ...prev,
        images_json: merged,
        image_url: merged[0] || ''
      };
    });
    setNewImageUrlInput('');
  };

  const handleRemoveProductImage = (idxToRemove: number) => {
    onChangeProduct((prev) => {
      if (!prev) return prev;
      const nextImgs = getExistingImages(prev).filter((_, i) => i !== idxToRemove);
      return {
        ...prev,
        images_json: nextImgs,
        image_url: nextImgs[0] || null
      };
    });
  };

  const handleSetPrimaryProductImage = (idx: number) => {
    onChangeProduct((prev) => {
      if (!prev) return prev;
      const existingImgs = getExistingImages(prev);
      if (!existingImgs[idx]) return prev;
      const target = existingImgs[idx];
      const rest = existingImgs.filter((_, i) => i !== idx);
      const nextImgs = [target, ...rest];
      return {
        ...prev,
        images_json: nextImgs,
        image_url: nextImgs[0]
      };
    });
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl p-6 shadow-2xl border border-[#E8DEC8] w-full max-w-xl space-y-4 max-h-[92vh] overflow-y-auto animate-zoom-in">
        <div className="flex justify-between items-center border-b border-[#E8DEC8] pb-3">
          <h3 className="font-black text-base text-[#3E332B] flex items-center gap-1.5">
            {product.id ? (
              <>
                <Pencil className="w-4 h-4 text-[#8B5B43]" />
                <span>編輯商品資訊與展示圖片</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 text-[#8B5B43]" />
                <span>新增商品品項</span>
              </>
            )}
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-[#6D5D52] mb-1">商品名稱：</label>
            <input
              type="text"
              value={product.name || ''}
              onChange={(e) => onChangeProduct((prev) => (prev ? { ...prev, name: e.target.value } : prev))}
              className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#6D5D52] mb-1">商品代碼 (Code)：</label>
              <input
                type="text"
                value={product.code || ''}
                onChange={(e) => onChangeProduct((prev) => (prev ? { ...prev, code: e.target.value } : prev))}
                disabled={Boolean(product.id)}
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-bold text-[#6D5D52] mb-1">分類：</label>
              <select
                value={product.category || 'bundle'}
                onChange={(e) => onChangeProduct((prev) => (prev ? { ...prev, category: e.target.value } : prev))}
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-bold outline-none"
              >
                <option value="bundle">套裝預購</option>
                <option value="beads">融合豆</option>
                <option value="tools">3D工具</option>
                <option value="boards">豆板</option>
                <option value="cloth">烘焙布</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#6D5D52] mb-1">售價 ($)：</label>
              <input
                type="number"
                value={product.price ?? 0}
                onChange={(e) => onChangeProduct((prev) => (prev ? { ...prev, price: e.target.value } : prev))}
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-[#6D5D52] mb-1">預購訂金金額 ($)：</label>
              <input
                type="number"
                value={product.deposit_amount ?? 0}
                onChange={(e) =>
                  onChangeProduct((prev) => (prev ? { ...prev, deposit_amount: e.target.value } : prev))
                }
                className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-mono font-bold outline-none"
              />
            </div>
          </div>

          <div className="bg-[#FAF7F2] p-4 rounded-2xl border border-[#E8DEC8] space-y-3">
            <div className="flex items-center justify-between">
              <label className="font-bold text-[#3E332B] flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#8B5B43]" />
                <span>商品展示圖片（支援多張圖片、前台可點擊放大預覽）：</span>
              </label>
              <label className="px-3 py-1.5 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl font-bold cursor-pointer flex items-center gap-1.5 transition shadow-2xs">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingImage ? '壓縮處理中...' : '📷 選擇照片上傳'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleProductFileSelect(e)}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newImageUrlInput}
                onChange={(e) => setNewImageUrlInput(e.target.value)}
                placeholder="或貼上外部圖片網址 (https://...)"
                className="flex-1 px-3 py-1.5 bg-white border border-[#E8DEC8] rounded-xl outline-none"
              />
              <button
                type="button"
                onClick={handleAddExternalImageUrl}
                className="px-3 py-1.5 bg-white border border-[#8B5B43] text-[#8B5B43] hover:bg-[#8B5B43] hover:text-white rounded-xl font-bold transition"
              >
                加入網址
              </button>
            </div>

            {Array.isArray(product.images_json) && product.images_json.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                {product.images_json.map((imgUrl, idx) => (
                  <div
                    key={idx}
                    className={`relative rounded-xl overflow-hidden border-2 bg-white aspect-square group ${
                      idx === 0 ? 'border-[#8B5B43]' : 'border-[#E8DEC8]'
                    }`}
                  >
                    <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                    {idx === 0 && (
                      <span className="absolute top-1 left-1 bg-[#8B5B43] text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                        主圖
                      </span>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-black/65 p-1 flex items-center justify-between opacity-0 group-hover:opacity-100 transition">
                      {idx !== 0 ? (
                        <button
                          type="button"
                          onClick={() => handleSetPrimaryProductImage(idx)}
                          className="text-[10px] text-amber-300 font-bold hover:underline"
                        >
                          設為主圖
                        </button>
                      ) : (
                        <span className="text-[10px] text-white/70">封面</span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveProductImage(idx)}
                        className="text-rose-300 hover:text-rose-400 p-0.5"
                        title="移除圖片"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-[#8C8279]">
                目前尚無商品圖片，可點擊右上角「📷 選擇照片上傳」直接從手機或電腦選取照片。
              </p>
            )}
          </div>

          {(product.category === 'beads' ||
            (Array.isArray(product.tier_pricing) && product.tier_pricing.length > 0)) && (
            <div className="bg-amber-50/80 p-4 rounded-2xl border border-amber-200 space-y-2">
              <label className="block font-bold text-amber-950">
                🌈 多包階梯優惠計算方式（滿 10 包 $150、滿 20 包 $280）：
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeProduct((prev) => (prev ? { ...prev, tier_discount_mode: 'combined' } : prev))}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    (product.tier_discount_mode || 'combined') === 'combined'
                      ? 'bg-[#8B5B43] text-white border-[#8B5B43] font-bold'
                      : 'bg-white text-[#3E332B] border-amber-200'
                  }`}
                >
                  <div className="font-bold">🎉 混色合計包數享優惠</div>
                  <div className="text-[10px] opacity-85 mt-0.5">不同色號加總達 10 包 / 20 包即享優惠價</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeProduct((prev) => (prev ? { ...prev, tier_discount_mode: 'per_color' } : prev))
                  }
                  className={`p-2.5 rounded-xl border text-left transition ${
                    product.tier_discount_mode === 'per_color'
                      ? 'bg-[#8B5B43] text-white border-[#8B5B43] font-bold'
                      : 'bg-white text-[#3E332B] border-amber-200'
                  }`}
                >
                  <div className="font-bold">📌 單一色號獨立計算</div>
                  <div className="text-[10px] opacity-85 mt-0.5">同一個色號購買達 10 包 / 20 包才享優惠價</div>
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block font-bold text-[#6D5D52] mb-1">
              預計到貨說明（留空則前台不顯示預計到貨區間）：
            </label>
            <input
              type="text"
              value={product.estimated_arrival_text || ''}
              onChange={(e) =>
                onChangeProduct((prev) => (prev ? { ...prev, estimated_arrival_text: e.target.value } : prev))
              }
              placeholder="留空即不顯示（僅 221色全配套裝建議填寫）"
              className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-medium outline-none"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="allowWish"
              checked={Boolean(product.allow_wish_input)}
              onChange={(e) =>
                onChangeProduct((prev) => (prev ? { ...prev, allow_wish_input: e.target.checked } : prev))
              }
              className="w-4 h-4 accent-[#8B5B43]"
            />
            <label htmlFor="allowWish" className="font-bold text-[#3E332B]">
              開放顧客輸入款式／IP角色許願欄
            </label>
          </div>

          <div>
            <label className="block font-bold text-[#6D5D52] mb-1">商品說明：</label>
            <textarea
              rows={3}
              value={product.description || ''}
              onChange={(e) => onChangeProduct((prev) => (prev ? { ...prev, description: e.target.value } : prev))}
              className="w-full px-3 py-2 border border-[#E8DEC8] rounded-xl font-medium outline-none"
            />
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
            type="button"
            onClick={() => onSave(product)}
            className="px-5 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold shadow-xs"
          >
            確認儲存
          </button>
        </div>
      </div>
    </div>
  );
}
