import type { Dispatch, SetStateAction } from 'react';
import { Eye, Trash2 } from 'lucide-react';
import { KIOSK_ICONS, KIOSK_PALETTE } from '../../../assets/kiosk-icons/index';
import type { LayoutElement, SeatLayoutData } from './seatLayoutTypes';

export interface SeatElementInspectorProps {
  layout: SeatLayoutData;
  setLayout: Dispatch<SetStateAction<SeatLayoutData | null>>;
  selectedElement: LayoutElement | null;
  commitLayoutChange: (newLayout?: SeatLayoutData) => void;
  onDeleteElement: (elementId: string) => void;
  onUpdateSelectedElement: (updater: Partial<LayoutElement> | ((prev: LayoutElement) => LayoutElement)) => void;
  onUpdateDoorEntrance: (isEntrance: boolean) => void;
  onOpenKioskPreview: () => void;
}

export default function SeatElementInspector({
  layout,
  setLayout,
  selectedElement,
  commitLayoutChange,
  onDeleteElement,
  onUpdateSelectedElement,
  onUpdateDoorEntrance,
  onOpenKioskPreview
}: SeatElementInspectorProps) {
  return (
    <>
      {selectedElement && (
        <div className="space-y-4 pt-2 border-t border-sg-line" data-testid="element-properties-panel">
          <div className="flex items-center justify-between pb-2 border-b border-sg-line">
            <h3 className="text-[15px] font-bold text-sg-ink">
              {selectedElement.type === 'counter' || selectedElement.type === 'fixture'
                ? `設施設定 (${selectedElement.label || '設施'})`
                : selectedElement.type === 'door'
                ? `門設定 (${selectedElement.label || '門'})`
                : `環境物件 (${selectedElement.label || selectedElement.type})`}
            </h3>
            <button
              type="button"
              data-testid="delete-element-btn"
              onClick={() => onDeleteElement(selectedElement.id)}
              title="刪除物件"
              className="p-1 hover:bg-sg-danger-soft rounded text-sg-danger"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3 text-[13px]">
            <div>
              <label className="block text-sg-muted mb-1 font-medium">
                名稱 {(selectedElement.type === 'counter' || selectedElement.type === 'fixture') && '（可按 Enter 換行）'}
              </label>
              {selectedElement.type === 'counter' || selectedElement.type === 'fixture' ? (
                <textarea
                  data-testid="element-label-textarea"
                  rows={2}
                  value={selectedElement.label || ''}
                  onChange={(e) => onUpdateSelectedElement({ label: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold text-sg-ink resize-none"
                />
              ) : (
                <input
                  type="text"
                  value={selectedElement.label || ''}
                  onChange={(e) => onUpdateSelectedElement({ label: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold text-sg-ink"
                />
              )}
            </div>

            {selectedElement.type === 'door' && (
              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="door-entrance-checkbox"
                    checked={Boolean(selectedElement.kiosk?.entrance)}
                    onChange={(e) => onUpdateDoorEntrance(e.target.checked)}
                    className="rounded text-sg-brown"
                  />
                  <span className="font-bold text-sg-ink text-[13px]">設為入口</span>
                </label>
                <p className="text-[11px] text-sg-muted mt-1">一份版面只能標註一個入口門</p>
              </div>
            )}

            {(selectedElement.type === 'counter' || selectedElement.type === 'fixture') && (
              <div className="pt-3 border-t border-sg-line space-y-3" data-testid="kiosk-fixture-settings">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[14px] text-sg-ink">報到機地圖</span>
                  <span className="text-[10px] bg-sg-brown text-white font-bold px-1.5 py-0.5 rounded">新增</span>
                </div>

                <div>
                  <label className="block text-sg-muted mb-1 text-[12px] font-medium">顯示方式</label>
                  <select
                    data-testid="fixture-show-select"
                    value={selectedElement.kiosk?.show || 'icon_name'}
                    onChange={(e) => {
                      const show = e.target.value;
                      onUpdateSelectedElement((prev) => ({
                        ...prev,
                        kiosk: { ...(prev.kiosk || {}), show }
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-sg-line font-bold bg-white text-[13px]"
                  >
                    <option value="shape">只畫形狀</option>
                    <option value="name">名稱</option>
                    <option value="icon">圖示</option>
                    <option value="icon_name">圖示＋名稱</option>
                    <option value="hidden">不顯示</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sg-muted mb-1 text-[12px] font-medium">圖示</label>
                  <div className="grid grid-cols-5 gap-1.5" data-testid="fixture-icon-grid">
                    {Object.entries(KIOSK_ICONS).map(([key, item]) => {
                      const isSelected = selectedElement.kiosk?.icon === key || (!selectedElement.kiosk?.icon && key === 'counter');
                      return (
                        <button
                          key={key}
                          type="button"
                          data-testid={`icon-btn-${key}`}
                          onClick={() => {
                            onUpdateSelectedElement((prev) => ({
                              ...prev,
                              kiosk: { ...(prev.kiosk || {}), icon: key }
                            }));
                          }}
                          className={`flex flex-col items-center justify-center p-1 rounded-lg border text-center transition ${
                            isSelected ? 'border-2 border-sg-brown bg-[#FBF4EE]' : 'border-sg-line bg-white hover:bg-sg-paper'
                          }`}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="w-5 h-5 text-sg-ink"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            dangerouslySetInnerHTML={{ __html: item.inner }}
                          />
                          <span className="text-[10px] text-sg-muted mt-0.5 leading-none">{item.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-sg-muted mb-1 text-[12px] font-medium">顏色</label>
                  <div className="flex flex-wrap gap-2" data-testid="fixture-color-swatches">
                    {Object.entries(KIOSK_PALETTE).map(([colKey, col]) => {
                      const isSelected = selectedElement.kiosk?.color === colKey || (!selectedElement.kiosk?.color && colKey === 'brown');
                      return (
                        <button
                          key={colKey}
                          type="button"
                          data-testid={`color-btn-${colKey}`}
                          title={col.label}
                          onClick={() => {
                            onUpdateSelectedElement((prev) => ({
                              ...prev,
                              kiosk: { ...(prev.kiosk || {}), color: colKey }
                            }));
                          }}
                          className={`w-7 h-7 rounded-full border border-sg-line flex items-center justify-center transition ${
                            isSelected ? 'outline-2 outline-sg-brown outline-offset-1' : ''
                          }`}
                          style={{ backgroundColor: col.bg }}
                        >
                          <i className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: col.text }} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-sg-muted mb-1 text-[12px] font-medium">圖案</label>
                  <div className="inline-flex rounded-xl border border-sg-line overflow-hidden text-[12px]">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSelectedElement((prev) => ({
                          ...prev,
                          kiosk: { ...(prev.kiosk || {}), pattern: 'none' }
                        }));
                      }}
                      className={`px-3 py-1 font-bold ${
                        (selectedElement.kiosk?.pattern || 'none') === 'none' ? 'bg-sg-brown text-white' : 'bg-white text-sg-ink'
                      }`}
                    >
                      無
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSelectedElement((prev) => ({
                          ...prev,
                          kiosk: { ...(prev.kiosk || {}), pattern: 'beads' }
                        }));
                      }}
                      className={`px-3 py-1 font-bold ${
                        selectedElement.kiosk?.pattern === 'beads' ? 'bg-sg-brown text-white' : 'bg-white text-sg-ink'
                      }`}
                    >
                      彩色豆子
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-sg-muted mb-1 text-[12px] font-medium">報到機上的樣子（實際大小）</label>
                  {(() => {
                    const curColorKey = selectedElement.kiosk?.color || 'brown';
                    const curPal = KIOSK_PALETTE[curColorKey] || KIOSK_PALETTE.grey;
                    const curIconKey = selectedElement.kiosk?.icon || 'counter';
                    const curIcon = KIOSK_ICONS[curIconKey];
                    const curShow = selectedElement.kiosk?.show || 'icon_name';
                    return (
                      <div className="bg-[#F6F1EA] rounded-xl p-3 flex flex-col gap-2">
                        <div
                          className="h-8 px-3 rounded flex items-center justify-center gap-1.5 text-[12px] font-bold self-start"
                          style={{ backgroundColor: curPal.bg, color: curPal.text }}
                        >
                          {(curShow === 'icon' || curShow === 'icon_name') && curIcon && (
                            <svg
                              viewBox="0 0 24 24"
                              className="w-4 h-4"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              dangerouslySetInnerHTML={{ __html: curIcon.inner }}
                            />
                          )}
                          {(curShow === 'name' || curShow === 'icon_name') && (
                            <span>{selectedElement.label || '設施'}</span>
                          )}
                        </div>
                        <p className="text-[11px] text-sg-muted m-0">色塊太小時，圖示和名稱會自動移到色塊旁邊。</p>
                        <p className="text-[11px] text-sg-muted m-0">這些設定發布版面後才會出現在報到機和顧客手機。</p>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-sg-line space-y-3 text-[13px]">
        <h4 className="font-bold text-sg-ink flex items-center justify-between">
          <span>底圖設定</span>
          {layout.background_image && (
            <button
              type="button"
              onClick={() => {
                commitLayoutChange({
                  ...layout,
                  background_image: null
                });
              }}
              className="text-[11px] text-sg-danger hover:underline"
            >
              移除底圖
            </button>
          )}
        </h4>

        {layout.background_image ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px] text-sg-muted">
              <span>透明度：{layout.background_opacity ?? 40}%</span>
            </div>
            <input
              type="range"
              min="10"
              max="80"
              data-testid="bg-opacity-slider"
              value={layout.background_opacity ?? 40}
              onChange={(e) => {
                setLayout((prev) => (prev ? { ...prev, background_opacity: Number(e.target.value) } : prev));
              }}
              onMouseUp={() => commitLayoutChange(layout)}
              onTouchEnd={() => commitLayoutChange(layout)}
              className="w-full accent-sg-brown"
            />
          </div>
        ) : (
          <div className="text-[12px] text-sg-muted">尚未上傳底圖（可匯入店內建築設計圖做為對齊依據）</div>
        )}
      </div>

      <div className="pt-3 border-t border-sg-line space-y-2 text-[13px]" data-testid="kiosk-layout-settings">
        <div className="flex items-center justify-between">
          <span className="font-bold text-sg-ink">報到機地圖方向</span>
          <select
            data-testid="kiosk-map-rotation-select"
            value={layout.kiosk_map_rotation ?? 0}
            onChange={(e) => {
              const rot = Number(e.target.value);
              commitLayoutChange({
                ...layout,
                kiosk_map_rotation: rot
              });
            }}
            className="px-2.5 py-1 rounded-xl border border-sg-line font-bold bg-white text-[12px]"
          >
            <option value={0}>0°</option>
            <option value={90}>90°</option>
            <option value={180}>180°</option>
            <option value={270}>270°</option>
          </select>
        </div>
        <p className="text-[11px] text-sg-muted">站在報到機前看到的方向，入口應該在下方</p>
        <button
          type="button"
          data-testid="preview-kiosk-map-btn"
          onClick={onOpenKioskPreview}
          className="w-full mt-2 py-2 px-3 rounded-xl border border-sg-brown/50 bg-sg-paper text-sg-brown font-bold text-[13px] hover:bg-sg-peach-soft flex items-center justify-center gap-1.5"
        >
          <Eye className="w-4 h-4" />
          預覽報到機與手機地圖
        </button>
      </div>
    </>
  );
}
