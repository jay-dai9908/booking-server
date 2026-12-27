import type { Dispatch, SetStateAction } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';
import type { SeatLayoutData, SeatLayoutZone, ZoneId } from './seatLayoutTypes';

export interface ZoneOrderPanelProps {
  layout: SeatLayoutData;
  zoneOrderList: SeatLayoutZone[];
  draggedZoneIdx: number | null;
  setDraggedZoneIdx: Dispatch<SetStateAction<number | null>>;
  editingZoneId: ZoneId | null;
  setEditingZoneId: Dispatch<SetStateAction<ZoneId | null>>;
  editingZoneName: string;
  setEditingZoneName: Dispatch<SetStateAction<string>>;
  isAddingZone: boolean;
  setIsAddingZone: Dispatch<SetStateAction<boolean>>;
  newZoneName: string;
  setNewZoneName: Dispatch<SetStateAction<string>>;
  zoneError: string;
  setZoneError: Dispatch<SetStateAction<string>>;
  getZoneTableSummary: (zoneId: ZoneId) => string;
  onMoveZone: (fromIdx: number, toIdx: number) => void;
  onStartRenameZone: (zone: SeatLayoutZone) => void;
  onConfirmRenameZone: (zoneId: ZoneId) => void;
  onDeleteZone: (zoneId: ZoneId) => void;
  onStartAddZone: () => void;
  onConfirmAddZone: () => void;
}

export default function ZoneOrderPanel({
  layout,
  zoneOrderList,
  draggedZoneIdx,
  setDraggedZoneIdx,
  editingZoneId,
  setEditingZoneId,
  editingZoneName,
  setEditingZoneName,
  isAddingZone,
  setIsAddingZone,
  newZoneName,
  setNewZoneName,
  zoneError,
  setZoneError,
  getZoneTableSummary,
  onMoveZone,
  onStartRenameZone,
  onConfirmRenameZone,
  onDeleteZone,
  onStartAddZone,
  onConfirmAddZone
}: ZoneOrderPanelProps) {
  return (
    <div className="space-y-3">
      <h3 className="text-[14px] font-bold text-sg-ink flex items-center gap-1.5">
        <span>區域順序（拖曳調整）</span>
      </h3>
      <div className="space-y-2" data-testid="zone-order-list">
        {zoneOrderList.map((z, idx) => {
          const hasZoneItems =
            (layout.tables || []).some((t) => t.zone_id === z.id) ||
            (layout.seats || []).some((s) => s.zone_id === z.id);
          const deleteDisabled = zoneOrderList.length <= 1 || hasZoneItems;
          const deleteTitle = hasZoneItems
            ? '先把桌子移到其他區'
            : zoneOrderList.length <= 1
            ? '至少保留一個區域'
            : '刪除區域';
          const isEditing = editingZoneId === z.id;

          return (
            <div
              key={String(z.id)}
              data-testid={`zone-row-${z.name}`}
              draggable={!isEditing}
              onDragStart={() => {
                if (!isEditing) setDraggedZoneIdx(idx);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedZoneIdx != null && draggedZoneIdx !== idx) {
                  onMoveZone(draggedZoneIdx, idx);
                  setDraggedZoneIdx(null);
                }
              }}
              className="flex items-center justify-between p-3 bg-sg-paper rounded-2xl border border-sg-line hover:border-sg-brown/50 transition cursor-move"
            >
              <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                <GripVertical className="w-4 h-4 text-sg-muted flex-shrink-0" />
                <span className="font-bold text-[14px] text-sg-ink font-num">{idx + 1}</span>
                {isEditing ? (
                  <input
                    type="text"
                    autoFocus
                    maxLength={10}
                    data-testid="edit-zone-name-input"
                    value={editingZoneName}
                    onChange={(e) => setEditingZoneName(e.target.value)}
                    onMouseDown={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onConfirmRenameZone(z.id);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingZoneId(null);
                        setZoneError('');
                      }
                    }}
                    onBlur={() => onConfirmRenameZone(z.id)}
                    className="px-2.5 py-0.5 rounded-lg border border-sg-brown bg-white font-bold text-[14px] text-sg-ink w-32 focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    data-testid={`zone-name-${z.name}`}
                    onClick={() => onStartRenameZone(z)}
                    title="點擊修改區域名稱"
                    className="font-bold text-[14px] text-sg-ink hover:text-sg-brown hover:underline text-left cursor-pointer"
                  >
                    {z.name}
                  </button>
                )}
                <span className="text-[12px] text-sg-muted">· {getZoneTableSummary(z.id)}</span>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => onMoveZone(idx, idx - 1)}
                  className="p-1.5 rounded-lg hover:bg-white text-sg-muted disabled:opacity-30"
                  title="上移"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === zoneOrderList.length - 1}
                  onClick={() => onMoveZone(idx, idx + 1)}
                  className="p-1.5 rounded-lg hover:bg-white text-sg-muted disabled:opacity-30"
                  title="下移"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <span title={deleteTitle} className="inline-flex">
                  <button
                    type="button"
                    data-testid={`delete-zone-btn-${z.name}`}
                    disabled={deleteDisabled}
                    onClick={() => onDeleteZone(z.id)}
                    title={deleteTitle}
                    aria-label={deleteTitle}
                    className="p-1.5 rounded-lg hover:bg-sg-danger-soft text-sg-danger disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>
              </div>
            </div>
          );
        })}

        {zoneError && (
          <div data-testid="zone-error-msg" className="text-[12px] font-bold text-sg-danger px-1">
            {zoneError}
          </div>
        )}

        {isAddingZone ? (
          <div className="flex items-center gap-2 p-3 bg-white rounded-2xl border border-sg-brown/60">
            <input
              type="text"
              autoFocus
              maxLength={10}
              data-testid="new-zone-name-input"
              value={newZoneName}
              onChange={(e) => setNewZoneName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onConfirmAddZone();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setIsAddingZone(false);
                  setZoneError('');
                }
              }}
              placeholder="輸入區域名稱（1～10 字）"
              className="flex-1 max-w-[180px] px-3 py-1.5 rounded-xl border border-sg-line text-[13px] font-bold text-sg-ink focus:outline-none focus:border-sg-brown"
            />
            <button
              type="button"
              data-testid="confirm-add-zone-btn"
              onClick={onConfirmAddZone}
              className="px-3 py-1.5 rounded-xl bg-sg-brown text-white text-[12px] font-bold hover:bg-sg-brown/90 transition"
            >
              加入
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAddingZone(false);
                setZoneError('');
              }}
              className="px-2.5 py-1.5 rounded-xl text-[12px] font-bold text-sg-muted hover:text-sg-ink"
            >
              取消
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="add-zone-btn"
            onClick={onStartAddZone}
            className="w-full py-2.5 rounded-2xl border border-dashed border-sg-line text-[13px] font-bold text-sg-brown hover:bg-sg-paper hover:border-sg-brown/50 transition flex items-center justify-center gap-1"
          >
            ＋ 新增區域
          </button>
        )}
      </div>
    </div>
  );
}
