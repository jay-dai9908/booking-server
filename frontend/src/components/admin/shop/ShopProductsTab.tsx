import { useCallback, useEffect, useState } from 'react';
import { Edit2, Image as ImageIcon, Plus } from 'lucide-react';
import type { ShopProduct } from '@shared/types/shop.js';
import { createAdminShopProduct, getAdminShopProducts, updateAdminShopProduct } from '../../../api/shop';
import { getShopErrorMessage, type ProductEditDraft, type ShowToastFn } from './shopTypes';
import { ShopProductEditModal } from './ShopProductEditModal';

interface ShopProductsTabProps {
  showToast: ShowToastFn;
}

export function ShopProductsTab({ showToast }: ShopProductsTabProps) {
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [editProductModal, setEditProductModal] = useState<ProductEditDraft | null>(null);

  const fetchAdminProducts = useCallback(async () => {
    try {
      const list = await getAdminShopProducts();
      setProducts(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error('Failed to fetch admin products:', err);
    }
  }, []);

  useEffect(() => {
    void fetchAdminProducts();
  }, [fetchAdminProducts]);

  const handleSaveProduct = async (productData: ProductEditDraft) => {
    const payload: Partial<ShopProduct> = {
      code: productData.code,
      name: productData.name,
      category: productData.category,
      description: productData.description,
      image_url: productData.image_url,
      images_json: productData.images_json,
      price: productData.price !== undefined ? Number(productData.price) : 0,
      deposit_amount: productData.deposit_amount !== undefined ? Number(productData.deposit_amount) : 0,
      estimated_arrival_text: productData.estimated_arrival_text,
      allow_wish_input: productData.allow_wish_input,
      tier_pricing: productData.tier_pricing,
      tier_discount_mode: productData.tier_discount_mode
    };
    try {
      if (productData.id) {
        await updateAdminShopProduct(productData.id, payload);
      } else {
        await createAdminShopProduct(payload);
      }
      setEditProductModal(null);
      await fetchAdminProducts();
    } catch (err) {
      showToast('儲存商品失敗：' + getShopErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center bg-white p-4 rounded-2xl border border-[#E8DEC8] gap-3">
        <div>
          <span className="text-xs font-bold text-[#3E332B] block">
            共建檔 {products.length} 項預購套餐與專業工具商品
          </span>
          <span className="text-[11px] text-[#8C8279]">
            點擊任一商品的「編輯」即可上傳商品展示照片（支援多張圖片與點擊放大）或調整階梯優惠模式
          </span>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditProductModal({
              category: 'tools',
              price: 100,
              deposit_amount: 0,
              estimated_arrival_text: '',
              images_json: [],
              tier_discount_mode: 'combined'
            })
          }
          className="px-4 py-2 bg-[#8B5B43] hover:bg-[#724a35] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>+ 新增商品</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.map((prod) => {
          const thumb = prod.image_url || (Array.isArray(prod.images_json) && prod.images_json[0]) || null;
          const imgCount = Array.isArray(prod.images_json) ? prod.images_json.length : prod.image_url ? 1 : 0;

          return (
            <div
              key={prod.id}
              className="bg-white rounded-2xl p-5 border border-[#E8DEC8] shadow-xs flex flex-col justify-between space-y-3"
            >
              <div className="space-y-3">
                {thumb ? (
                  <div className="w-full h-36 rounded-xl bg-[#FAF7F2] border border-[#E8DEC8] overflow-hidden relative">
                    <img src={thumb} alt={prod.name} className="w-full h-full object-cover" />
                    <span className="absolute bottom-2 right-2 bg-black/65 text-white px-2 py-0.5 rounded text-[10px] font-bold">
                      🖼️ {imgCount} 張圖
                    </span>
                  </div>
                ) : (
                  <div className="w-full h-24 rounded-xl bg-[#FAF7F2] border border-dashed border-[#E8DEC8] flex items-center justify-center text-xs text-[#8C8279] gap-1.5">
                    <ImageIcon className="w-4 h-4" />
                    <span>尚未上傳商品圖（點編輯可上傳）</span>
                  </div>
                )}

                <div className="flex justify-between items-start gap-2">
                  <div>
                    <span className="font-bold text-sm text-[#3E332B] block">{prod.name}</span>
                    <span className="font-mono text-[11px] text-[#8C8279]">代碼: {prod.code}</span>
                  </div>
                  <span className="font-black text-sm text-[#8B5B43] shrink-0">NT$ {prod.price}</span>
                </div>
                <p className="text-xs text-[#8C8279] line-clamp-2">{prod.description}</p>

                {prod.category === 'beads' && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
                    階梯優惠模式：
                    {prod.tier_discount_mode === 'per_color'
                      ? '📌 單色獨立計算（同色滿 10/20 包才折）'
                      : '🎉 混色合計包數（全部色號加總滿 10/20 包即折）'}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#F5F0EB] flex justify-between items-center text-xs">
                <div className="space-y-0.5">
                  <span className="text-emerald-800 font-bold block">訂金: NT$ {prod.deposit_amount}</span>
                  <span className="text-[10px] text-[#8C8279] block">
                    {prod.estimated_arrival_text ? `到貨說明: ${prod.estimated_arrival_text}` : '無預計到貨說明'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditProductModal({
                      ...prod,
                      images_json: Array.isArray(prod.images_json)
                        ? prod.images_json
                        : prod.image_url
                          ? [prod.image_url]
                          : []
                    })
                  }
                  className="px-3 py-1.5 bg-[#FAF7F2] hover:bg-[#8B5B43] text-[#8B5B43] hover:text-white border border-[#E8DEC8] rounded-lg font-bold transition flex items-center gap-1"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>編輯 / 上傳圖片</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <ShopProductEditModal
        product={editProductModal}
        onChangeProduct={setEditProductModal}
        onClose={() => setEditProductModal(null)}
        onSave={(data) => void handleSaveProduct(data)}
        showToast={showToast}
      />
    </div>
  );
}
