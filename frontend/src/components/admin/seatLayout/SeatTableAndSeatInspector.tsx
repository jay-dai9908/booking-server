import type { Dispatch, SetStateAction } from 'react';
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  Copy,
  Trash2,
  X
} from 'lucide-react';
import type {
  AlignMode,
  SeatLayoutData,
  SeatLayoutMessage,
  SeatLayoutSeat,
  SeatLayoutTable,
  SeatLayoutZone,
  ZoneId
} from './seatLayoutTypes';

export interface SeatTableAndSeatInspectorProps {
  layout: SeatLayoutData;
  setLayout: Dispatch<SetStateAction<SeatLayoutData | null>>;
  zones: SeatLayoutZone[];
  selectedTableIds: number[];
  selectedSeatCodes: string[];
  selectedTable: SeatLayoutTable | null;
  selectedSeat: SeatLayoutSeat | null;
  setSelectedSeatCode: Dispatch<SetStateAction<string | null>>;
  commitLayoutChange: (newLayout?: SeatLayoutData) => void;
  setMessage: Dispatch<SetStateAction<SeatLayoutMessage | null>>;
  resolveZoneSelectValue: (rawVal: string | number) => ZoneId;
  onCopyTable: (tableId: number) => void;
  onDeleteTable: (tableId: number) => void;
  onDeleteSeat: (seatCode: string) => void;
  onCopySelection: () => void;
  onDeleteSelection: () => void;
  onAlign: (mode: AlignMode) => void;
  onToggleAdjacent: (targetCode: string) => void;
  onToggleOpposite: (targetCode: string) => void;
}

export default function SeatTableAndSeatInspector({
  layout,
  setLayout,
  zones,
  selectedTableIds,
  selectedSeatCodes,
  selectedTable,
  selectedSeat,
  setSelectedSeatCode,
  commitLayoutChange,
  setMessage,
  resolveZoneSelectValue,
  onCopyTable,
  onDeleteTable,
  onDeleteSeat,
  onCopySelection,
  onDeleteSelection,
  onAlign,
  onToggleAdjacent,
  onToggleOpposite
}: SeatTableAndSeatInspectorProps) {
  const multiSelected = selectedTableIds.length + selectedSeatCodes.length >= 2;

  return (
    <>
      {multiSelected && (
        <div className="space-y-4" data-testid="multi-selection-inspector">
          <div className="flex items-center justify-between pb-2 border-b border-sg-line">
            <h3 className="text-[15px] font-bold text-sg-ink">多選設定</h3>
            <span className="text-[12px] bg-sg-peach/30 text-sg-brown px-2 py-0.5 rounded-full font-bold font-num">
              {selectedTableIds.length + selectedSeatCodes.length} 個物件
            </span>
          </div>

          <div className="text-[12px] text-sg-muted">
            已選取 {selectedTableIds.length} 張桌子、{selectedSeatCodes.length} 個單獨座位
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="batch-copy-btn"
              onClick={onCopySelection}
              className="flex-1 py-1.5 px-3 rounded-xl border border-sg-line bg-sg-paper hover:bg-sg-paper/70 font-bold text-[13px] text-sg-ink flex items-center justify-center gap-1.5 transition"
            >
              <Copy className="w-4 h-4 text-sg-brown" /> 複製全部
            </button>
            <button
              type="button"
              data-testid="batch-delete-btn"
              onClick={onDeleteSelection}
              className="flex-1 py-1.5 px-3 rounded-xl border border-sg-danger/30 bg-sg-danger-soft hover:bg-sg-danger-soft/70 font-bold text-[13px] text-sg-danger flex items-center justify-center gap-1.5 transition"
            >
              <Trash2 className="w-4 h-4" /> 刪除全部
            </button>
          </div>

          <div className="space-y-2 pt-2 border-t border-sg-line">
            <label className="block text-sg-muted font-medium text-[12px]">中心點對齊與分布</label>
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <button type="button" data-testid="align-left" onClick={() => onAlign('left')} className="py-1.5 px-2.5 rounded-xl border border-sg-line bg-white hover:bg-sg-paper font-bold flex items-center justify-center gap-1.5 transition">
                <AlignLeft className="w-3.5 h-3.5" /> 靠左
              </button>
              <button type="button" data-testid="align-center-h" onClick={() => onAlign('center_h')} className="py-1.5 px-2.5 rounded-xl border border-sg-line bg-white hover:bg-sg-paper font-bold flex items-center justify-center gap-1.5 transition">
                <AlignCenter className="w-3.5 h-3.5" /> 水平置中
              </button>
              <button type="button" data-testid="align-right" onClick={() => onAlign('right')} className="py-1.5 px-2.5 rounded-xl border border-sg-line bg-white hover:bg-sg-paper font-bold flex items-center justify-center gap-1.5 transition">
                <AlignRight className="w-3.5 h-3.5" /> 靠右
              </button>
              <button type="button" data-testid="align-top" onClick={() => onAlign('top')} className="py-1.5 px-2.5 rounded-xl border border-sg-line bg-white hover:bg-sg-paper font-bold flex items-center justify-center gap-1.5 transition">
                <AlignLeft className="w-3.5 h-3.5 rotate-90" /> 靠上
              </button>
              <button type="button" data-testid="align-center-v" onClick={() => onAlign('center_v')} className="py-1.5 px-2.5 rounded-xl border border-sg-line bg-white hover:bg-sg-paper font-bold flex items-center justify-center gap-1.5 transition">
                <AlignVerticalJustifyCenter className="w-3.5 h-3.5" /> 垂直置中
              </button>
              <button type="button" data-testid="align-bottom" onClick={() => onAlign('bottom')} className="py-1.5 px-2.5 rounded-xl border border-sg-line bg-white hover:bg-sg-paper font-bold flex items-center justify-center gap-1.5 transition">
                <AlignRight className="w-3.5 h-3.5 rotate-90" /> 靠下
              </button>
              <button type="button" data-testid="dist-h" disabled={selectedTableIds.length + selectedSeatCodes.length < 3} onClick={() => onAlign('dist_h')} className="col-span-2 py-1.5 px-2.5 rounded-xl border border-sg-line bg-white hover:bg-sg-paper font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-40">
                <AlignHorizontalJustifyCenter className="w-3.5 h-3.5" /> 水平平均分布
              </button>
              <button type="button" data-testid="dist-v" disabled={selectedTableIds.length + selectedSeatCodes.length < 3} onClick={() => onAlign('dist_v')} className="col-span-2 py-1.5 px-2.5 rounded-xl border border-sg-line bg-white hover:bg-sg-paper font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-40">
                <AlignVerticalJustifyCenter className="w-3.5 h-3.5" /> 垂直平均分布
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedTable && !multiSelected && (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-sg-line">
            <h3 className="text-[15px] font-bold text-sg-ink">桌子設定 ({selectedTable.label})</h3>
            <div className="flex items-center gap-1">
              <button type="button" data-testid="copy-table-btn" onClick={() => onCopyTable(selectedTable.id)} title="複製這張桌" className="p-1.5 hover:bg-sg-paper rounded text-sg-muted hover:text-sg-ink">
                <Copy className="w-4 h-4" />
              </button>
              <button type="button" data-testid="delete-btn" onClick={() => onDeleteTable(selectedTable.id)} title="刪除這張桌" className="p-1.5 hover:bg-sg-danger-soft rounded text-sg-danger">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <div>
              <label className="block text-sg-muted mb-1 font-medium">桌號名稱</label>
              <input
                type="text"
                data-testid="table-label-input"
                value={selectedTable.label}
                onChange={(e) => {
                  const val = e.target.value;
                  setLayout((prev) =>
                    prev
                      ? { ...prev, tables: (prev.tables || []).map((t) => (t.id === selectedTable.id ? { ...t, label: val } : t)) }
                      : prev
                  );
                }}
                onBlur={() => commitLayoutChange(layout)}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold"
              />
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium">角度 (°)</label>
              <input
                type="number"
                data-testid="table-rotation-input"
                value={selectedTable.rotation || 0}
                onChange={(e) => {
                  const rot = Number(e.target.value) || 0;
                  setLayout((prev) =>
                    prev
                      ? { ...prev, tables: (prev.tables || []).map((t) => (t.id === selectedTable.id ? { ...t, rotation: rot } : t)) }
                      : prev
                  );
                }}
                onBlur={() => commitLayoutChange(layout)}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold"
              />
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium">寬度 (cm)</label>
              <input
                type="number"
                data-testid="table-w-input"
                value={selectedTable.w || 60}
                onChange={(e) => {
                  const val = Math.max(20, Number(e.target.value) || 20);
                  setLayout((prev) =>
                    prev
                      ? { ...prev, tables: (prev.tables || []).map((t) => (t.id === selectedTable.id ? { ...t, w: val } : t)) }
                      : prev
                  );
                }}
                onBlur={() => commitLayoutChange(layout)}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold"
              />
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium">長度 (cm)</label>
              <input
                type="number"
                data-testid="table-h-input"
                value={selectedTable.h || 140}
                onChange={(e) => {
                  const val = Math.max(20, Number(e.target.value) || 20);
                  setLayout((prev) =>
                    prev
                      ? { ...prev, tables: (prev.tables || []).map((t) => (t.id === selectedTable.id ? { ...t, h: val } : t)) }
                      : prev
                  );
                }}
                onBlur={() => commitLayoutChange(layout)}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold"
              />
            </div>
          </div>

          <div className="text-[13px] space-y-2">
            <div>
              <label className="block text-sg-muted mb-1 font-medium">所屬區域</label>
              <select
                data-testid="table-zone-select"
                value={String(selectedTable.zone_id || '')}
                onChange={(e) => {
                  const zId = resolveZoneSelectValue(e.target.value);
                  commitLayoutChange({
                    ...layout,
                    tables: (layout.tables || []).map((t) => (t.id === selectedTable.id ? { ...t, zone_id: zId } : t)),
                    seats: (layout.seats || []).map((s) => (s.table_id === selectedTable.id ? { ...s, zone_id: zId } : s))
                  });
                }}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold bg-white"
              >
                {zones.map((z) => (
                  <option key={String(z.id)} value={String(z.id)}>{z.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium">座位排法</label>
              <select
                value={selectedTable.arrangement || 'two_sides'}
                onChange={(e) => {
                  const arr = e.target.value;
                  commitLayoutChange({
                    ...layout,
                    tables: (layout.tables || []).map((t) => (t.id === selectedTable.id ? { ...t, arrangement: arr } : t))
                  });
                }}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold bg-white"
              >
                <option value="two_sides">雙側對坐 (two_sides)</option>
                <option value="one_side">單側排座 (one_side)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {selectedSeat && !multiSelected && (
        <div className="space-y-4 pt-2 border-t border-sg-line">
          <div className="flex items-center justify-between pb-2 border-b border-sg-line">
            <h3 className="text-[15px] font-bold text-sg-ink">座位設定 ({selectedSeat.code})</h3>
            <div className="flex items-center gap-2">
              {selectedSeat.table_id ? (
                <button
                  type="button"
                  onClick={() => {
                    commitLayoutChange({
                      ...layout,
                      seats: (layout.seats || []).map((s) => (s.code === selectedSeat.code ? { ...s, table_id: null } : s))
                    });
                    setMessage({ type: 'success', text: '已移出這張桌' });
                  }}
                  className="text-[11px] font-bold text-sg-brown hover:underline"
                >
                  移出這張桌
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="delete-seat-btn"
                  onClick={() => onDeleteSeat(selectedSeat.code)}
                  title="刪除單獨座位"
                  className="p-1 hover:bg-sg-danger-soft rounded text-sg-danger"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3 text-[13px]">
            <div>
              <label className="block text-sg-muted mb-1 font-medium">座位代號</label>
              <input
                type="text"
                data-testid="seat-code-input"
                value={selectedSeat.code}
                onChange={(e) => {
                  const newCode = e.target.value.trim().toUpperCase();
                  const oldOrigin = selectedSeat.origin_code || selectedSeat.code;
                  setLayout((prev) =>
                    prev
                      ? {
                          ...prev,
                          seats: (prev.seats || []).map((s) =>
                            s.code === selectedSeat.code ? { ...s, code: newCode, origin_code: oldOrigin } : s
                          )
                        }
                      : prev
                  );
                  setSelectedSeatCode(newCode);
                }}
                onBlur={() => commitLayoutChange(layout)}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold"
              />
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium">排位優先度</label>
              <select
                data-testid="seat-priority-select"
                value={selectedSeat.priority || 'normal'}
                onChange={(e) => {
                  const pri = e.target.value;
                  commitLayoutChange({
                    ...layout,
                    seats: (layout.seats || []).map((s) => (s.code === selectedSeat.code ? { ...s, priority: pri } : s))
                  });
                }}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold bg-white"
              >
                <option value="normal">一般優先</option>
                <option value="second">第二順位</option>
                <option value="last">最後排（冷氣出風口/邊角）</option>
                <option value="manual_only">不自動排（現場手動）</option>
              </select>
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium">側邊模式</label>
              <select
                value={selectedSeat.side_mode || 'auto'}
                onChange={(e) => {
                  const mode = e.target.value;
                  commitLayoutChange({
                    ...layout,
                    seats: (layout.seats || []).map((s) => (s.code === selectedSeat.code ? { ...s, side_mode: mode } : s))
                  });
                }}
                className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-bold bg-white"
              >
                <option value="auto">自動判定側邊</option>
                <option value="manual">手動指定 (L/R)</option>
              </select>
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium text-[12px]">
                {selectedSeat.table_id == null ? '相鄰座位' : '另外指定相鄰'}
              </label>
              <div className="flex flex-wrap gap-1 mb-1.5">
                {(selectedSeat.adjacent_codes || []).map((code) => (
                  <span key={code} data-testid={`adjacent-chip-${code}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sg-peach/30 text-sg-brown text-[11px] font-bold">
                    {code}
                    <button type="button" onClick={() => onToggleAdjacent(code)} className="hover:text-sg-danger">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                {(!selectedSeat.adjacent_codes || selectedSeat.adjacent_codes.length === 0) && (
                  <span className="text-[11px] text-sg-muted italic">無相鄰設定</span>
                )}
              </div>
              <select
                data-testid="adjacent-seat-select"
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    onToggleAdjacent(e.target.value);
                  }
                }}
                className="w-full px-2.5 py-1 rounded-xl border border-sg-line text-[12px] font-bold bg-white"
              >
                <option value="">+ 新增相鄰座位...</option>
                {(layout.seats || [])
                  .filter((s) => s.code !== selectedSeat.code && !(selectedSeat.adjacent_codes || []).includes(s.code))
                  .map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} {s.table_id == null ? '(單獨)' : ''}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium text-[12px]">另外指定對面</label>
              <div className="flex flex-wrap gap-1 mb-1.5">
                {(selectedSeat.opposite_codes || []).map((code) => (
                  <span key={code} data-testid={`opposite-chip-${code}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sg-paper border border-sg-line text-sg-ink text-[11px] font-bold">
                    {code}
                    <button type="button" onClick={() => onToggleOpposite(code)} className="hover:text-sg-danger">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                {(!selectedSeat.opposite_codes || selectedSeat.opposite_codes.length === 0) && (
                  <span className="text-[11px] text-sg-muted italic">無指定對面</span>
                )}
              </div>
              <select
                data-testid="opposite-seat-select"
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    onToggleOpposite(e.target.value);
                  }
                }}
                className="w-full px-2.5 py-1 rounded-xl border border-sg-line text-[12px] font-bold bg-white"
              >
                <option value="">+ 新增對面座位...</option>
                {(layout.seats || [])
                  .filter((s) => s.code !== selectedSeat.code && !(selectedSeat.opposite_codes || []).includes(s.code))
                  .map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} {s.table_id == null ? '(單獨)' : ''}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-sg-muted mb-1 font-medium">座位特色標記</label>
              <div className="flex flex-wrap gap-1.5">
                {['靠窗', '插座', '寬敞', '安靜'].map((tag) => {
                  const hasTag = (selectedSeat.tags || []).includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        const nextTags = hasTag
                          ? (selectedSeat.tags || []).filter((t) => t !== tag)
                          : [...(selectedSeat.tags || []), tag];
                        commitLayoutChange({
                          ...layout,
                          seats: (layout.seats || []).map((s) => (s.code === selectedSeat.code ? { ...s, tags: nextTags } : s))
                        });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                        hasTag ? 'bg-sg-brown text-white border-sg-brown' : 'bg-sg-paper text-sg-ink border-sg-line'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedSeat.is_active === false}
                  onChange={(e) => {
                    const inactive = e.target.checked;
                    commitLayoutChange({
                      ...layout,
                      seats: (layout.seats || []).map((s) => (s.code === selectedSeat.code ? { ...s, is_active: !inactive } : s))
                    });
                  }}
                  className="rounded text-sg-brown"
                />
                <span className="font-bold text-sg-danger text-[12px]">暫停使用此座位</span>
              </label>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
